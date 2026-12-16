import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import crypto from 'node:crypto';
import { safeEqual } from '../security/tokens.js';
import { ApiError } from '../utils/http.js';
import { env } from '../config/env.js';
import { stripDangerousKeys } from '../utils/sanitize.js';

export function sanitizeInput(req, _res, next) {
  if (req.body) req.body = stripDangerousKeys(req.body);
  if (req.params) req.params = stripDangerousKeys(req.params);
  if (req.query) {
    const clean = stripDangerousKeys(req.query);
    for (const k of Object.keys(req.query)) delete req.query[k];
    Object.assign(req.query, clean);
  }
  next();
}

// ---------- CSRF (double-submit cookie) ----------
export const CSRF_COOKIE = 'ms_csrf';
const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

export function issueCsrf(res, isProd) {
  const token = crypto.randomBytes(24).toString('base64url');
  res.cookie(CSRF_COOKIE, token, { httpOnly: false, sameSite: 'lax', secure: isProd, path: '/' });
  return token;
}

/**
 * Cookie-authenticated state changes must echo the CSRF cookie in the X-CSRF-Token header.
 * Requests without auth cookies (guests, extension) are unauthenticated and need no CSRF token.
 */
export function csrfProtection(req, _res, next) {
  if (SAFE.has(req.method)) return next();
  const hasAuthCookie = Boolean(req.cookies?.ms_at || req.cookies?.ms_rt);
  if (!hasAuthCookie) return next();
  const cookie = req.cookies?.[CSRF_COOKIE];
  const header = req.get('x-csrf-token');
  if (!cookie || !header || !safeEqual(cookie, header)) return next(new ApiError(403, 'Invalid or missing CSRF token', 'CSRF'));
  next();
}

// ---------- Rate limits ----------
const handler = (_req, res) => res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Too many requests, please slow down.' } });
// Browsing limits (global / compare / AI) are production values. On a local development machine every
// request comes from one IP (the demo laptop), and one page view makes 6–10 API calls, so 600 per
// 15 min can lock a live demo out. Outside production they are 5× higher. Security-sensitive limits
// (login, register, password reset, OCR, video quota) are identical in every environment.
const browse = (n) => (env.isProd ? n : n * 5);
// The liveness probe (/api/health: no data, no auth) is exempt so a busy client is never told the
// server is down. Mounted under /api, so req.path is '/health'.
export const globalLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: browse(600), standardHeaders: 'draft-7', legacyHeaders: false, skip: (req) => req.method === 'GET' && req.path === '/health', handler });
export const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false, handler });
// Every returning visitor renews the session on page load, and a whole campus can share one IP address
export const refreshLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 300, standardHeaders: 'draft-7', legacyHeaders: false, handler });
export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => `${ipKeyGenerator(req.ip)}|${String(req.body?.email || '').toLowerCase()}`,
  handler,
});
export const aiLimiter = rateLimit({ windowMs: 60 * 1000, limit: browse(30), standardHeaders: 'draft-7', legacyHeaders: false, handler });
// The assistant shares one free Google quota between all users: a tighter per-IP limit, plus a per-owner daily cap in the
// controller and, because a guest can get a new identity by clearing cookies, a per-IP daily cap.
export const assistantLimiter = rateLimit({ windowMs: 60 * 1000, limit: browse(12), standardHeaders: 'draft-7', legacyHeaders: false, handler });
export const assistantDailyLimiter = rateLimit({ windowMs: 24 * 3600 * 1000, limit: browse(env.ASSISTANT_DAILY_MESSAGES * 3), standardHeaders: 'draft-7', legacyHeaders: false, handler: (_req, res) => res.status(429).json({ error: { code: 'AI_DAILY_LIMIT', message: 'This network has reached its AI message limit for today. Please try again tomorrow.' } }) });
export const compareLimiter = rateLimit({ windowMs: 60 * 1000, limit: browse(120), standardHeaders: 'draft-7', legacyHeaders: false, handler });
// YouTube lookups cost API quota (a search = 100 of 10,000 daily units): keep them per-user-intent.
export const videoLimiter = rateLimit({ windowMs: 60 * 1000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false, handler });
// Bill OCR is CPU-heavy (local model): 12 scans per 10 minutes per client.
export const ocrLimiter = rateLimit({ windowMs: 10 * 60 * 1000, limit: 12, standardHeaders: 'draft-7', legacyHeaders: false, handler });
