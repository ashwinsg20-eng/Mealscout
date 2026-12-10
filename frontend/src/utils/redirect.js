/**
 * Post-login redirect target from ?next=: only a same-site path is allowed. Rejects absolute URLs,
 * protocol-relative "//host", the backslash form "/\host" (browsers read it as "//host"), and control
 * characters / whitespace that some URL parsers strip.
 */
export function safeNext(next, fallback = '/dashboard') {
  if (typeof next !== 'string' || next.length > 300) return fallback;
  if (!/^\/(?![/\\])/.test(next)) return fallback;
  if (/[\\\s\u0000-\u001f\u007f]/.test(next)) return fallback;
  return next;
}
