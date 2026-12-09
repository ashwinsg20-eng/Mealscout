import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';

export const ACCESS_TTL_SEC = 15 * 60;
export const REFRESH_TTL_REMEMBER_MS = 30 * 24 * 3600 * 1000;
export const REFRESH_TTL_SESSION_MS = 24 * 3600 * 1000;
const ISSUER = 'mealscout-api';
const AUDIENCE = 'mealscout-web';

export function signAccessToken(user, secret) {
  return jwt.sign({ sub: user._id.toString(), role: user.role, typ: 'access' }, secret, {
    algorithm: 'HS256',
    expiresIn: ACCESS_TTL_SEC,
    issuer: ISSUER,
    audience: AUDIENCE,
  });
}

export function verifyAccessToken(token, secret) {
  const p = jwt.verify(token, secret, { algorithms: ['HS256'], issuer: ISSUER, audience: AUDIENCE });
  if (p.typ !== 'access') throw new Error('wrong token type');
  return p;
}

/** Short-lived token proving password was correct; used only to complete 2FA login. */
export function signChallengeToken(userId, remember, secret) {
  return jwt.sign({ sub: userId.toString(), typ: '2fa', remember: Boolean(remember) }, secret, {
    algorithm: 'HS256',
    expiresIn: 300,
    issuer: ISSUER,
    audience: AUDIENCE,
  });
}
export function verifyChallengeToken(token, secret) {
  const p = jwt.verify(token, secret, { algorithms: ['HS256'], issuer: ISSUER, audience: AUDIENCE });
  if (p.typ !== '2fa') throw new Error('wrong token type');
  return p;
}

/** Opaque, cryptographically random token (refresh / verify / reset). Only its hash is stored. */
export const randomToken = (bytes = 48) => crypto.randomBytes(bytes).toString('base64url');
export const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

export function safeEqual(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

// AES-256-GCM for secrets at rest (2FA secrets)
function key(secret) {
  return crypto.createHash('sha256').update(secret).digest();
}
export function encrypt(plain, secret) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key(secret), iv);
  const enc = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return [iv.toString('base64'), c.getAuthTag().toString('base64'), enc.toString('base64')].join('.');
}
export function decrypt(payload, secret) {
  const [iv, tag, data] = payload.split('.').map((x) => Buffer.from(x, 'base64'));
  const d = crypto.createDecipheriv('aes-256-gcm', key(secret), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(data), d.final()]).toString('utf8');
}
