import bcrypt from 'bcryptjs';

// bcryptjs is a pure-JS implementation of bcrypt (same hash format, no native build on Windows).
export const BCRYPT_ROUNDS = 12;
// bcrypt only uses the first 72 BYTES of input; longer passwords are rejected instead of silently truncated.
export const MAX_PASSWORD_BYTES = 72;

const COMMON = new Set([
  'password', 'password1', 'password123', '12345678', '123456789', '1234567890', 'qwerty123', 'iloveyou',
  'admin123', 'welcome1', 'letmein1', 'mealscout', 'mealscout1', 'abc12345', 'india123', 'swiggy123', 'zomato123',
]);

/** Returns a list of problems; empty list = acceptable. */
export function passwordProblems(pw, { email = '', name = '' } = {}) {
  const p = [];
  if (typeof pw !== 'string') return ['password must be a string'];
  if (pw.length < 8) p.push('at least 8 characters');
  if (Buffer.byteLength(pw, 'utf8') > MAX_PASSWORD_BYTES) p.push(`at most ${MAX_PASSWORD_BYTES} bytes`);
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) p.push('must contain letters and numbers');
  const lower = pw.toLowerCase();
  if (COMMON.has(lower)) p.push('too common');
  const local = email.split('@')[0]?.toLowerCase();
  if (local && local.length >= 4 && lower.includes(local)) p.push('must not contain your email');
  if (name && name.length >= 4 && lower.includes(name.toLowerCase())) p.push('must not contain your name');
  return p;
}

/** 0..4 strength score for the UI meter (server still enforces passwordProblems). */
export function passwordStrength(pw) {
  let s = 0;
  if (pw.length >= 8) s++;
  if (pw.length >= 12) s++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s++;
  if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) s++;
  return s;
}

export const hashPassword = (pw) => bcrypt.hash(pw, BCRYPT_ROUNDS);
export const verifyPassword = (pw, hash) => (hash ? bcrypt.compare(pw, hash) : Promise.resolve(false));

// Constant-ish time dummy compare to reduce user-enumeration timing differences
let DUMMY = null;
export const dummyVerify = async (pw) => {
  DUMMY ??= await bcrypt.hash('not-a-real-password-0', BCRYPT_ROUNDS);
  return bcrypt.compare(pw || 'x', DUMMY).catch(() => false);
};
