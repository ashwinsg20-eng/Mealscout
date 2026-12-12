import { env } from '../config/env.js';
import { User } from '../models/user.js';
import { verifyAccessToken } from '../security/tokens.js';
import { unauthorized, forbidden } from '../utils/http.js';

async function resolveUser(req) {
  const token = req.cookies?.ms_at;
  if (!token) return null;
  try {
    const payload = verifyAccessToken(token, env.JWT_ACCESS_SECRET);
    const user = await User.findById(payload.sub);
    if (!user || user.status !== 'active') return null;
    return user;
  } catch {
    return null; // expired/invalid -> treated as guest; client refreshes
  }
}

/** Attaches req.user when a valid access token exists; never fails. */
export async function optionalAuth(req, _res, next) {
  try {
    req.user = await resolveUser(req);
    next();
  } catch (e) {
    next(e);
  }
}

export async function requireAuth(req, _res, next) {
  try {
    req.user = req.user ?? (await resolveUser(req));
    if (!req.user) return next(unauthorized());
    next();
  } catch (e) {
    next(e);
  }
}

export function requireRole(role) {
  return (req, _res, next) => {
    if (!req.user) return next(unauthorized());
    if (req.user.role !== role) return next(forbidden('Insufficient role'));
    // Production admins must have 2FA enabled
    if (role === 'admin' && env.isProd && !req.user.twoFactor?.enabled) {
      return next(forbidden('Admin accounts must enable two-factor authentication'));
    }
    next();
  };
}
