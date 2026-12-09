// All money inside MealScout is handled as INTEGER PAISE to avoid floating-point errors.

export function rupeesToPaise(rs) {
  if (rs === null || rs === undefined || rs === '') return null;
  const n = Number(rs);
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 100);
}

export function paiseToRupees(p) {
  if (p === null || p === undefined) return null;
  return Math.round(p) / 100;
}

export function formatINR(p) {
  if (p === null || p === undefined) return '—';
  const rs = p / 100;
  return '₹' + rs.toLocaleString('en-IN', { minimumFractionDigits: rs % 1 ? 2 : 0, maximumFractionDigits: 2 });
}

/** Sum that propagates "unknown" (null). Returns { value, unknown }. */
export function safeSum(values) {
  let value = 0;
  let unknown = false;
  for (const v of values) {
    if (v === null || v === undefined) unknown = true;
    else value += v;
  }
  return { value, unknown };
}
