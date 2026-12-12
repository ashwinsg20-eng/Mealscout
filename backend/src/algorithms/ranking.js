// Ranking: score = 0.50 × price score + 0.25 × rating score + 0.25 × delivery score
// (default weights; personalised weights must sum to 1). Min-max normalisation:
//   lower final price / ETA  -> higher score;   higher rating -> higher score.

export const DEFAULT_WEIGHTS = Object.freeze({ price: 0.5, rating: 0.25, delivery: 0.25 });

export function normaliseWeights(w = DEFAULT_WEIGHTS) {
  const p = Math.max(0, Number(w.price ?? 0));
  const r = Math.max(0, Number(w.rating ?? 0));
  const d = Math.max(0, Number(w.delivery ?? 0));
  const s = p + r + d;
  if (!s) return { ...DEFAULT_WEIGHTS };
  return { price: p / s, rating: r / s, delivery: d / s };
}

function minMax(values) {
  const v = values.filter((x) => x !== null && x !== undefined && Number.isFinite(x));
  if (!v.length) return { min: null, max: null };
  return { min: Math.min(...v), max: Math.max(...v) };
}

function scoreLowerBetter(x, { min, max }) {
  if (x === null || x === undefined || min === null) return 0;
  if (max === min) return 1;
  return (max - x) / (max - min);
}
function scoreHigherBetter(x, { min, max }) {
  if (x === null || x === undefined || min === null) return 0;
  if (max === min) return 1;
  return (x - min) / (max - min);
}

/**
 * @param {{id:string, finalPaise:number, rating:number|null, etaMinutes:number|null,
 *          complete:boolean, available:boolean, matchType:string}[]} options
 * @param {{mode?:'best'|'cheapest'|'fastest'|'rated', weights?:object}} opts
 */
export function rankOptions(options, { mode = 'best', weights } = {}) {
  const w = normaliseWeights(weights);
  const rankable = options.filter((o) => o.available !== false && ['exact', 'equivalent'].includes(o.matchType ?? 'exact'));
  const excluded = options.filter((o) => !rankable.includes(o)).map((o) => ({ ...o, excludedReason: o.available === false ? 'unavailable' : `match is ${o.matchType}` }));

  const pr = minMax(rankable.map((o) => o.finalPaise));
  const rr = minMax(rankable.map((o) => o.rating));
  const er = minMax(rankable.map((o) => o.etaMinutes));

  const scored = rankable.map((o) => {
    const ps = scoreLowerBetter(o.finalPaise, pr);
    const rs = scoreHigherBetter(o.rating, rr);
    const ds = scoreLowerBetter(o.etaMinutes, er);
    const score = w.price * ps + w.rating * rs + w.delivery * ds;
    return {
      ...o,
      scores: { price: round3(ps), rating: round3(rs), delivery: round3(ds) },
      score: round3(score),
      missingMetrics: [o.rating == null && 'rating', o.etaMinutes == null && 'eta'].filter(Boolean),
      badges: [],
    };
  });

  const tieBreak = (a, b) => a.finalPaise - b.finalPaise || (b.rating ?? 0) - (a.rating ?? 0) || String(a.id).localeCompare(String(b.id));
  const sorters = {
    best: (a, b) => b.score - a.score || tieBreak(a, b),
    cheapest: (a, b) => Number(b.complete) - Number(a.complete) || a.finalPaise - b.finalPaise || tieBreak(a, b),
    fastest: (a, b) => (a.etaMinutes ?? 1e9) - (b.etaMinutes ?? 1e9) || tieBreak(a, b),
    rated: (a, b) => (b.rating ?? -1) - (a.rating ?? -1) || tieBreak(a, b),
  };
  scored.sort(sorters[mode] || sorters.best);

  if (scored.length) {
    // Cheapest badge only among COMPLETE bills (estimated totals never "confirmed cheapest")
    const complete = scored.filter((o) => o.complete);
    if (complete.length) {
      const min = Math.min(...complete.map((o) => o.finalPaise));
      complete.filter((o) => o.finalPaise === min).forEach((o) => o.badges.push('cheapest'));
    }
    const withEta = scored.filter((o) => o.etaMinutes != null);
    if (withEta.length) {
      const m = Math.min(...withEta.map((o) => o.etaMinutes));
      withEta.filter((o) => o.etaMinutes === m).forEach((o) => o.badges.push('fastest'));
    }
    const withRating = scored.filter((o) => o.rating != null);
    if (withRating.length) {
      const m = Math.max(...withRating.map((o) => o.rating));
      withRating.filter((o) => o.rating === m).forEach((o) => o.badges.push('highest_rated'));
    }
    const bestScore = Math.max(...scored.map((o) => o.score));
    scored.filter((o) => o.score === bestScore).slice(0, 1).forEach((o) => o.badges.push('best_overall'));
    const maxPrice = Math.max(...scored.map((o) => o.finalPaise));
    scored.forEach((o) => (o.savingsVsMaxPaise = maxPrice - o.finalPaise));
  }
  return { ranked: scored, excluded, weights: w, mode };
}

const round3 = (x) => Math.round(x * 1000) / 1000;
