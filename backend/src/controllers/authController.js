import crypto from 'node:crypto';
import otplib from 'otplib';
import QRCode from 'qrcode';
import googleAuth from 'google-auth-library';
import { env } from '../config/env.js';
import { User, Session, AuthToken } from '../models/user.js';
import { audit } from '../models/admin.js';
import { hashPassword, verifyPassword, dummyVerify, passwordProblems } from '../security/password.js';
import {
  signAccessToken, signChallengeToken, verifyChallengeToken, randomToken, sha256, encrypt, decrypt,
  ACCESS_TTL_SEC, REFRESH_TTL_REMEMBER_MS, REFRESH_TTL_SESSION_MS,
} from '../security/tokens.js';
import { issueCsrf } from '../middleware/security.js';
import { sendMail } from '../services/mailer.js';
import { ApiError, badRequest, unauthorized, notFound } from '../utils/http.js';

// CommonJS packages: use default import + destructuring (works reliably under Node ESM)
const { authenticator } = otplib;
const { OAuth2Client } = googleAuth;
authenticator.options = { window: 1 };
const MAX_FAILED = 8;
const LOCK_MS = 15 * 60 * 1000;
const GENERIC_LOGIN = 'Invalid email or password';

const cookieBase = () => ({ httpOnly: true, secure: env.isProd, sameSite: 'lax' });

async function startSession(req, res, user, remember) {
  const refresh = randomToken();
  const ttl = remember ? REFRESH_TTL_REMEMBER_MS : REFRESH_TTL_SESSION_MS;
  await Session.create({
    userId: user._id,
    familyId: crypto.randomUUID(),
    tokenHash: sha256(refresh),
    expiresAt: new Date(Date.now() + ttl),
    remember,
    userAgent: req.get('user-agent')?.slice(0, 300),
    ip: req.ip,
  });
  setAuthCookies(res, user, refresh, remember ? ttl : undefined);
  user.lastLoginAt = new Date();
  await User.updateOne({ _id: user._id }, { $set: { lastLoginAt: user.lastLoginAt, failedLogins: 0, lockedUntil: null } });
}

function setAuthCookies(res, user, refresh, refreshMaxAge) {
  res.cookie('ms_at', signAccessToken(user, env.JWT_ACCESS_SECRET), { ...cookieBase(), path: '/', maxAge: ACCESS_TTL_SEC * 1000 });
  res.cookie('ms_rt', refresh, { ...cookieBase(), path: '/api/auth', ...(refreshMaxAge ? { maxAge: refreshMaxAge } : {}) });
  issueCsrf(res, env.isProd);
}

function clearAuthCookies(res) {
  res.clearCookie('ms_at', { ...cookieBase(), path: '/' });
  res.clearCookie('ms_rt', { ...cookieBase(), path: '/api/auth' });
}

async function createToken(userId, purpose, ttlMs) {
  const token = randomToken(32);
  await AuthToken.deleteMany({ userId, purpose, usedAt: null });
  await AuthToken.create({ userId, purpose, tokenHash: sha256(token), expiresAt: new Date(Date.now() + ttlMs) });
  return token;
}

async function consumeToken(token, purpose) {
  const t = await AuthToken.findOneAndUpdate(
    { tokenHash: sha256(token), purpose, usedAt: null, expiresAt: { $gt: new Date() } },
    { $set: { usedAt: new Date() } },
    { returnDocument: 'after' },
  );
  return t;
}

async function sendVerification(user) {
  const token = await createToken(user._id, 'verify_email', 24 * 3600 * 1000);
  await sendMail({
    to: user.email,
    subject: 'Verify your MealScout email',
    text: `Hi ${user.name},\n\nVerify your email: ${env.APP_URL}/verify-email?token=${token}\n\nThis link expires in 24 hours. If you didn't sign up, ignore this email.`,
  });
}

// ---------------------------------------------------------------------------------------------
export function csrf(req, res) {
  const token = issueCsrf(res, env.isProd);
  res.json({ csrfToken: token });
}

export async function register(req, res) {
  const { name, email, password } = req.body;
  const problems = passwordProblems(password, { email, name });
  if (problems.length) throw badRequest('Password is too weak', problems.map((p) => ({ path: 'body.password', message: p })));
  const generic = { message: 'If this email can be registered, a verification link has been sent. You can sign in now.' };
  const existing = await User.findOne({ email });
  if (existing) {
    await dummyVerify(password); // similar timing
    await sendMail({ to: email, subject: 'MealScout sign-up attempt', text: 'Someone tried to register with your email. If it was you, sign in or reset your password.' });
    return res.status(202).json(generic);
  }
  const user = await User.create({ name, email, passwordHash: await hashPassword(password), provider: 'local' });
  await sendVerification(user);
  await audit(req, 'auth.register', { category: 'auth', target: user._id.toString() });
  res.status(202).json(generic);
}

export async function login(req, res) {
  const { email, password, remember } = req.body;
  const user = await User.findOne({ email }).select('+passwordHash +failedLogins +lockedUntil +twoFactor.secretEnc');
  if (!user || !user.passwordHash) {
    await dummyVerify(password);
    throw unauthorized(GENERIC_LOGIN);
  }
  if (user.lockedUntil && user.lockedUntil > new Date()) throw new ApiError(429, 'Too many failed attempts. Try again later or reset your password.', 'LOCKED');
  const ok = await verifyPassword(password, user.passwordHash);
  if (!ok) {
    const failed = (user.failedLogins || 0) + 1;
    await User.updateOne({ _id: user._id }, { $set: { failedLogins: failed, lockedUntil: failed >= MAX_FAILED ? new Date(Date.now() + LOCK_MS) : null } });
    await audit(req, 'auth.login_failed', { category: 'security', target: user._id.toString() });
    throw unauthorized(GENERIC_LOGIN);
  }
  if (user.status !== 'active') throw unauthorized(GENERIC_LOGIN);
  if (user.twoFactor?.enabled) {
    return res.json({ twoFactorRequired: true, challengeToken: signChallengeToken(user._id, remember, env.JWT_ACCESS_SECRET) });
  }
  await startSession(req, res, user, remember);
  await audit(req, 'auth.login', { category: 'auth', target: user._id.toString() });
  res.json({ user: user.toSafeJSON() });
}

export async function login2fa(req, res) {
  let payload;
  try {
    payload = verifyChallengeToken(req.body.challengeToken, env.JWT_ACCESS_SECRET);
  } catch {
    throw unauthorized('Login session expired, sign in again');
  }
  const user = await User.findById(payload.sub).select('+twoFactor.secretEnc');
  if (!user?.twoFactor?.enabled) throw unauthorized();
  const secret = decrypt(user.twoFactor.secretEnc, env.DATA_ENCRYPTION_KEY);
  if (!authenticator.check(req.body.code, secret)) {
    await audit(req, 'auth.2fa_failed', { category: 'security', target: user._id.toString() });
    throw unauthorized('Invalid authentication code');
  }
  await startSession(req, res, user, payload.remember);
  await audit(req, 'auth.login', { category: 'auth', target: user._id.toString(), details: { twoFactor: true } });
  res.json({ user: user.toSafeJSON() });
}

/** Refresh-token rotation with reuse detection. */
export async function refresh(req, res) {
  const token = req.cookies?.ms_rt;
  if (!token) throw unauthorized('No session');
  const h = sha256(token);
  const session = await Session.findOne({ tokenHash: h });
  if (!session) {
    const reused = await Session.findOne({ previousHashes: h });
    if (reused) {
      await Session.updateMany({ familyId: reused.familyId, revokedAt: null }, { $set: { revokedAt: new Date(), revokedReason: 'refresh token reuse detected' } });
      await audit(req, 'auth.refresh_reuse_detected', { category: 'security', target: reused.userId.toString() });
    }
    clearAuthCookies(res);
    throw unauthorized('Session expired');
  }
  if (session.revokedAt || session.expiresAt < new Date()) {
    clearAuthCookies(res);
    throw unauthorized('Session expired');
  }
  const user = await User.findById(session.userId);
  if (!user || user.status !== 'active') {
    clearAuthCookies(res);
    throw unauthorized('Session expired');
  }
  const next = randomToken();
  session.previousHashes = [...session.previousHashes.slice(-20), h];
  session.tokenHash = sha256(next);
  session.lastUsedAt = new Date();
  await session.save();
  setAuthCookies(res, user, next, session.remember ? session.expiresAt.getTime() - Date.now() : undefined);
  res.json({ user: user.toSafeJSON() });
}

export async function logout(req, res) {
  const token = req.cookies?.ms_rt;
  if (token) await Session.updateOne({ tokenHash: sha256(token) }, { $set: { revokedAt: new Date(), revokedReason: 'logout' } });
  clearAuthCookies(res);
  res.json({ ok: true });
}

export async function profile(req, res) {
  res.json({ user: req.user.toSafeJSON() });
}

export async function sessions(req, res) {
  const current = req.cookies?.ms_rt ? sha256(req.cookies.ms_rt) : null;
  const list = await Session.find({ userId: req.user._id, revokedAt: null, expiresAt: { $gt: new Date() } }).sort({ lastUsedAt: -1 }).lean();
  res.json({ sessions: list.map((s) => ({ id: s._id, userAgent: s.userAgent, ip: s.ip, createdAt: s.createdAt, lastUsedAt: s.lastUsedAt, current: s.tokenHash === current })) });
}

export async function revokeSession(req, res) {
  const r = await Session.updateOne({ _id: req.params.id, userId: req.user._id }, { $set: { revokedAt: new Date(), revokedReason: 'user revoked' } });
  if (!r.matchedCount) throw notFound('Session not found');
  res.json({ ok: true });
}

export async function verifyEmail(req, res) {
  const t = await consumeToken(req.body.token, 'verify_email');
  if (!t) throw badRequest('This verification link is invalid or has expired');
  await User.updateOne({ _id: t.userId }, { $set: { emailVerified: true } });
  res.json({ message: 'Email verified' });
}

export async function resendVerification(req, res) {
  const user = req.user || (req.body?.email ? await User.findOne({ email: req.body.email }) : null);
  if (user && !user.emailVerified) await sendVerification(user);
  res.status(202).json({ message: 'If the account exists and is unverified, a new link has been sent.' });
}

export async function forgotPassword(req, res) {
  const user = await User.findOne({ email: req.body.email });
  if (user && user.status === 'active') {
    const token = await createToken(user._id, 'reset_password', 30 * 60 * 1000);
    await sendMail({ to: user.email, subject: 'Reset your MealScout password', text: `Reset your password (valid for 30 minutes, single use):\n${env.APP_URL}/reset-password?token=${token}\n\nIf you didn't request this, ignore this email.` });
    await audit(req, 'auth.reset_requested', { category: 'security', target: user._id.toString() });
  }
  res.status(202).json({ message: 'If an account exists for that email, a reset link has been sent.' });
}

export async function resetPassword(req, res) {
  const { token, password } = req.body;
  const t = await AuthToken.findOne({ tokenHash: sha256(token), purpose: 'reset_password', usedAt: null, expiresAt: { $gt: new Date() } });
  if (!t) throw badRequest('This reset link is invalid or has expired');
  const user = await User.findById(t.userId);
  if (!user) throw badRequest('This reset link is invalid or has expired');
  const problems = passwordProblems(password, { email: user.email, name: user.name });
  if (problems.length) throw badRequest('Password is too weak', problems.map((p) => ({ path: 'body.password', message: p })));
  if (!(await consumeToken(token, 'reset_password'))) throw badRequest('This reset link is invalid or has expired');
  await User.updateOne({ _id: user._id }, { $set: { passwordHash: await hashPassword(password), failedLogins: 0, lockedUntil: null, emailVerified: true } });
  await Session.updateMany({ userId: user._id, revokedAt: null }, { $set: { revokedAt: new Date(), revokedReason: 'password reset' } });
  await audit(req, 'auth.password_reset', { category: 'security', target: user._id.toString() });
  clearAuthCookies(res);
  res.json({ message: 'Password updated. Please sign in again.' });
}

export async function changePassword(req, res) {
  const user = await User.findById(req.user._id).select('+passwordHash');
  if (user.passwordHash && !(await verifyPassword(req.body.currentPassword, user.passwordHash))) throw badRequest('Current password is incorrect');
  const problems = passwordProblems(req.body.newPassword, { email: user.email, name: user.name });
  if (problems.length) throw badRequest('Password is too weak', problems.map((p) => ({ path: 'body.newPassword', message: p })));
  user.passwordHash = await hashPassword(req.body.newPassword);
  await user.save();
  const current = req.cookies?.ms_rt ? sha256(req.cookies.ms_rt) : null;
  await Session.updateMany({ userId: user._id, revokedAt: null, tokenHash: { $ne: current } }, { $set: { revokedAt: new Date(), revokedReason: 'password changed' } });
  await audit(req, 'auth.password_changed', { category: 'security', target: user._id.toString() });
  res.json({ message: 'Password changed; other sessions were signed out.' });
}

// ---------- 2FA (TOTP) ----------
export async function setup2fa(req, res) {
  const secret = authenticator.generateSecret();
  await User.updateOne({ _id: req.user._id }, { $set: { 'twoFactor.pendingSecretEnc': encrypt(secret, env.DATA_ENCRYPTION_KEY) } });
  const otpauth = authenticator.keyuri(req.user.email, 'MealScout', secret);
  res.json({ otpauth, qrDataUrl: await QRCode.toDataURL(otpauth), secret });
}

export async function enable2fa(req, res) {
  const user = await User.findById(req.user._id).select('+twoFactor.pendingSecretEnc');
  if (!user.twoFactor?.pendingSecretEnc) throw badRequest('Start 2FA setup first');
  const secret = decrypt(user.twoFactor.pendingSecretEnc, env.DATA_ENCRYPTION_KEY);
  if (!authenticator.check(req.body.code, secret)) throw badRequest('Invalid code');
  await User.updateOne({ _id: user._id }, { $set: { 'twoFactor.enabled': true, 'twoFactor.secretEnc': user.twoFactor.pendingSecretEnc, 'twoFactor.pendingSecretEnc': null } });
  await audit(req, 'auth.2fa_enabled', { category: 'security', target: user._id.toString() });
  res.json({ message: 'Two-factor authentication enabled' });
}

export async function disable2fa(req, res) {
  const user = await User.findById(req.user._id).select('+twoFactor.secretEnc +passwordHash');
  if (!user.twoFactor?.enabled) throw badRequest('2FA is not enabled');
  if (user.passwordHash && !(await verifyPassword(req.body.password || '', user.passwordHash))) throw badRequest('Password is incorrect');
  if (!authenticator.check(req.body.code, decrypt(user.twoFactor.secretEnc, env.DATA_ENCRYPTION_KEY))) throw badRequest('Invalid code');
  if (user.role === 'admin' && env.isProd) throw badRequest('Admins cannot disable 2FA in production');
  await User.updateOne({ _id: user._id }, { $set: { 'twoFactor.enabled': false, 'twoFactor.secretEnc': null } });
  await audit(req, 'auth.2fa_disabled', { category: 'security', target: user._id.toString() });
  res.json({ message: 'Two-factor authentication disabled' });
}

// ---------- Google Sign-In (ID token; signature, issuer, audience, expiry verified by google-auth-library) ----------
const googleClient = env.GOOGLE_CLIENT_ID ? new OAuth2Client(env.GOOGLE_CLIENT_ID) : null;
const GOOGLE_ISSUERS = ['accounts.google.com', 'https://accounts.google.com'];
// Token check behind an object so tests can substitute a verifier without network access to Google's keys.
export const googleVerifier = {
  async verify(idToken) {
    const ticket = await googleClient.verifyIdToken({ idToken, audience: env.GOOGLE_CLIENT_ID });
    return ticket.getPayload();
  },
};
export function googleConfig(_req, res) {
  res.json({ enabled: Boolean(googleClient), clientId: env.GOOGLE_CLIENT_ID || null });
}
export async function googleLogin(req, res) {
  if (!googleClient) throw new ApiError(501, 'Google sign-in is not configured on this server', 'NOT_CONFIGURED');
  let payload;
  try {
    payload = await googleVerifier.verify(req.body.credential); // signature (Google keys), aud, iss, exp
  } catch {
    throw unauthorized('Google sign-in failed');
  }
  // Defence in depth: re-check what the library already checks, plus a verified email.
  if (!payload?.sub || payload.aud !== env.GOOGLE_CLIENT_ID || !GOOGLE_ISSUERS.includes(payload.iss)) throw unauthorized('Google sign-in failed');
  if (!payload.email || payload.email_verified !== true) throw unauthorized('Google account email not verified');
  const email = payload.email.toLowerCase();

  // 1) An account already linked to this Google identity (even if its email has since changed).
  let user = await User.findOne({ googleSub: payload.sub }).select('+twoFactor.secretEnc');
  let created = false;
  if (!user) {
    user = await User.findOne({ email }).select('+passwordHash +twoFactor.secretEnc');
    if (!user) {
      // 2) New person: register automatically.
      try {
        user = await User.create({ name: (payload.name || email.split('@')[0]).slice(0, 80), email, provider: 'google', googleSub: payload.sub, emailVerified: true });
        created = true;
      } catch (e) {
        if (e?.code !== 11000) throw e;
        throw new ApiError(409, 'Sign-in collided with another request. Please try again.', 'CONFLICT');
      }
    } else {
      // 3) Existing account with the same email.
      if (user.status !== 'active') throw unauthorized();
      if (user.googleSub && user.googleSub !== payload.sub) {
        await audit(req, 'auth.google_link_refused', { category: 'security', target: user._id.toString(), details: { reason: 'linked to another Google account' } });
        throw new ApiError(409, 'This email is already linked to a different Google account. Sign in with your password instead.', 'GOOGLE_ACCOUNT_MISMATCH');
      }
      const set = { googleSub: payload.sub, emailVerified: true };
      const wasVerified = Boolean(user.emailVerified);
      let wiped = false;
      if (!wasVerified) {
        // Never proven to belong to this inbox: whoever registered it may have set the password or 2FA
        // (account pre-hijacking). Google has now proven ownership, so drop those and end every old session.
        wiped = Boolean(user.passwordHash || user.twoFactor?.enabled);
        Object.assign(set, { passwordHash: null, 'twoFactor.enabled': false, 'twoFactor.secretEnc': null });
        await Session.updateMany({ userId: user._id, revokedAt: null }, { $set: { revokedAt: new Date(), revokedReason: 'unverified account claimed via Google' } });
      }
      await User.updateOne({ _id: user._id }, { $set: set });
      user = await User.findById(user._id).select('+twoFactor.secretEnc');
      await audit(req, 'auth.google_linked', { category: 'security', target: user._id.toString(), details: { previouslyVerified: wasVerified, credentialsReset: wiped } });
    }
  }
  if (user.status !== 'active') throw unauthorized();
  if (user.twoFactor?.enabled) return res.json({ twoFactorRequired: true, challengeToken: signChallengeToken(user._id, true, env.JWT_ACCESS_SECRET) });
  if (created) await audit(req, 'auth.register_google', { category: 'auth', target: user._id.toString() });
  await startSession(req, res, user, true);
  await audit(req, 'auth.login_google', { category: 'auth', target: user._id.toString() });
  res.json({ user: user.toSafeJSON() });
}
