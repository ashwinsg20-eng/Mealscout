// Dependency-free text normalisation + fuzzy matching. The Python AI service is the primary
// matcher (RapidFuzz + embeddings). This JS version is the deterministic FALLBACK used when
// the AI service is unavailable, and it shares the same attribute guard rules.

const ABBREV = [
  [/\bchkn\b|\bchiken\b|\bchicken\b|\bckn\b/g, 'chicken'],
  [/\bbiriyani\b|\bbriyani\b|\bbiriani\b|\bbirani\b/g, 'biryani'],
  [/\bpnr\b|\bpaner\b/g, 'paneer'],
  [/\bmasaala\b/g, 'masala'],
  [/\bmomo\b/g, 'momos'],
  [/\bpcs?\b|\bpieces?\b/g, 'pcs'],
  [/\bmed\b/g, 'medium'],
  [/\bnon veg\b|\bnonveg\b/g, 'non-veg'],
  [/\bhydrabadi\b|\bhyderbadi\b/g, 'hyderabadi'],
];

const STOP = new Set(['the', 'a', 'an', 'with', 'and', 'of', 'special', 'bestseller', 'new', 'spicy', 'classic', 'combo?']);

export function normalise(s = '') {
  let t = String(s).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');
  t = t.replace(/\[.*?\]/g, ' ').replace(/[^a-z0-9\- ]+/g, ' ');
  for (const [re, rep] of ABBREV) t = t.replace(re, rep);
  return t.replace(/\s+/g, ' ').trim();
}

export function tokens(s) {
  return normalise(s).split(' ').filter((x) => x && !STOP.has(x));
}

export function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

/** 0..1 similarity like RapidFuzz `ratio` (normalised Indel-ish via Levenshtein). */
export function ratio(a, b) {
  if (!a && !b) return 1;
  const d = levenshtein(a, b);
  return 1 - d / Math.max(a.length, b.length);
}

/** Like RapidFuzz token_set_ratio: robust to word order and extra words. */
export function tokenSetRatio(a, b) {
  const A = new Set(tokens(a));
  const B = new Set(tokens(b));
  const inter = [...A].filter((x) => B.has(x)).sort().join(' ');
  const diffA = [...A].filter((x) => !B.has(x)).sort().join(' ');
  const diffB = [...B].filter((x) => !A.has(x)).sort().join(' ');
  const t1 = inter;
  const t2 = (inter + ' ' + diffA).trim();
  const t3 = (inter + ' ' + diffB).trim();
  if (!t2 && !t3) return 1;
  return Math.max(ratio(t1, t2), ratio(t1, t3), ratio(t2, t3));
}

/** Similarity of a short query against a longer dish name (prefix / partial friendly). */
export function querySimilarity(query, name) {
  const q = normalise(query);
  const n = normalise(name);
  if (!q) return 0;
  if (n.includes(q)) return Math.min(1, 0.9 + q.length / (n.length * 10));
  const qt = tokens(q);
  const nt = tokens(n);
  if (!qt.length) return 0;
  // each query token's best fuzzy match in the name
  const per = qt.map((t) => Math.max(0, ...nt.map((u) => ratio(t, u))));
  const coverage = per.reduce((s, x) => s + x, 0) / qt.length;
  return Math.max(coverage * 0.95, tokenSetRatio(q, n) * 0.85);
}

// ---------- native-script (Indic) text: Devanagari, Bengali, Gurmukhi, Gujarati, Odia, Tamil, Telugu, Kannada, Malayalam ----------
// normalise() is ASCII-only; these keep letters + combining vowel signs (\p{L}\p{M}\p{N}) so native names stay intact.
export function normaliseScript(s = '') {
  return String(s).normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
}
export function hasNativeScript(s = '') {
  return /[ऀ-෿]/u.test(String(s));
}
/** Native-script query vs native-script alias (substring bonus, else per-word fuzzy coverage). */
export function nativeSimilarity(query, text) {
  const q = normaliseScript(query);
  const n = normaliseScript(text);
  if (!q || !n) return 0;
  if (n.includes(q)) return Math.min(1, 0.9 + q.length / (n.length * 10));
  const qt = q.split(' ');
  const nt = n.split(' ');
  const per = qt.map((t) => Math.max(0, ...nt.map((u) => ratio(t, u))));
  return Math.max((per.reduce((s, x) => s + x, 0) / qt.length) * 0.95, ratio(q, n) * 0.85);
}

// ---------- attribute extraction & guards ----------
const PROTEINS = ['chicken', 'mutton', 'paneer', 'egg', 'fish', 'prawn', 'veg', 'aloo', 'dal'];

export function attributes(item) {
  const n = normalise(item.name || item.canonicalName || '');
  const diet = item.foodType || (/(chicken|mutton|fish|prawn|pepperoni)/.test(n) ? 'non-veg' : /\begg\b/.test(n) ? 'egg' : /\b(veg|paneer|aloo|dal)\b/.test(n) ? 'veg' : null);
  let portion = item.portionSize ? normalise(item.portionSize) : null;
  const pm = n.match(/\b(half|full|small|medium|large|regular|\d+ pcs)\b/);
  if (pm) portion = pm[1];
  const combo = item.isCombo ?? /\b(combo|meal|thali|with coke|with drink)\b/.test(n);
  const protein = PROTEINS.find((p) => n.split(' ').includes(p)) || null;
  return { diet, portion: portion || 'regular', combo: Boolean(combo), protein, category: item.category || null };
}

export function attributeConflicts(a, b) {
  const A = attributes(a);
  const B = attributes(b);
  const c = [];
  if (A.diet && B.diet && A.diet !== B.diet) c.push('diet');
  if (A.portion !== B.portion) c.push('portion');
  if (A.combo !== B.combo) c.push('combo');
  if (A.protein && B.protein && A.protein !== B.protein) c.push('protein');
  return c;
}

/**
 * Classify a candidate listing against a reference dish.
 * Returns { matchType, score, confidence, differences, explanation }
 * matchType: exact | equivalent | similar | uncertain | non_match
 */
export function classifyPair(ref, cand, { semantic = null } = {}) {
  const fuzzy = tokenSetRatio(ref.name || ref.canonicalName, cand.name || cand.canonicalName);
  const score = semantic === null ? fuzzy : 0.5 * fuzzy + 0.5 * semantic;
  const differences = attributeConflicts(ref, cand);
  const sameOutlet = ref.restaurantId && cand.restaurantId && ref.restaurantId === cand.restaurantId;
  const sameCanonical = ref.dishId && cand.dishId && ref.dishId === cand.dishId;
  let matchType;
  if (differences.includes('diet')) matchType = 'non_match';
  else if (differences.length) matchType = score >= 0.45 || ref.category === cand.category ? 'similar' : 'non_match';
  else if (sameCanonical || score >= 0.9) matchType = sameOutlet ? 'exact' : 'equivalent';
  else if (score >= 0.82) matchType = 'equivalent';
  else if (score >= 0.6) matchType = 'similar';
  else if (score >= 0.5) matchType = 'uncertain';
  else matchType = 'non_match';
  const confidence = matchType === 'exact' ? Math.max(score, 0.95) : score;
  const explanation =
    matchType === 'non_match' && differences.includes('diet')
      ? 'Different diet type (veg/non-veg/egg) – never treated as the same dish.'
      : differences.length
        ? `Similar dish but differs in ${differences.join(', ')}.`
        : matchType === 'exact'
          ? 'Same outlet and same dish on another platform.'
          : matchType === 'equivalent'
            ? 'Same dish from a different outlet or with a different name.'
            : `Name similarity ${(score * 100).toFixed(0)}%.`;
  return { matchType, score: round3(score), confidence: round3(confidence), differences, explanation, method: semantic === null ? 'fuzzy-js' : 'hybrid' };
}

const round3 = (x) => Math.round(x * 1000) / 1000;
