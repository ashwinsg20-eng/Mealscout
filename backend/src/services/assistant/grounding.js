// Server-side check that a reply quotes only amounts and coupon codes MealScout actually has. The prompt tells the
// model the same thing, but a small model can still slip, so the engine verifies before the user sees a price.
const num = (s) => Number(String(s).replace(/,/g, ''));
const AMOUNT =
  /(?:₹|\bRs\.?|\bINR)\s*(\d[\d,]*(?:\.\d+)?)(?:\s*(?:-|–|—|to|se)\s*(?:₹|Rs\.?)?\s*(\d[\d,]*(?:\.\d+)?))?|(\d[\d,]*(?:\.\d+)?)\s*(?:\/-|rupees?\b|rupaye|rupay\b|Rs\b|रुपये|रुपए|रुपया|रु)/gi;
const NOT_MONEY = /rating|minutes|distance|^ref$|servings|quantity|options_found/;
const COMMON = new Set(['swiggy', 'zomato', 'eatclub', 'eatsure', 'toing', 'direct', 'mealscout', 'scout']);

export function amountsIn(text) {
  const out = [];
  for (const m of String(text || '').matchAll(AMOUNT)) for (const g of [m[1], m[2], m[3]]) if (g) out.push(num(g));
  return out.filter(Number.isFinite);
}

/** Facts a reply may quote: tool results, what the user wrote, and earlier (already checked) replies. */
export class Facts {
  constructor() {
    this.numbers = new Set();
    this.text = '';
    this.userText = '';
  }

  addTool(value) {
    this.text += ` ${JSON.stringify(value)}`;
    const walk = (v, key) => {
      if (typeof v === 'number') {
        if (!NOT_MONEY.test(key)) this.numbers.add(v);
      } else if (typeof v === 'string') amountsIn(v).forEach((n) => this.numbers.add(n));
      else if (Array.isArray(v)) v.forEach((x) => walk(x, key));
      else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, k);
    };
    walk(value, '');
  }

  addUser(text) {
    this.text += ` ${text}`;
    this.userText += ` ${text}`;
    for (const m of String(text).matchAll(/\d[\d,]*(?:\.\d+)?/g)) this.numbers.add(num(m[0]));
  }

  addReply(text) {
    this.text += ` ${text}`;
    amountsIn(text).forEach((n) => this.numbers.add(n));
  }
}

// MealScout has no allergen data for restaurant food, so a claim that a dish is free of an allergen is never supported.
const ALLERGEN = '(?:pea)?nuts?|moongfali|mungfali|dairy|milk|lactose|gluten|wheat|egg|soya?|shellfish|prawn|sesame|allerg\\w*|मूंगफली|मूँगफली|नट्स?|एलर्जी|ग्लूटेन|डेयरी';
const ALLERGEN_FREE = new RegExp(`(?:${ALLERGEN})[\\s-]*(?:free|safe|mukt|मुक्त|रहित|फ्री)|(?:free (?:from|of)|(?:has|have|contains?|with|is|are) no) (?:${ALLERGEN})(?![\\wऀ-ॿ])|safe for (?:you|your|people)`, 'i');
const HEDGED = /can(?:'|’)?t|cannot|can not|\bnot\b|n't|n’t|unable|unknown|confirm|check|\bask\b|verify|nahi|nahin|pata kar|puch|pooch|नहीं|पूछ|पुष्टि|जाँच|जांच/i;
export const claimsAllergenFree = (reply) => String(reply).split(/(?<=[.!?।\n])\s*/).some((s) => ALLERGEN_FREE.test(s) && !HEDGED.test(s));

const near = (a, b) => Math.abs(a - b) < 1.01; // allows rounding to whole rupees
const SPLITS = [2, 3, 4, 5, 6, 8, 10];

/** @returns {string[]} amounts / codes in the reply that no MealScout fact supports (empty = fine) */
export function unsupported(reply, facts) {
  const known = [...facts.numbers];
  const amounts = [...new Set(amountsIn(reply))];
  const ok = amounts.filter((a) => known.some((k) => near(a, k)));
  // Simple arithmetic on supported amounts quoted in the same reply is fine: savings, totals, per-person splits.
  const derived = (a) => ok.some((x) => ok.some((y) => near(a, x - y) || near(a, x + y)) || SPLITS.some((n) => near(a, x / n) || near(a, x * n)));
  const bad = amounts.filter((a) => a !== 0 && !ok.includes(a) && !derived(a)).map((a) => `₹${a}`);

  if (/\b(codes?|coupons?|promo)\b/i.test(reply) || /कूपन|कोड/.test(reply)) {
    const known = facts.text.toUpperCase();
    for (const [token] of String(reply).matchAll(/\b[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*\b/g)) {
      if (token.length >= 5 && !COMMON.has(token.toLowerCase()) && !known.includes(token)) bad.push(token);
    }
  }
  if (/allerg|एलर्जी|intoleran/i.test(facts.userText) && claimsAllergenFree(reply)) bad.push('a claim that food is free of an allergen (MealScout has no allergen data for restaurants)');
  return [...new Set(bad)];
}
