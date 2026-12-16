// Pure recipe logic for "Cook It Yourself": dataset → recipe cards (dedup), diet facts derived
// from ingredients, search/filter, homemade cost, serving maths and ingredient-based matching.
// No I/O here, so every rule is unit-testable (tests/recipes.test.js).

export const DIET_FILTERS = ['veg', 'nonveg', 'egg', 'vegan', 'jain'];
export const TAG_FILTERS = ['breakfast', 'lunch', 'dinner', 'quick', 'street', 'desserts', 'beverages'];
export const QUICK_MAX_MIN = 20;

/* ---------------- names & dedup ---------------- */

/** Normalise a dish name for dedup: drop portion qualifiers "(Half)", "(Medium)", "(2 pcs)",
 *  combo add-ons ("Combo with Coke"), a trailing "Meal", punctuation and case. */
export function normName(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\bcombo\b.*$/, ' ')
    .replace(/\bwith\b.*$/, ' ')
    .replace(/\bmeal\b\s*$/, ' ')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9ऀ-ॿ\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const singular = (w) => (w.length > 4 && w.endsWith('es') && !w.endsWith('ses') ? w.slice(0, -2) : w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);
export const tokens = (s) => normName(s).split(' ').filter(Boolean).map(singular);

function lev(a, b, max = 2) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, cur[j]);
    }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}
/** Token similarity: exact 1, prefix ≥3 chars .85, one typo (≥5 chars) .75, else 0. */
function tokSim(q, t) {
  if (q === t) return 1;
  if (q.length >= 3 && t.startsWith(q)) return 0.85;
  if (q.length >= 5 && t.length >= 5 && lev(q, t, 1) <= 1) return 0.75;
  return 0;
}

/* ---------------- diet facts ---------------- */

/** Derived from the recipe's own ingredient list. vegan / jain are true only when every ingredient
 *  is known to qualify; `null` = not confirmed (e.g. store bread may contain milk or yeast). */
export function dietFacts(recipe, ingredients) {
  let meat = false, egg = false, dairy = false, root = false, veganUnsure = false, jainUnsure = false;
  const allergens = new Set();
  for (const [id] of recipe.ings) {
    const ing = ingredients[id];
    if (!ing) throw new Error(`Unknown ingredient ${id} in ${recipe.key}`);
    const f = ing.flags;
    if (f.includes('M') || f.includes('F')) meat = true;
    if (f.includes('E')) egg = true;
    if (f.includes('D') || f.includes('H')) dairy = true;
    if (f.includes('R')) root = true;
    if (f.includes('U')) veganUnsure = true;
    if (f.includes('J')) jainUnsure = true;
    ing.allergens.forEach((a) => allergens.add(a));
  }
  const diet = meat ? 'non-veg' : egg ? 'egg' : 'veg';
  const vegan = meat || egg || dairy ? false : veganUnsure ? null : true;
  const jain = meat || egg || root ? false : jainUnsure ? null : true;
  return { diet, vegan, jain, allergens: [...allergens].sort() };
}

/* ---------------- building the index from the dataset ---------------- */

/** Map dataset dishes onto recipes (by normalised name or alias) so every unique dish gets one
 *  card. Dataset dishes with no recipe still get a card (search-only, no ingredients). */
export function buildRecipeIndex({ recipes, ingredients, dishes = [] }) {
  const byKey = new Map();
  const nameToKey = new Map();
  for (const r of recipes) {
    const facts = dietFacts(r, ingredients);
    const entry = { ...r, tags: [...new Set([...(r.tags || []), ...(r.time != null && r.time <= QUICK_MAX_MIN ? ['quick'] : [])])], aliases: r.aliases || [], regional: r.regional || [], ...facts, dishIds: [], hasRecipe: true };
    byKey.set(r.key, entry);
    for (const n of [r.name, ...(r.aliases || [])]) nameToKey.set(normName(n), r.key);
  }
  const unmatched = [];
  for (const d of dishes) {
    const n = normName(d.canonicalName);
    let key = nameToKey.get(n);
    if (!key) {
      // auto card for a dataset dish we have no recipe for (never invents ingredients)
      key = n.replace(/\s+/g, '-');
      if (!byKey.has(key)) {
        byKey.set(key, { key, name: d.canonicalName.replace(/\s*\([^)]*\)\s*/g, ' ').trim(), cuisine: d.cuisine || '', category: d.category, meal: [], tags: [], time: null, difficulty: null, aliases: [], regional: [], ings: [], diet: d.foodType === 'non-veg' ? 'non-veg' : d.foodType === 'egg' ? 'egg' : 'veg', vegan: null, jain: null, allergens: [], dishIds: [], hasRecipe: false });
        nameToKey.set(n, key);
      }
      unmatched.push(d.dishId);
    }
    byKey.get(key).dishIds.push({ dishId: d.dishId, portionSize: d.portionSize, isCombo: Boolean(d.isCombo || /combo/i.test(d.canonicalName)), foodType: d.foodType, name: d.canonicalName });
  }
  return { byKey, list: [...byKey.values()], unmatched };
}

/* ---------------- search & filters ---------------- */

/** Relevance of a recipe to a free-text query: name/alias/regional names first, then cuisine,
 *  category and ingredient names. 0 = no match. */
export function recipeRelevance(r, q, ingredients) {
  const qt = tokens(q);
  if (!qt.length) return 1;
  const fields = [
    [1, [r.name, ...r.aliases, ...r.regional]],
    [0.7, [r.cuisine, r.category]],
    [0.55, r.ings.map(([id]) => [ingredients[id]?.name, ...(ingredients[id]?.aliases || [])].join(' '))],
  ];
  let total = 0;
  for (const t of qt) {
    let best = 0;
    for (const [w, texts] of fields) for (const text of texts) for (const tt of tokens(text)) best = Math.max(best, w * tokSim(t, tt));
    if (best === 0) return 0; // every query word must match something
    total += best;
  }
  const phrase = normName(q);
  const exact = [r.name, ...r.aliases, ...r.regional].some((n) => normName(n) === phrase) ? 0.5 : [r.name, ...r.aliases].some((n) => normName(n).includes(phrase)) ? 0.2 : 0;
  // prefer dishes whose name the query covers completely ("chiken biriyani" → Chicken (Dum) Biryani)
  let cover = 0;
  for (const n of [r.name, ...r.aliases, ...r.regional]) {
    const nt = tokens(n);
    if (nt.length) cover = Math.max(cover, nt.filter((t) => qt.some((x) => tokSim(x, t) >= 0.75)).length / nt.length);
  }
  return total / qt.length + exact + 0.3 * cover;
}

export function filterRecipes(list, { q = '', diet, tag, category }, ingredients) {
  const out = [];
  for (const r of list) {
    if (diet === 'veg' && r.diet !== 'veg') continue;
    if (diet === 'nonveg' && r.diet !== 'non-veg') continue;
    if (diet === 'egg' && r.diet !== 'egg') continue;
    if (diet === 'vegan' && r.vegan !== true) continue; // unconfirmed is excluded, never assumed
    if (diet === 'jain' && r.jain !== true) continue;
    if (category && r.category !== category) continue;
    if (tag === 'breakfast' || tag === 'lunch' || tag === 'dinner') {
      if (!r.meal?.includes(tag)) continue;
    } else if (tag === 'quick') {
      if (!(r.time != null && r.time <= QUICK_MAX_MIN)) continue; // only when a time is known
    } else if (tag === 'street') {
      if (!r.tags.includes('street')) continue;
    } else if (tag === 'desserts' || tag === 'beverages') {
      if (r.category !== tag) continue;
    }
    const rel = recipeRelevance(r, q, ingredients);
    if (rel > 0) out.push({ r, rel });
  }
  // Equal relevance: full recipes (ingredients, cost, method) before video-only cards, then name order.
  out.sort((a, b) => b.rel - a.rel || Number(b.r.hasRecipe || false) - Number(a.r.hasRecipe || false) || Number(a.r.home || false) - Number(b.r.home || false) || a.r.name.localeCompare(b.r.name));
  return out.map((x) => x.r);
}

/* ---------------- quantities & cost ---------------- */

export function fmtQty(qty, unit) {
  if (unit === 'g' || unit === 'ml') {
    if (qty >= 1000) return `${+(qty / 1000).toFixed(2)} ${unit === 'g' ? 'kg' : 'L'}`;
    if (qty < 1) return `${+qty.toFixed(2)} ${unit}`;
    return `${Math.round(qty)} ${unit}`;
  }
  return `${+qty.toFixed(qty < 1 ? 2 : 1)}`;
}

/**
 * Homemade cost for `servings`.
 *  consumedPaise: value of what the recipe uses (qty ÷ pack size × pack price).
 *  spendPaise:    what you must actually buy now: whole packs of every ingredient NOT already at home.
 *  A missing price is never guessed: the line is flagged and totals are marked incomplete.
 */
export function costRecipe(recipe, ingredients, { servings = 2, prices = {}, have = [], extraPaise = 0, energy = { include: true, paisePerHour: 950 } } = {}) {
  const haveSet = new Set(have);
  const lines = recipe.ings.map(([id, perServing]) => {
    const ing = ingredients[id];
    const qty = perServing * servings;
    const user = prices[id];
    const packPricePaise = Number.isInteger(user) && user >= 0 ? user : ing.packPricePaise;
    const priceSource = Number.isInteger(user) && user >= 0 ? 'user' : ing.packPricePaise == null ? 'missing' : 'estimate';
    const atHome = haveSet.has(id);
    const consumedPaise = packPricePaise == null ? null : Math.round((qty / ing.packQty) * packPricePaise);
    const packs = Math.max(1, Math.ceil(qty / ing.packQty - 1e-9));
    const spendPaise = atHome ? 0 : packPricePaise == null ? null : packs * packPricePaise;
    return { id, name: ing.name, unit: ing.unit, qty: +qty.toFixed(3), qtyLabel: fmtQty(qty, ing.unit), packQty: ing.packQty, packLabel: fmtQty(ing.packQty, ing.unit), packPricePaise, priceSource, consumedPaise, have: atHome, packsToBuy: atHome ? 0 : packs, spendPaise, pantry: ing.flags.includes('P') };
  });
  const missingPrices = lines.filter((l) => l.packPricePaise == null).map((l) => l.name);
  const consumedPaise = lines.reduce((s, l) => s + (l.consumedPaise || 0), 0);
  const spendPaise = lines.reduce((s, l) => s + (l.spendPaise || 0), 0);
  const energyPaise = energy?.include && recipe.time ? Math.round((recipe.time / 60) * (energy.paisePerHour ?? 950)) : 0;
  const extra = Math.max(0, Math.round(extraPaise || 0));
  const totalPaise = consumedPaise + energyPaise + extra;
  return {
    servings,
    lines,
    consumedPaise,
    spendPaise: spendPaise + extra,
    energyPaise,
    extraPaise: extra,
    totalPaise,
    perServingPaise: Math.round(totalPaise / servings),
    complete: missingPrices.length === 0,
    missingPrices,
    estimated: lines.some((l) => l.priceSource === 'estimate'),
    shoppingList: lines.filter((l) => !l.have).map((l) => ({ id: l.id, name: l.name, qtyLabel: l.qtyLabel, packs: l.packsToBuy, packLabel: l.packLabel, spendPaise: l.spendPaise })),
  };
}

/** Servings one ordered unit feeds, from the dataset portion label (estimate; recipes state
 *  2 pcs of samosa / idli / vada / gulab jamun as one serving, 8 momos as two). */
export function servingsPerOrderUnit(portionSize, category) {
  const p = String(portionSize || 'regular').toLowerCase();
  if (p === 'half') return 0.5;
  if (p === 'medium' && category === 'pizza') return 2;
  if (p === 'large') return 3;
  if (p === '8 pcs') return 2;
  return 1;
}

/** Savings maths for Cook vs Order: equal servings on both sides. */
export function cookVsOrderMaths(onlinePaise, homePaise) {
  const savingsPaise = onlinePaise - homePaise;
  const savingsPct = onlinePaise > 0 ? Math.round((savingsPaise / onlinePaise) * 1000) / 10 : 0;
  return { savingsPaise, savingsPct, cheaper: savingsPaise > 0 ? 'home' : savingsPaise < 0 ? 'online' : 'same' };
}

/* ---------------- AI Kitchen Assistant: ingredient matching ---------------- */

/** Resolve free-text ingredient words ("aloo", "tomatoes", "chiken") to ingredient ids. */
export function resolveIngredientWords(words, ingredients, chips = []) {
  const ids = new Set();
  const unknown = [];
  const chipMap = new Map(chips.map(([label, list]) => [normName(label), list]));
  for (const raw of words) {
    const w = normName(raw);
    if (!w) continue;
    if (ingredients[w]) {
      ids.add(w);
      continue;
    }
    if (chipMap.has(w)) {
      chipMap.get(w).forEach((x) => ids.add(x));
      continue;
    }
    const wt = tokens(w).join(' ');
    let best = null;
    let bestSim = 0;
    for (const [id, ing] of Object.entries(ingredients)) {
      for (const name of [ing.name, ...ing.aliases]) {
        const nt = tokens(name).join(' ');
        const sim = nt === wt ? 1 : nt.split(' ').includes(wt) ? 0.9 : wt.length >= 4 && lev(wt, nt, 1) <= 1 ? 0.8 : 0;
        if (sim > bestSim) {
          bestSim = sim;
          best = id;
        }
      }
    }
    if (best) {
      ids.add(best);
      // "chicken" / "rice" / "cheese" cover their close variants
      for (const [, list] of chips) if (list.includes(best)) list.forEach((x) => ids.add(x));
    } else unknown.push(String(raw).slice(0, 40));
  }
  return { ids: [...ids], unknown };
}

const ALLERGY_WORDS = {
  dairy: ['dairy'], milk: ['dairy'], lactose: ['dairy'], paneer: ['dairy'], cheese: ['dairy'],
  nut: ['nuts', 'peanut'], nuts: ['nuts', 'peanut'], cashew: ['nuts'], peanut: ['peanut'], groundnut: ['peanut'],
  gluten: ['gluten'], wheat: ['gluten'], egg: ['egg'], eggs: ['egg'], soy: ['soy'], soya: ['soy'],
};
/** Allergy text → allergen tags + raw words (also matched against ingredient names). */
export function parseAllergies(text) {
  const tags = new Set();
  const words = [];
  for (const part of String(text || '').toLowerCase().split(/[,;/\n]|\band\b/)) {
    const w = part.trim().replace(/[^a-z\s]/g, '');
    if (w.length < 2) continue;
    words.push(w);
    (ALLERGY_WORDS[w] || ALLERGY_WORDS[singular(w)] || []).forEach((t) => tags.add(t));
  }
  return { tags: [...tags], words };
}

export const KITCHEN_WEIGHTS = Object.freeze({ coverage: 0.6, time: 0.15, cost: 0.15, cuisine: 0.1 });

/**
 * Rank recipes for the ingredients a user has. Hard constraints (never relaxed): diet, allergies,
 * max cooking time, additional-spend budget (when every missing price is known). Score:
 *   0.6·coverage + 0.15·timeFit + 0.15·costFit + 0.1·cuisineFit
 * coverage = Σ weight(have) / Σ weight over non-pantry ingredients; weight = 1 + 3 × cost share.
 */
export function matchKitchen(index, ingredients, { have = [], diet = 'any', maxTime = null, servings = 2, cuisine = '', budgetPaise = null, allergies = '', pantry = true, limit = 12 } = {}) {
  const haveSet = new Set(have);
  const allergy = parseAllergies(allergies);
  const excluded = { diet: 0, allergy: 0, time: 0, budget: 0, unconfirmed: 0 };
  const results = [];
  for (const r of index.list) {
    if (!r.hasRecipe) continue;
    if (diet === 'veg' && r.diet !== 'veg') { excluded.diet++; continue; }
    if (diet === 'egg' && r.diet === 'non-veg') { excluded.diet++; continue; }
    if (diet === 'vegan' && r.vegan !== true) { r.vegan === null ? excluded.unconfirmed++ : excluded.diet++; continue; }
    if (diet === 'jain' && r.jain !== true) { r.jain === null ? excluded.unconfirmed++ : excluded.diet++; continue; }
    const allergyHit = r.allergens.find((a) => allergy.tags.includes(a)) || r.ings.find(([id]) => allergy.words.some((w) => [ingredients[id].name, ...ingredients[id].aliases].some((n) => normName(n).includes(w))))?.[0];
    if (allergyHit) { excluded.allergy++; continue; }
    if (maxTime && (r.time == null || r.time > maxTime)) { excluded.time++; continue; }

    const isPantry = (id) => pantry && ingredients[id].flags.includes('P');
    const core = r.ings.filter(([id]) => !isPantry(id));
    const per = core.map(([id, q]) => ({ id, value: ingredients[id].packPricePaise == null ? 0 : (q / ingredients[id].packQty) * ingredients[id].packPricePaise }));
    const totalValue = per.reduce((s, x) => s + x.value, 0) || 1;
    let wHave = 0, wAll = 0;
    const matched = [], missing = [];
    for (const x of per) {
      const w = 1 + 3 * (x.value / totalValue);
      wAll += w;
      if (haveSet.has(x.id)) { wHave += w; matched.push(x.id); } else missing.push(x.id);
    }
    if (!matched.length) continue;
    const coverage = wAll ? wHave / wAll : 0;
    if (coverage < 0.25) continue;
    const cost = costRecipe(r, ingredients, { servings, have: [...haveSet, ...r.ings.filter(([id]) => isPantry(id)).map(([id]) => id)], energy: { include: false } });
    const extraKnown = cost.lines.filter((l) => !l.have).every((l) => l.spendPaise != null);
    if (budgetPaise != null && extraKnown && cost.spendPaise > budgetPaise) { excluded.budget++; continue; }
    const timeFit = r.time == null ? 0.5 : Math.max(0, 1 - r.time / (maxTime || 90));
    const costFit = budgetPaise ? Math.max(0, 1 - cost.spendPaise / budgetPaise) : Math.max(0, 1 - cost.spendPaise / 30000);
    const cuisineFit = cuisine ? (normName(r.cuisine).includes(normName(cuisine)) || normName(r.category).includes(normName(cuisine)) ? 1 : 0) : 0.5;
    const score = KITCHEN_WEIGHTS.coverage * coverage + KITCHEN_WEIGHTS.time * timeFit + KITCHEN_WEIGHTS.cost * costFit + KITCHEN_WEIGHTS.cuisine * cuisineFit;
    results.push({
      key: r.key,
      score: Math.round(score * 1000) / 1000,
      matchPct: Math.round(coverage * 100),
      have: matched.map((id) => ingredients[id].name),
      missing: missing.map((id) => ingredients[id].name),
      extraSpendPaise: extraKnown ? cost.spendPaise : null,
      extraSpendKnown: extraKnown,
      parts: { coverage: +coverage.toFixed(3), timeFit: +timeFit.toFixed(3), costFit: +costFit.toFixed(3), cuisineFit },
    });
  }
  results.sort((a, b) => b.score - a.score || b.matchPct - a.matchPct);
  return { results: results.slice(0, limit), excluded, allergyTags: allergy.tags, allergyWords: allergy.words };
}
