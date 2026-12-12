// Bill Health Score: a transparent 0–100 value-for-money indicator for a confirmed bill.
// It is an informational price comparison, not a judgement of food quality.
//
// Components (each 0–100), weights re-normalised over the components that can be computed:
//   price     50%  uploaded final vs the cheapest comparable final bill in MealScout's dataset
//                  100 when nothing comparable is cheaper; falls linearly to 0 at 50% cheaper elsewhere
//   charges   35%  additional charges (delivery + platform + packaging + taxes + other) as % of the final bill
//                  100 at 0%; falls linearly to 0 at 40% or more
//   discount  15%  confirmed discount as % of the food subtotal: 0% → 0, 20% or more → 100
//                  (only when a discount line was found or entered; never assumed)
// A score is produced only when BOTH the price and the charges components are available.

export const SCORE_WEIGHTS = Object.freeze({ price: 0.5, charges: 0.35, discount: 0.15 });
export const BANDS = [
  [80, 'excellent', 'Excellent value'],
  [60, 'good', 'Good value'],
  [40, 'moderate', 'Moderate value'],
  [0, 'alternatives', 'Better alternatives available'],
];
const clamp = (x) => Math.max(0, Math.min(100, x));

export function billHealthScore({ finalPaise, subtotalPaise, additionalPaise, discountPaise, cheapestComparablePaise }) {
  const parts = {};
  const reasons = [];
  if (finalPaise > 0 && cheapestComparablePaise != null) {
    const ratio = cheapestComparablePaise / finalPaise;
    parts.price = ratio >= 1 ? 100 : clamp(100 * (1 - (1 - ratio) / 0.5));
    reasons.push(ratio >= 1 ? 'No cheaper comparable bill was found in the dataset.' : `A comparable bill costs ${Math.round((1 - ratio) * 100)}% less.`);
  }
  if (finalPaise > 0 && additionalPaise != null) {
    const pct = (additionalPaise / finalPaise) * 100;
    parts.charges = clamp(100 * (1 - Math.min(pct, 40) / 40));
    reasons.push(`Additional charges are ${pct.toFixed(1)}% of the final bill.`);
  }
  if (discountPaise != null && subtotalPaise > 0) {
    const pct = (discountPaise / subtotalPaise) * 100;
    parts.discount = clamp((pct / 20) * 100);
    reasons.push(`Your discount was ${pct.toFixed(1)}% of the food price.`);
  }
  if (parts.price == null || parts.charges == null) {
    return { available: false, reason: parts.price == null ? 'No comparable bill was found, so value for money cannot be scored.' : 'The final amount or the charges are unknown, so the score cannot be calculated.', parts, weights: SCORE_WEIGHTS };
  }
  const used = Object.keys(parts);
  const wsum = used.reduce((s, k) => s + SCORE_WEIGHTS[k], 0);
  const score = Math.round(used.reduce((s, k) => s + parts[k] * SCORE_WEIGHTS[k], 0) / wsum);
  const [, band, label] = BANDS.find(([min]) => score >= min);
  return {
    available: true,
    score,
    band,
    label,
    parts: Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, Math.round(v)])),
    weights: Object.fromEntries(used.map((k) => [k, Math.round((SCORE_WEIGHTS[k] / wsum) * 1000) / 1000])),
    reasons,
    note: 'Informational price comparison only, not a measure of food quality.',
  };
}
