// Deal Intelligence: classify the current price against GENUINE comparable observations.
// Documented rule (percentile rank of current price among history):
//   < 8 observations          -> insufficient_data
//   percentile <= 20          -> excellent
//   percentile <= 40          -> good
//   percentile <= 70          -> average
//   otherwise                 -> higher_than_usual

export const MIN_OBSERVATIONS = 8;

export function priceStats(values) {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const sum = s.reduce((a, b) => a + b, 0);
  const mid = Math.floor(s.length / 2);
  return {
    count: s.length,
    min: s[0],
    max: s[s.length - 1],
    mean: Math.round(sum / s.length),
    median: s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2),
  };
}

export function classifyDeal(currentPaise, historyPaise) {
  const n = historyPaise.length;
  if (n < MIN_OBSERVATIONS) {
    return { label: 'insufficient_data', percentile: null, observations: n, explanation: `Only ${n} comparable observations (need ${MIN_OBSERVATIONS}).` };
  }
  const below = historyPaise.filter((v) => v < currentPaise).length;
  const equal = historyPaise.filter((v) => v === currentPaise).length;
  const percentile = Math.round(((below + 0.5 * equal) / n) * 100);
  const label = percentile <= 20 ? 'excellent' : percentile <= 40 ? 'good' : percentile <= 70 ? 'average' : 'higher_than_usual';
  const stats = priceStats(historyPaise);
  return {
    label,
    percentile,
    observations: n,
    stats,
    explanation: `Current price is at the ${percentile}th percentile of ${n} observations (min ₹${stats.min / 100}, median ₹${stats.median / 100}, max ₹${stats.max / 100}).`,
  };
}
