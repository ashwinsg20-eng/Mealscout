// AI Group Negotiator: constraint optimisation for group meals.
// Pure module (no DB). The service layer supplies the dishes, the per-restaurant offers and a
// `priceOrder` callback that runs the normal bill engine + Find Best Coupon for one order.
//
// Pipeline (documented in GROUP_PLANNER.md):
//   1. Candidate units: per restaurant, the main dishes allowed by the group's food preferences,
//      diets and avoid/allergy words. Curries are bundled with 2 breads when the outlet lists one.
//   2. Forced picks (preference satisfaction): for every preference target (member's preferred food,
//      cuisine, spice, top votes, group food cards), the cheapest compatible matching unit is added.
//   3. Bounded covering knapsack (dynamic programming): fill the remaining servings at minimum cost
//      such that   total servings ≥ group size   and   vegetarian servings ≥ vegetarian members.
//      State = (veg half-servings, total half-servings), capped at the requirement. Each unit is
//      bounded (variety cap: at most ~60% of the servings from one dish) via binary splitting.
//   4. Extras (sides / desserts / drinks) if requested and compatible with everybody.
//   5. Exact evaluation: each restaurant group is priced on every platform as its own order
//      (fees, packaging, taxes, small-order fee, best eligible coupon). Single-platform and
//      multi-platform (cheapest platform per restaurant) options are compared.
//   6. Hard constraints: final payable ≤ budget, diets, servings, location, max ETA (when known).
//      Valid plans are scored on satisfaction, cost, rating, speed and number of orders.
// Two-restaurant plans are also generated when they satisfy more preferences than either restaurant alone.

import { dishMatchesMood } from './moods.js';

export const DIETS = ['veg', 'nonveg', 'vegan', 'jain', 'none'];
export const DIET_LABEL = { veg: 'Vegetarian', nonveg: 'Non-vegetarian', vegan: 'Vegan', jain: 'Jain', none: 'No restriction' };

// Homepage/planner preference cards → dataset categories.
export const PREFERENCE_CARDS = Object.freeze({
  pizza_party: { label: 'Pizza Party', mains: ['pizza'] },
  indian_meals: { label: 'Indian Meals', mains: ['north indian', 'thali'] },
  fast_food: { label: 'Fast Food', mains: ['burgers', 'sandwiches', 'rolls'], sides: true },
  chinese: { label: 'Chinese Food', mains: ['chinese', 'momos'] },
  biryani_party: { label: 'Biryani Party', mains: ['biryani'] },
  south_indian: { label: 'South Indian', mains: ['south indian', 'breakfast'] },
  party_snacks: { label: 'Party Snacks', mains: ['snacks'], sides: true },
  healthy: { label: 'Healthy Options', mains: ['healthy food'] },
  desserts: { label: 'Desserts', desserts: true },
  mixed: { label: 'Mixed Cuisine', all: true },
  surprise: { label: 'Surprise Us', all: true },
});
export const CARD_IDS = Object.keys(PREFERENCE_CARDS);
export const OPTIMIZE_FOR = ['value', 'price', 'fastest', 'rating', 'satisfaction'];

// Soft-constraint weights per optimisation goal: satisfaction, cost, rating, speed, simplicity.
export const SCORE_WEIGHTS = Object.freeze({
  value: { satisfaction: 0.5, cost: 0.2, rating: 0.12, speed: 0.08, simplicity: 0.1 },
  price: { satisfaction: 0.15, cost: 0.6, rating: 0.1, speed: 0.05, simplicity: 0.1 },
  fastest: { satisfaction: 0.15, cost: 0.15, rating: 0.1, speed: 0.5, simplicity: 0.1 },
  rating: { satisfaction: 0.15, cost: 0.15, rating: 0.5, speed: 0.1, simplicity: 0.1 },
  satisfaction: { satisfaction: 0.6, cost: 0.15, rating: 0.1, speed: 0.05, simplicity: 0.1 },
});

// A multi-platform split is recommended only if it saves at least this much versus one platform.
export const SPLIT_MIN_SAVING_PAISE = 3000;
export const SPLIT_MIN_SAVING_PCT = 5;

/* ------------------------------------------------------------------------------------------ */
/* Dish facts                                                                                 */
/* ------------------------------------------------------------------------------------------ */

export function dishRole(d) {
  if (d.category === 'desserts') return 'dessert';
  if (d.category === 'beverages') return 'beverage';
  if (d.category === 'fast food') return 'side';
  if (d.category === 'snacks' && !/pav bhaji/i.test(d.canonicalName)) return 'side';
  if (d.category === 'north indian' && /\b(naan|roti|paratha|kulcha)\b/i.test(d.canonicalName)) return 'bread';
  return 'main';
}

/** Curries that are normally eaten with bread. */
export const needsBread = (d) => d.category === 'north indian' && dishRole(d) === 'main' && !/bhature|thali/i.test(d.canonicalName);

/**
 * ESTIMATED main servings, in half-servings (the dataset has no serving-size data).
 * regular / combo / 8-pc momos / 2-pc idli = 1 serving, "half" = ½, medium pizza = 2, large = 3.
 */
export function servingHalves(d) {
  const p = String(d.portionSize || 'regular').toLowerCase();
  if (p === 'half') return 1;
  if (p === 'large') return 6;
  if (d.category === 'pizza' && p === 'medium') return 4;
  return 2;
}

/** Strict dietary compatibility. Vegan / Jain need an explicit flag: never assumed. */
export function dietAllows(diet, d) {
  switch (diet) {
    case 'veg':
      return d.foodType === 'veg' || d.foodType === 'vegan';
    // The catalogue marks verified vegan / Jain dishes with isVegan / isJain (null = unknown, never assumed).
    case 'vegan':
      return d.foodType === 'vegan' || d.isVegan === true;
    case 'jain':
      return d.jain === true || d.isJain === true;
    default:
      return true;
  }
}

// Common allergen words → words that may appear in dish names/ingredients. Matching only ever
// EXCLUDES dishes; it never certifies a dish as allergen-free (the dataset has no allergen data).
const ALLERGEN_SYNONYMS = {
  nut: ['nut', 'nuts', 'cashew', 'almond', 'peanut', 'walnut', 'pistachio', 'kaju', 'badam'],
  peanut: ['peanut', 'groundnut', 'moongphali'],
  dairy: ['milk', 'paneer', 'butter', 'cheese', 'cream', 'ghee', 'curd', 'yogurt', 'yoghurt', 'khoa', 'mawa', 'malai', 'lassi'],
  milk: ['milk', 'paneer', 'butter', 'cheese', 'cream', 'ghee', 'curd', 'yogurt', 'khoa', 'mawa', 'malai'],
  lactose: ['milk', 'paneer', 'butter', 'cheese', 'cream', 'ghee', 'curd', 'yogurt', 'khoa', 'mawa', 'malai'],
  gluten: ['wheat', 'maida', 'naan', 'bread', 'pav', 'bun', 'pizza', 'noodles', 'bhature', 'roti', 'sandwich', 'toast', 'semolina', 'rava', 'sooji', 'brownie', 'cake'],
  wheat: ['wheat', 'maida', 'naan', 'bread', 'pav', 'bun', 'pizza', 'noodles', 'bhature', 'roti', 'sandwich', 'toast'],
  egg: ['egg', 'eggs', 'mayonnaise', 'mayo'],
  soy: ['soy', 'soya', 'tofu'],
  shellfish: ['prawn', 'shrimp', 'crab', 'lobster'],
  fish: ['fish', 'prawn', 'shrimp'],
  sesame: ['sesame', 'til'],
};

export function exclusionWords(text) {
  const out = new Set();
  for (const raw of String(text || '').toLowerCase().split(/[,;/]|\band\b/)) {
    const w = raw.trim().replace(/[^a-z\s-]/g, '').replace(/\s+/g, ' ');
    if (w.length < 3) continue;
    out.add(w);
    const stem = w.replace(/(ies|es|s)$/, '');
    for (const [k, syn] of Object.entries(ALLERGEN_SYNONYMS)) if (k === w || k === stem) syn.forEach((s) => out.add(s));
  }
  return [...out].slice(0, 40);
}

export function dishMentions(d, words) {
  if (!words?.length) return false;
  const text = ` ${`${d.canonicalName} ${d.ingredients || ''} ${d.description || ''}`.toLowerCase().replace(/[^a-z]+/g, ' ')} `;
  return words.some((w) => {
    const stem = w.replace(/(ies|es|s)$/, '');
    return text.includes(` ${w} `) || text.includes(` ${w}s `) || (stem.length >= 3 && (text.includes(` ${stem} `) || text.includes(` ${stem}s `) || text.includes(` ${stem}es `)));
  });
}

/* ------------------------------------------------------------------------------------------ */
/* Bounded covering knapsack (DP)                                                             */
/* ------------------------------------------------------------------------------------------ */

/**
 * Minimum-cost multiset of units such that veg half-servings ≥ needV and total half-servings ≥ needT.
 * @param {{cost:number, halves:number, veg:boolean, cap?:number}[]} units
 * @returns {{cost:number, counts:number[]}|null}
 */
export function coverDP(units, needV, needT, { capped = true } = {}) {
  needV = Math.max(0, needV);
  needT = Math.max(0, needT);
  const counts0 = new Array(units.length).fill(0);
  if (needT === 0 && needV === 0) return { cost: 0, counts: counts0 };
  const W = needT + 1;
  const S = (needV + 1) * W;
  let dp = new Float64Array(S).fill(Infinity);
  dp[0] = 0;
  const layers = [];
  const variety = capped && units.length > 1;
  units.forEach((un, u) => {
    if (!(un.halves > 0) || !Number.isFinite(un.cost)) return;
    const useful = Math.ceil(needT / un.halves);
    let cap = variety ? Math.max(1, Math.ceil((needT * 0.6) / un.halves)) : useful;
    cap = Math.min(cap, useful, un.cap ?? 50);
    let rem = cap;
    let k = 1;
    while (rem > 0) {
      const take = Math.min(k, rem);
      rem -= take;
      k *= 2;
      const next = dp.slice();
      const from = new Int32Array(S).fill(-1);
      const dv = un.veg ? un.halves * take : 0;
      const dt = un.halves * take;
      const dc = un.cost * take;
      for (let v = 0; v <= needV; v++) {
        for (let t = 0; t <= needT; t++) {
          const s = v * W + t;
          const c = dp[s];
          if (c === Infinity) continue;
          const ns = Math.min(needV, v + dv) * W + Math.min(needT, t + dt);
          if (c + dc < next[ns] - 1e-9) {
            next[ns] = c + dc;
            from[ns] = s;
          }
        }
      }
      layers.push({ u, take, from });
      dp = next;
    }
  });
  const target = needV * W + needT;
  if (dp[target] === Infinity) {
    // Variety cap made it infeasible (e.g. only one veg dish): retry without it.
    return variety ? coverDP(units, needV, needT, { capped: false }) : null;
  }
  const counts = counts0;
  let s = target;
  for (let i = layers.length - 1; i >= 0; i--) {
    const f = layers[i].from[s];
    if (f >= 0) {
      counts[layers[i].u] += layers[i].take;
      s = f;
    }
  }
  return { cost: dp[target], counts };
}

/* ------------------------------------------------------------------------------------------ */
/* Request normalisation                                                                      */
/* ------------------------------------------------------------------------------------------ */

export function normaliseRequest(req) {
  const size = req.size;
  const diets = Object.fromEntries(DIETS.map((d) => [d, Math.max(0, Math.floor(req.diets?.[d] ?? 0))]));
  const assigned = diets.veg + diets.nonveg + diets.vegan + diets.jain;
  diets.none = Math.max(0, size - assigned);
  const members = (req.members || []).slice(0, size).map((m, i) => ({
    index: i,
    name: m.name || `Member ${i + 1}`,
    diet: DIETS.includes(m.diet) ? m.diet : 'none',
    preferredFood: m.preferredFood || '',
    cuisine: m.cuisine || '',
    spice: m.spice || 'any',
    avoid: m.avoid || '',
    allergies: m.allergies || '',
    maxContributionPaise: m.maxContributionPaise ?? null,
    matchDishIds: m.matchDishIds || [],
  }));
  const cards = (req.cards || []).filter((c) => PREFERENCE_CARDS[c]);
  return {
    _normalised: true,
    size,
    diets,
    budgetPaise: req.budgetPaise,
    cards,
    members,
    maxEta: req.maxEta ?? null,
    optimizeFor: OPTIMIZE_FOR.includes(req.optimizeFor) ? req.optimizeFor : 'value',
    singlePlatformOnly: Boolean(req.singlePlatformOnly),
    includeDrinks: Boolean(req.includeDrinks),
    votes: (req.votes || []).filter((v) => v.dishId && v.count > 0),
  };
}

/** Diet counts must add up to the group size. */
export function validateDiets(size, diets) {
  const sum = DIETS.reduce((s, d) => s + (diets?.[d] ?? 0), 0);
  if (DIETS.some((d) => (diets?.[d] ?? 0) < 0)) return 'Diet counts cannot be negative.';
  if (sum !== size) return `Diet counts add up to ${sum}, but the group has ${size} people.`;
  return null;
}

/* ------------------------------------------------------------------------------------------ */
/* Preference targets                                                                         */
/* ------------------------------------------------------------------------------------------ */

function buildTargets(r, dishes) {
  const T = [];
  const byCat = (cats) => new Set(dishes.filter((d) => cats.includes(d.category)).map((d) => d.dishId));
  for (const m of r.members) {
    const diet = m.diet;
    if (m.matchDishIds.length)
      T.push({ id: `m${m.index}-food`, memberIndex: m.index, kind: 'food', label: `${m.name} wants ${m.preferredFood}`, dishIds: new Set(m.matchDishIds), diet, weight: 1 });
    if (m.cuisine) {
      const q = m.cuisine.toLowerCase();
      const ids = new Set(dishes.filter((d) => d.cuisine?.toLowerCase().includes(q) || d.category?.toLowerCase().includes(q)).map((d) => d.dishId));
      if (ids.size) T.push({ id: `m${m.index}-cuisine`, memberIndex: m.index, kind: 'cuisine', label: `${m.name} prefers ${m.cuisine}`, dishIds: ids, diet, weight: 0.5 });
      else T.push({ id: `m${m.index}-cuisine`, memberIndex: m.index, kind: 'cuisine', label: `${m.name} prefers ${m.cuisine}`, dishIds: new Set(), diet, weight: 0.5, unknown: true });
    }
    if (m.spice === 'spicy')
      T.push({ id: `m${m.index}-spicy`, memberIndex: m.index, kind: 'spice', label: `${m.name} likes spicy food`, dishIds: new Set(dishes.filter((d) => dishMatchesMood(d, 'spicy')).map((d) => d.dishId)), diet, weight: 0.5 });
  }
  const maxVotes = Math.max(0, ...r.votes.map((v) => v.count));
  for (const v of r.votes.slice().sort((a, b) => b.count - a.count).slice(0, 5)) {
    const d = dishes.find((x) => x.dishId === v.dishId);
    if (d) T.push({ id: `vote-${v.dishId}`, memberIndex: null, kind: 'vote', label: `Group vote: ${d.canonicalName} (${v.count})`, dishIds: new Set([v.dishId]), diet: null, weight: 0.3 + 0.5 * (v.count / maxVotes) });
  }
  for (const c of r.cards) {
    const card = PREFERENCE_CARDS[c];
    if (card.all) continue;
    const cats = [...(card.mains || []), ...(card.desserts ? ['desserts'] : [])];
    T.push({ id: `card-${c}`, memberIndex: null, kind: 'card', label: `Group: ${card.label}`, dishIds: byCat(cats), diet: null, weight: 0.5 });
  }
  return T.sort((a, b) => b.weight - a.weight);
}

/* ------------------------------------------------------------------------------------------ */
/* Main entry                                                                                 */
/* ------------------------------------------------------------------------------------------ */

/**
 * @param {object} args
 * @param {object[]} args.dishes         catalogue dishes ({dishId, canonicalName, category, cuisine, foodType, portionSize, ingredients, description})
 * @param {Map<string, {restaurantId, name, distanceKm, dishes: Map<string, {minPaise:number, platforms:string[]}>}>} args.restaurants
 * @param {(restaurantId:string, platformId:string, items:{dishId:string, quantity:number}[]) => object|null} args.priceOrder
 * @param {string[]} args.platformIds
 * @param {object} args.request           see normaliseRequest()
 */
export function planGroupMeal({ dishes, restaurants, priceOrder, platformIds, request }) {
  const r = normaliseRequest(request);
  const dishById = new Map(dishes.map((d) => [d.dishId, d]));
  const presentDiets = DIETS.filter((d) => r.diets[d] > 0);
  const avoidWords = exclusionWords(r.members.map((m) => m.avoid).join(','));
  const allergyWords = exclusionWords(r.members.map((m) => m.allergies).join(','));
  const excludeWords = [...new Set([...avoidWords, ...allergyWords])];
  const conflicts = [];
  const notes = [];

  // --- strict diets that the data cannot satisfy ---
  for (const diet of ['vegan', 'jain']) {
    if (r.diets[diet] > 0 && !dishes.some((d) => dietAllows(diet, d) && dishRole(d) === 'main')) {
      conflicts.push({
        type: 'diet',
        message: `${r.diets[diet]} ${DIET_LABEL[diet].toLowerCase()} member(s): no dish in MealScout's data is verified ${DIET_LABEL[diet].toLowerCase()}, so this restriction cannot be met.`,
        suggestion: `Check ${DIET_LABEL[diet].toLowerCase()} options directly with a restaurant. MealScout will not guess.`,
      });
    }
  }

  // --- allowed main categories from the preference cards ---
  const cardObjs = r.cards.map((c) => PREFERENCE_CARDS[c]);
  const anyAll = !cardObjs.length || cardObjs.some((c) => c.all);
  const mainCats = anyAll ? null : new Set(cardObjs.flatMap((c) => c.mains || []));
  const onlyExtras = mainCats && mainCats.size === 0; // e.g. only "Desserts" selected → any main
  const wantSides = cardObjs.some((c) => c.sides);
  const wantDesserts = cardObjs.some((c) => c.desserts);
  const sharedOk = (d) => presentDiets.every((diet) => dietAllows(diet, d));
  const someoneCanEat = (d) => presentDiets.some((diet) => dietAllows(diet, d));
  const excluded = (d) => dishMentions(d, excludeWords);

  const targets = buildTargets(r, dishes);
  for (const m of r.members) {
    if (m.preferredFood && !m.matchDishIds.length) notes.push(`No dish in the catalogue matches “${m.preferredFood}” (${m.name}).`);
    else if (m.matchDishIds.length && !m.matchDishIds.some((id) => dishById.get(id) && dietAllows(m.diet, dishById.get(id))))
      conflicts.push({ type: 'preference', message: `${m.name} asked for ${m.preferredFood}, which does not fit their ${DIET_LABEL[m.diet].toLowerCase()} diet.`, suggestion: 'The diet always wins, so this preference is skipped.' });
  }
  if (allergyWords.length)
    notes.push(`Allergy check: dishes whose listed name or ingredients mention ${allergyWords.slice(0, 6).join(', ')}${allergyWords.length > 6 ? '…' : ''} were excluded. MealScout has no verified allergen data and cannot confirm any dish is free of an allergen. Confirm with the restaurant.`);

  const needT = r.size * 2;
  const needV = (r.diets.veg + r.diets.vegan + r.diets.jain) * 2;
  const candidates = [];
  const seen = new Set();

  // Units available at one restaurant.
  function unitsAt(rest, { mains = true } = {}) {
    const units = [];
    const breadEntry = [...rest.dishes.entries()].find(([id]) => {
      const d = dishById.get(id);
      return d && dishRole(d) === 'bread' && sharedOkOrVeg(d) && !excluded(d);
    });
    for (const [id, info] of rest.dishes) {
      const d = dishById.get(id);
      if (!d || excluded(d) || !someoneCanEat(d)) continue;
      const role = dishRole(d);
      if (mains && role !== 'main') continue;
      if (mains && mainCats && !onlyExtras && !mainCats.has(d.category)) continue;
      const comps = [{ dishId: id, quantity: 1 }];
      let cost = info.minPaise;
      let bread = false;
      if (role === 'main' && needsBread(d) && breadEntry) {
        comps.push({ dishId: breadEntry[0], quantity: 2 });
        cost += 2 * breadEntry[1].minPaise;
        bread = true;
      }
      const vegOk = dietAllows('veg', d) && (!bread || dietAllows('veg', dishById.get(breadEntry[0])));
      units.push({ key: id, dish: d, role, comps, cost, halves: role === 'main' ? servingHalves(d) : 0, veg: vegOk, bread });
    }
    return units;
  }
  function sharedOkOrVeg(d) {
    return dietAllows('veg', d) || sharedOk(d);
  }

  function addUnit(bag, unit, qty, reason, memberIndex = null) {
    const cur = bag.get(unit.key);
    if (cur) {
      cur.qty += qty;
      if (memberIndex != null && !cur.forMembers.includes(memberIndex)) cur.forMembers.push(memberIndex);
      if (reason && !cur.reasons.includes(reason)) cur.reasons.push(reason);
    } else bag.set(unit.key, { unit, qty, reasons: reason ? [reason] : [], forMembers: memberIndex != null ? [memberIndex] : [] });
  }

  const unitOkForTarget = (u, t) => t.dishIds.has(u.key) && (t.diet ? dietAllows(t.diet, u.dish) : sharedOk(u.dish) || someoneCanEat(u.dish));

  // Build a combination for a set of restaurants. `assign(target)` chooses where a forced pick goes.
  function buildCombo(rests, { forced = true, extras = true, skip = new Set() }) {
    const bags = new Map(rests.map((x) => [x.restaurantId, new Map()]));
    const unitLists = new Map(rests.map((x) => [x.restaurantId, { mains: unitsAt(x), all: unitsAt(x, { mains: false }) }]));
    let vegH = 0;
    let totH = 0;
    const satisfiedBy = new Map();
    if (forced) {
      for (const t of targets) {
        if (!t.dishIds.size || skip.has(t.id)) continue;
        // already satisfied by something in the bags?
        let hit = null;
        for (const [rid, bag] of bags) for (const e of bag.values()) if (!hit && unitOkForTarget(e.unit, t)) hit = { rid, e };
        if (hit) {
          satisfiedBy.set(t.id, hit.e.unit.key);
          if (t.memberIndex != null && !hit.e.forMembers.includes(t.memberIndex)) hit.e.forMembers.push(t.memberIndex);
          continue;
        }
        let best = null;
        for (const x of rests) {
          for (const u of unitLists.get(x.restaurantId).all) {
            if (!unitOkForTarget(u, t)) continue;
            if (!best || u.cost < best.u.cost) best = { u, rid: x.restaurantId };
          }
        }
        if (best) {
          addUnit(bags.get(best.rid), best.u, 1, t.label, t.memberIndex);
          satisfiedBy.set(t.id, best.u.key);
          if (best.u.role === 'main') {
            totH += best.u.halves;
            if (best.u.veg) vegH += best.u.halves;
          }
        }
      }
    }
    // Strict vegan / jain members need their own servings (only possible with flagged dishes).
    for (const diet of ['vegan', 'jain']) {
      if (!r.diets[diet]) continue;
      let need = r.diets[diet] * 2;
      for (const x of rests) {
        const opts = unitLists.get(x.restaurantId).mains.filter((u) => dietAllows(diet, u.dish)).sort((a, b) => a.cost / a.halves - b.cost / b.halves);
        if (!opts.length || need <= 0) continue;
        const q = Math.ceil(need / opts[0].halves);
        addUnit(bags.get(x.restaurantId), opts[0], q, `${DIET_LABEL[diet]} servings`);
        totH += q * opts[0].halves;
        vegH += q * opts[0].halves;
        need -= q * opts[0].halves;
      }
      if (need > 0) return null;
    }
    // DP fill of the remaining servings, at the restaurant where it is cheapest.
    const remV = Math.max(0, needV - vegH);
    const remT = Math.max(0, needT - totH);
    if (remV > 0 || remT > 0) {
      let bestFill = null;
      for (const x of rests) {
        const units = unitLists.get(x.restaurantId).mains.filter((u) => u.halves > 0);
        if (!units.length) continue;
        const res = coverDP(units, remV, remT);
        if (res && (!bestFill || res.cost < bestFill.res.cost)) bestFill = { res, units, rid: x.restaurantId };
      }
      if (!bestFill) return null;
      bestFill.res.counts.forEach((c, i) => c > 0 && addUnit(bags.get(bestFill.rid), bestFill.units[i], c, 'Fills the group’s servings at the lowest cost'));
    }
    // Extras: shared by everyone, so they must suit every diet present.
    const extraNotes = [];
    if (extras) {
      const home = rests.reduce((a, b) => (bags.get(a.restaurantId).size >= bags.get(b.restaurantId).size ? a : b));
      const addExtra = (role, qty, label) => {
        let best = null;
        for (const x of [home, ...rests.filter((y) => y !== home)]) {
          for (const u of unitLists.get(x.restaurantId).all) if (u.role === role && sharedOk(u.dish) && (!best || u.cost < best.u.cost)) best = { u, rid: x.restaurantId };
          if (best) break;
        }
        if (best) addUnit(bags.get(best.rid), best.u, qty, label);
        else extraNotes.push(`${label}: none available at the chosen restaurant${rests.length > 1 ? 's' : ''} for everyone’s diet.`);
      };
      // If a forced pick already added one of this kind, top its quantity up instead.
      const topUp = (role, qty, label) => {
        const e = [...bags.values()].flatMap((b) => [...b.values()]).find((x) => x.unit.role === role && sharedOk(x.unit.dish));
        if (e) {
          e.qty = Math.max(e.qty, qty);
          if (!e.reasons.includes(label)) e.reasons.push(label);
        } else addExtra(role, qty, label);
      };
      if (wantSides) topUp('side', Math.ceil(r.size / 2), 'Party snacks to share');
      if (wantDesserts) topUp('dessert', Math.ceil(r.size / 2), 'Desserts to share');
      if (r.includeDrinks) topUp('beverage', r.size, 'One drink each');
    }
    // Flatten into order items.
    const items = [];
    for (const x of rests) {
      for (const e of bags.get(x.restaurantId).values()) {
        for (const c of e.unit.comps) {
          const existing = items.find((i) => i.restaurantId === x.restaurantId && i.dishId === c.dishId);
          const q = c.quantity * e.qty;
          if (existing) existing.quantity += q;
          else
            items.push({
              restaurantId: x.restaurantId,
              dishId: c.dishId,
              quantity: q,
              reasons: c.dishId === e.unit.key ? e.reasons.slice() : ['Bread to go with the curry'],
              forMembers: c.dishId === e.unit.key ? e.forMembers.slice() : [],
            });
        }
      }
    }
    if (!items.length) return null;
    items.forEach((i) => (i.quantity = Math.min(50, i.quantity)));
    return { items, extraNotes, forcedTargets: [...satisfiedBy.keys()] };
  }

  function evaluateCombo(combo, opts, origin) {
    const key = combo.items
      .map((i) => `${i.restaurantId}:${i.dishId}x${i.quantity}`)
      .sort()
      .join('|');
    if (seen.has(key)) return { dup: true };
    seen.add(key);
    const ev = evaluatePlan({ items: combo.items, dishes: dishById, restaurants, priceOrder, platformIds, request: r, targets });
    const c = { ...ev, key, origin, extraNotes: combo.extraNotes, extrasIncluded: opts.extras };
    candidates.push(c);
    return c;
  }

  // Greedy relaxation: if honouring every preference breaks a hard constraint (usually the budget),
  // drop the lowest-weight preference and rebuild, until the plan is valid or nothing is left to drop.
  function consider(rests, opts, origin) {
    const skip = new Set();
    for (let guard = 0; guard <= targets.length; guard++) {
      const combo = buildCombo(rests, { ...opts, skip });
      if (!combo) return null;
      const c = evaluateCombo(combo, opts, skip.size ? `${origin}, relaxed` : origin);
      if (!opts.forced || c.valid) return c.dup ? null : c;
      const droppable = targets.filter((t) => combo.forcedTargets.includes(t.id) && !skip.has(t.id)).sort((a, b) => a.weight - b.weight);
      if (!droppable.length) return c.dup ? null : c;
      skip.add(droppable[0].id);
    }
    return null;
  }

  const rests = [...restaurants.values()];
  for (const x of rests) {
    consider([x], { forced: true, extras: true }, 'preferences');
    consider([x], { forced: false, extras: true }, 'lowest cost');
    consider([x], { forced: true, extras: false }, 'preferences (no extras)');
    consider([x], { forced: false, extras: false }, 'lowest cost (no extras)');
  }
  // Two-restaurant plans: only when they satisfy more preferences than the best single restaurant.
  const bestSingleSat = Math.max(0, ...candidates.filter((c) => c.valid).map((c) => c.satisfaction.score));
  if (targets.some((t) => t.dishIds.size) && bestSingleSat < 1) {
    // Pair candidates: for every preference, the 2 cheapest restaurants that can satisfy it,
    // plus the 3 best single-restaurant plans (bounded: at most 10 restaurants → 45 pairs).
    const pool = new Map();
    for (const t of targets) {
      if (!t.dishIds.size) continue;
      rests
        .map((x) => {
          let min = Infinity;
          for (const [id, info] of x.dishes) {
            const d = dishById.get(id);
            if (d && t.dishIds.has(id) && (t.diet ? dietAllows(t.diet, d) : someoneCanEat(d)) && !excluded(d)) min = Math.min(min, info.minPaise);
          }
          return { x, min };
        })
        .filter((e) => e.min < Infinity)
        .sort((a, b) => a.min - b.min)
        .slice(0, 2)
        .forEach((e) => pool.set(e.x.restaurantId, e.x));
    }
    candidates
      .filter((c) => c.valid)
      .sort((a, b) => b.satisfaction.score - a.satisfaction.score || a.evaluation.chosen.totalPaise - b.evaluation.chosen.totalPaise)
      .slice(0, 3)
      .forEach((c) => pool.set(c.items[0].restaurantId, restaurants.get(c.items[0].restaurantId)));
    const top = [...pool.values()].slice(0, 10);
    for (let i = 0; i < top.length; i++)
      for (let j = i + 1; j < top.length; j++)
        for (const extras of [true, false]) {
          const c = consider([top[i], top[j]], { forced: true, extras }, 'two restaurants');
          // keep a pair only if it beats every single restaurant on preferences
          if (c && c.satisfaction.score <= bestSingleSat) candidates.splice(candidates.indexOf(c), 1);
        }
  }

  // Hard constraints + scoring
  const valid = candidates.filter((c) => c.valid);
  const w = SCORE_WEIGHTS[r.optimizeFor];
  for (const c of valid) {
    const ch = c.evaluation.chosen;
    const parts = {
      satisfaction: c.satisfaction.score,
      cost: Math.max(0, 1 - ch.totalPaise / r.budgetPaise),
      rating: ch.rating == null ? 0 : Math.min(1, Math.max(0, (ch.rating - 3) / 2)),
      speed: ch.etaMinutes == null ? 0 : Math.min(1, Math.max(0, 1 - (ch.etaMinutes - 15) / 45)),
      simplicity: 1 / ch.orderCount,
    };
    c.scoreParts = Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, round3(v)]));
    c.score = round3(Object.keys(w).reduce((s, k) => s + w[k] * parts[k], 0));
  }

  const byScore = valid.slice().sort((a, b) => b.score - a.score || a.evaluation.chosen.totalPaise - b.evaluation.chosen.totalPaise);
  const byPrice = valid.slice().sort((a, b) => a.evaluation.chosen.totalPaise - b.evaluation.chosen.totalPaise || b.score - a.score);
  const byEta = valid.filter((c) => c.evaluation.chosen.etaMinutes != null).sort((a, b) => a.evaluation.chosen.etaMinutes - b.evaluation.chosen.etaMinutes || a.evaluation.chosen.totalPaise - b.evaluation.chosen.totalPaise);

  const picks = [];
  const pick = (c, id, label) => {
    if (!c) return;
    const existing = picks.find((p) => p.plan.key === c.key);
    if (existing) existing.labels.push(label);
    else picks.push({ id, labels: [label], plan: c });
  };
  pick(byScore[0], 'best', 'Best Overall Value');
  pick(byPrice[0], 'cheapest', 'Lowest Total Price');
  pick(byEta[0], 'fastest', 'Fastest Delivery');

  if (!valid.length) conflicts.push(...diagnose(candidates, r, rests.length));

  const plans = picks.map(({ id, labels, plan }) => finalisePlan(plan, { id, labels, request: r, dishById, restaurants, valid, notes }));
  return {
    request: publicRequest(r),
    plans,
    conflicts,
    notes,
    stats: { restaurantsConsidered: rests.length, combinationsEvaluated: candidates.length, validCombinations: valid.length },
    method: 'forced preference picks + bounded covering knapsack (DP) + exact per-platform bill evaluation',
    weights: w,
  };
}

/* ------------------------------------------------------------------------------------------ */
/* Evaluation of a concrete item list (also used after manual edits)                          */
/* ------------------------------------------------------------------------------------------ */

export function evaluatePlan({ items, dishes, restaurants, priceOrder, platformIds, request, targets }) {
  const r = request._normalised ? request : normaliseRequest(request);
  const dishById = dishes instanceof Map ? dishes : new Map(dishes.map((d) => [d.dishId, d]));
  const groups = [...new Set(items.map((i) => i.restaurantId))].map((rid) => ({ restaurantId: rid, items: items.filter((i) => i.restaurantId === rid) }));

  // Price every restaurant group on every platform (each is its own order).
  const perPlatform = platformIds.map((pid) => {
    const orders = [];
    const missing = [];
    for (const g of groups) {
      const o = priceOrder(g.restaurantId, pid, g.items.map((i) => ({ dishId: i.dishId, quantity: i.quantity })));
      if (!o || o.unavailable) missing.push(...(o?.missing || [restaurants.get(g.restaurantId)?.name || g.restaurantId]));
      else orders.push({ restaurantId: g.restaurantId, restaurantName: restaurants.get(g.restaurantId)?.name, platformId: pid, ...o });
    }
    return missing.length ? { platformId: pid, feasible: false, reason: `Not available: ${[...new Set(missing)].slice(0, 4).join(', ')}` } : summarise(pid, orders, r);
  });

  // Multi-platform: per restaurant, the cheapest platform whose order meets the ETA limit.
  let split = null;
  if (groups.length >= 1) {
    const orders = [];
    let ok = true;
    for (const g of groups) {
      const opts = perPlatform.flatMap((p) => (p.feasible ? p.orders.filter((o) => o.restaurantId === g.restaurantId) : []));
      const etaOk = opts.filter((o) => r.maxEta == null || o.etaMinutes == null || o.etaMinutes <= r.maxEta);
      const pool = etaOk.length ? etaOk : opts;
      if (!pool.length) {
        // try any platform pricing even if the single-platform plan was infeasible
        const anyOpts = platformIds.map((pid) => {
          const o = priceOrder(g.restaurantId, pid, g.items.map((i) => ({ dishId: i.dishId, quantity: i.quantity })));
          return o && !o.unavailable ? { restaurantId: g.restaurantId, restaurantName: restaurants.get(g.restaurantId)?.name, platformId: pid, ...o } : null;
        }).filter(Boolean);
        if (!anyOpts.length) {
          ok = false;
          break;
        }
        anyOpts.sort((a, b) => a.bill.finalPaise - b.bill.finalPaise);
        orders.push(anyOpts[0]);
      } else {
        pool.sort((a, b) => a.bill.finalPaise - b.bill.finalPaise);
        orders.push(pool[0]);
      }
    }
    if (ok) split = { ...summarise('split', orders, r), platformsUsed: [...new Set(orders.map((o) => o.platformId))] };
  }

  const singles = perPlatform.filter((p) => p.feasible);
  const validSingles = singles.filter((p) => p.withinBudget && p.withinEta);
  const bestSingle = (validSingles.length ? validSingles : singles).slice().sort((a, b) => a.totalPaise - b.totalPaise)[0] || null;
  const multiUseful = split && split.platformsUsed.length > 1;
  const splitSaving = multiUseful && bestSingle ? bestSingle.totalPaise - split.totalPaise : 0;
  const splitMeaningful = multiUseful && split.withinBudget && split.withinEta && (!bestSingle || splitSaving >= Math.max(SPLIT_MIN_SAVING_PAISE, Math.round((bestSingle.totalPaise * SPLIT_MIN_SAVING_PCT) / 100)));
  let chosen = null;
  let chosenType = null;
  if (!r.singlePlatformOnly && splitMeaningful && (!bestSingle || !(bestSingle.withinBudget && bestSingle.withinEta) || splitSaving > 0)) {
    chosen = split;
    chosenType = 'split';
  } else if (bestSingle) {
    chosen = bestSingle;
    chosenType = 'single';
  } else if (split && !r.singlePlatformOnly) {
    chosen = split;
    chosenType = 'split';
  }

  const feasibleTotals = singles.filter((p) => p.withinEta);
  const bestPrice = feasibleTotals.slice().sort((a, b) => a.totalPaise - b.totalPaise)[0];
  const fastest = singles.filter((p) => p.etaMinutes != null).sort((a, b) => a.etaMinutes - b.etaMinutes || a.totalPaise - b.totalPaise)[0];

  // Servings / diets check (hard constraints, also after manual edits)
  let totH = 0;
  let vegH = 0;
  for (const i of items) {
    const d = dishById.get(i.dishId);
    if (!d || dishRole(d) !== 'main') continue;
    totH += servingHalves(d) * i.quantity;
    if (dietAllows('veg', d)) vegH += servingHalves(d) * i.quantity;
  }
  const needT = r.size * 2;
  const needV = (r.diets.veg + r.diets.vegan + r.diets.jain) * 2;
  const strictMissing = ['vegan', 'jain'].filter((d) => r.diets[d] > 0 && !items.some((i) => dishById.get(i.dishId) && dietAllows(d, dishById.get(i.dishId))));
  const servings = { estimated: true, total: totH / 2, veg: vegH / 2, needed: r.size, vegNeeded: needV / 2, enough: totH >= needT && vegH >= needV && !strictMissing.length, strictMissing };

  const violations = [];
  if (!chosen) violations.push('No platform lists every dish in this combination near you.');
  else {
    if (!chosen.withinBudget) violations.push(`Total ${rupees(chosen.totalPaise)} is over the ${rupees(r.budgetPaise)} budget by ${rupees(chosen.totalPaise - r.budgetPaise)}.`);
    if (!chosen.withinEta) violations.push(`Estimated delivery ~${chosen.etaMinutes} min exceeds the ${r.maxEta}-minute limit.`);
  }
  if (totH < needT) violations.push(`Only about ${totH / 2} main servings for ${r.size} people.`);
  if (vegH < needV) violations.push(`Only about ${vegH / 2} vegetarian servings for ${needV / 2} vegetarian members.`);
  if (strictMissing.length) violations.push(`No verified ${strictMissing.join(' / ')} dish for those members.`);

  const tg = targets || buildTargets(r, [...dishById.values()]);
  const satisfaction = scoreSatisfaction(items, tg, r, dishById);

  return {
    items,
    evaluation: {
      platforms: perPlatform,
      split: multiUseful ? split : null,
      chosen: chosen ? { type: chosenType, ...chosen } : null,
      bestPricePlatform: bestPrice?.platformId ?? null,
      fastestPlatform: fastest?.platformId ?? null,
      singleVsMulti: singleVsMulti(bestSingle, multiUseful ? split : null, splitMeaningful, r),
    },
    servings,
    satisfaction,
    violations,
    valid: violations.length === 0,
  };
}

function summarise(pid, orders, r) {
  const sum = (f) => orders.reduce((s, o) => s + (f(o) ?? 0), 0);
  const food = sum((o) => o.bill.subtotalPaise);
  const discount = sum((o) => o.bill.discountPaise);
  const total = sum((o) => o.bill.finalPaise);
  const charges = total + discount - food;
  const etas = orders.map((o) => o.etaMinutes).filter((x) => x != null);
  const ratings = orders.map((o) => o.rating).filter((x) => x != null);
  const eta = etas.length === orders.length && etas.length ? Math.max(...etas) : null;
  return {
    platformId: pid,
    feasible: true,
    orders,
    orderCount: orders.length,
    foodPaise: food,
    chargesPaise: charges,
    discountPaise: discount,
    totalPaise: total,
    perPersonPaise: Math.ceil(total / r.size),
    remainingPaise: r.budgetPaise - total,
    utilisationPct: Math.round((total / r.budgetPaise) * 1000) / 10,
    withinBudget: total <= r.budgetPaise,
    etaMinutes: eta,
    etaKnown: eta != null,
    withinEta: r.maxEta == null || eta == null || eta <= r.maxEta,
    rating: ratings.length ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10 : null,
    complete: orders.every((o) => o.bill.complete),
    coupons: orders.map((o) => o.coupon?.code).filter(Boolean),
    dataTypes: [...new Set(orders.map((o) => o.dataType).filter(Boolean))],
  };
}

function singleVsMulti(single, split, meaningful, r) {
  if (!split) return { recommendation: 'single', reason: single ? 'Every restaurant in this plan is cheapest (or only available) on one platform.' : 'No single platform lists everything.' };
  const saving = single ? single.totalPaise - split.totalPaise : null;
  const rec = !r.singlePlatformOnly && meaningful ? 'multi' : 'single';
  return {
    recommendation: rec,
    savingPaise: saving,
    reason:
      r.singlePlatformOnly
        ? 'You chose “Single platform only” for convenience.'
        : !single
          ? `No single platform lists every dish, so each restaurant is ordered on its cheapest platform (${split.platformsUsed.length} platforms).`
          : meaningful
          ? `Splitting across ${split.platformsUsed.length} platforms saves ${rupees(saving)} after each order’s own fees.`
          : saving > 0
            ? `Splitting saves only ${rupees(saving)}, below the ₹${SPLIT_MIN_SAVING_PAISE / 100} / ${SPLIT_MIN_SAVING_PCT}% threshold, so one platform is simpler.`
            : 'Splitting would not save money once each order pays its own fees.',
    single: { pros: ['One app and one payment', 'Deliveries are easier to coordinate'], cons: single ? [] : ['Not every dish is on one platform'] },
    multi: { pros: saving > 0 ? [`Saves ${rupees(saving)}`] : [], cons: ['Several apps, payments and deliveries', 'Each order pays its own delivery and platform fees', 'Coupons cannot be shared between orders'] },
  };
}

function scoreSatisfaction(items, targets, r, dishById) {
  const included = items.map((i) => dishById.get(i.dishId)).filter(Boolean);
  const res = targets.map((t) => {
    const hit = included.find((d) => t.dishIds.has(d.dishId) && (!t.diet || dietAllows(t.diet, d)));
    return { id: t.id, label: t.label, kind: t.kind, memberIndex: t.memberIndex, weight: t.weight, satisfied: Boolean(hit), by: hit?.canonicalName || null };
  });
  const totalW = res.reduce((s, t) => s + t.weight, 0);
  const gotW = res.reduce((s, t) => s + (t.satisfied ? t.weight : 0), 0);
  const members = r.members.map((m) => {
    const mine = res.filter((t) => t.memberIndex === m.index);
    return {
      index: m.index,
      name: m.name,
      diet: m.diet,
      satisfied: mine.length ? mine.every((t) => t.satisfied) : null,
      partly: mine.some((t) => t.satisfied) && !mine.every((t) => t.satisfied),
      notes: mine.map((t) => (t.satisfied ? `✓ ${t.label.replace(`${m.name} `, '')}: ${t.by}` : `✗ ${t.label.replace(`${m.name} `, '')}: not possible in this plan`)),
    };
  });
  return { score: totalW ? round3(gotW / totalW) : 1, satisfied: res.filter((t) => t.satisfied).length, total: res.length, targets: res, members };
}

function diagnose(candidates, r, restaurantCount) {
  const out = [];
  if (!restaurantCount) return [{ type: 'availability', message: 'No restaurants with prices were found near this location.', suggestion: 'Try another locality or a nearby PIN code.' }];
  if (!candidates.length)
    return [{ type: 'availability', message: 'No nearby restaurant has dishes matching these food preferences and diets.', suggestion: 'Add “Mixed Cuisine”, remove some foods to avoid, or relax a preference.' }];
  const priced = candidates.filter((c) => c.evaluation.chosen);
  if (!priced.length) return [{ type: 'availability', message: 'The matching dishes are not all listed on any platform near you.', suggestion: 'Try other food preferences.' }];
  const servingsOk = priced.filter((c) => c.servings.enough);
  const etaOk = servingsOk.filter((c) => c.evaluation.chosen.withinEta);
  if (r.maxEta != null && servingsOk.length && !etaOk.length) {
    const minEta = Math.min(...servingsOk.map((c) => c.evaluation.chosen.etaMinutes ?? Infinity));
    // suggest one of the delivery-time choices the planner actually offers (20 / 30 / 40 / 60 min)
    const nextEta = [20, 30, 40, 60].find((m) => m >= minEta);
    out.push({ type: 'delivery', message: `No combination arrives within ${r.maxEta} minutes. The fastest estimate is ~${minEta} min.`, suggestion: nextEta ? `Allow ${nextEta} minutes or choose “No preference”.` : 'Choose “No preference” for delivery time.' });
  }
  const pool = etaOk.length ? etaOk : servingsOk;
  if (pool.length && pool.every((c) => !c.evaluation.chosen.withinBudget)) {
    const min = Math.min(...pool.map((c) => c.evaluation.chosen.totalPaise));
    const suggested = Math.ceil(min / 5000) * 5000;
    out.push({
      type: 'budget',
      message: `The cheapest valid combination costs ${rupees(min)}, which is ${rupees(min - r.budgetPaise)} over the ${rupees(r.budgetPaise)} budget (${rupees(Math.ceil(min / r.size))} per person).`,
      suggestion: `Raise the budget to about ${rupees(suggested)}, or remove extras such as drinks, desserts and snacks.`,
      minimumPaise: min,
      suggestedBudgetPaise: suggested,
    });
  }
  if (!out.length) out.push({ type: 'constraints', message: 'No combination satisfies every hard constraint at once.', suggestion: 'Relax the delivery time, the budget or the food preferences.' });
  return out;
}

export function finalisePlan(c, { id, labels, request: r, dishById, restaurants, valid }) {
  const ch = c.evaluation.chosen;
  const priceFor = new Map();
  for (const o of ch?.orders || []) for (const line of o.lines || []) priceFor.set(`${o.restaurantId}|${line.dishId}`, { ...line, platformId: o.platformId });
  const items = c.items.map((i) => {
    const d = dishById.get(i.dishId);
    const p = priceFor.get(`${i.restaurantId}|${i.dishId}`);
    return {
      restaurantId: i.restaurantId,
      restaurantName: restaurants.get(i.restaurantId)?.name,
      dishId: i.dishId,
      name: d?.canonicalName,
      category: d?.category,
      foodType: d?.foodType,
      role: d ? dishRole(d) : 'main',
      portionSize: d?.portionSize,
      quantity: i.quantity,
      servingsEach: d && dishRole(d) === 'main' ? servingHalves(d) / 2 : null,
      servingsEstimated: true,
      unitPricePaise: p?.unitPricePaise ?? null,
      lineTotalPaise: p ? p.unitPricePaise * i.quantity : null,
      platformId: p?.platformId ?? null,
      reasons: i.reasons || [],
      forMembers: i.forMembers || [],
    };
  });
  const others = valid.filter((v) => v.key !== c.key).length;
  const explanation = ch ? explain(c, items, r, others) : c.violations.slice();
  return {
    id,
    labels,
    key: c.key,
    origin: c.origin,
    items,
    servings: c.servings,
    valid: c.valid,
    violations: c.violations,
    evaluation: c.evaluation,
    satisfaction: c.satisfaction,
    score: c.score,
    scoreParts: c.scoreParts,
    explanation,
    notes: c.extraNotes || [],
    extrasIncluded: c.extrasIncluded,
    assignment: suggestAssignment(items, r),
    savings: savingsFor(c.evaluation),
  };
}

function explain(c, items, r, others) {
  const ch = c.evaluation.chosen;
  const lines = [];
  const mains = items.filter((i) => i.role === 'main');
  lines.push(`Feeds ${r.size} people with about ${c.servings.total} main servings${c.servings.vegNeeded ? ` (${c.servings.veg} vegetarian for ${c.servings.vegNeeded} vegetarian member${c.servings.vegNeeded > 1 ? 's' : ''})` : ''} from ${mains.length} dish${mains.length > 1 ? 'es' : ''}. Serving sizes are estimates.`);
  if (c.satisfaction.total) lines.push(`Meets ${c.satisfaction.satisfied} of ${c.satisfaction.total} preferences (${Math.round(c.satisfaction.score * 100)}% weighted).`);
  const where = ch.type === 'split' ? `split across ${ch.platformsUsed.map(pname).join(' + ')}` : `on ${pname(ch.platformId)}`;
  lines.push(`Final payable ${rupees(ch.totalPaise)} ${where}, including fees, taxes and coupons: ${rupees(ch.remainingPaise)} under budget, ${rupees(ch.perPersonPaise)} per person.`);
  const codes = [...new Set(ch.coupons)];
  if (ch.discountPaise > 0) lines.push(`Coupon${codes.length > 1 ? 's' : ''} ${codes.join(', ')} save${codes.length > 1 ? '' : 's'} ${rupees(ch.discountPaise)} (simulated demo coupons).`);
  if (codes.length < ch.coupons.length) lines.push(`The same coupon is applied to ${ch.coupons.length} separate orders. Some coupons can be used only once per account, so the real total may be higher.`);
  lines.push(ch.orderCount === 1 ? 'One restaurant, so it arrives as a single delivery.' : `${ch.orderCount} separate orders: each pays its own delivery and platform fees.`);
  if (others) lines.push(`Chosen from ${others + 1} valid combinations (score ${c.score}).`);
  return lines;
}

/** Suggested item-to-member assignment for the item-based split (members can change it). */
function suggestAssignment(items, r) {
  const n = r.size;
  const vegMembers = r.members.length ? r.members.filter((m) => m.diet === 'veg').map((m) => m.index) : Array.from({ length: r.diets.veg }, (_, i) => i);
  const need = Array.from({ length: n }, () => 2);
  const lines = items.map((it) => ({ dishId: it.dishId, restaurantId: it.restaurantId, assignees: [] }));
  const take = (line, members, halves) => {
    for (const m of members) {
      if (halves <= 0) break;
      if (need[m] <= 0) continue;
      const t = Math.min(need[m], halves);
      need[m] -= t;
      halves -= t;
      if (!line.assignees.includes(m)) line.assignees.push(m);
    }
    return halves;
  };
  // 1. dishes picked for a specific member
  items.forEach((it, k) => {
    if (it.role !== 'main' || !it.forMembers.length) return;
    take(lines[k], it.forMembers, (it.servingsEach || 1) * 2);
  });
  // 2. remaining mains: veg dishes to veg members first, then everybody
  const order = items.map((it, k) => ({ it, k })).filter((x) => x.it.role === 'main').sort((a, b) => (a.it.foodType === 'veg' ? -1 : 1) - (b.it.foodType === 'veg' ? -1 : 1));
  for (const { it, k } of order) {
    const halves = (it.servingsEach || 1) * 2 * it.quantity - (it.forMembers.length ? Math.min((it.servingsEach || 1) * 2, it.forMembers.length * 2) : 0);
    const isVeg = it.foodType === 'veg' || it.foodType === 'vegan';
    const pool = isVeg ? [...vegMembers, ...Array.from({ length: n }, (_, i) => i).filter((i) => !vegMembers.includes(i))] : Array.from({ length: n }, (_, i) => i).filter((i) => !vegMembers.includes(i));
    take(lines[k], pool, halves);
  }
  // 3. anything unassigned (extras, bread, leftovers) is shared by everyone
  lines.forEach((l) => {
    if (!l.assignees.length) l.assignees = Array.from({ length: n }, (_, i) => i);
  });
  return lines;
}

function savingsFor(ev) {
  const ch = ev.chosen;
  if (!ch) return null;
  const alts = ev.platforms.filter((p) => p.feasible && p.platformId !== ch.platformId).map((p) => p.totalPaise).sort((a, b) => a - b);
  if (!alts.length) return { estimated: true, comparablePaise: null, savingsPaise: 0, note: 'No other platform lists the same dishes, so there is nothing to compare against.' };
  const next = alts[0];
  const max = alts[alts.length - 1];
  return {
    estimated: true,
    comparablePaise: next,
    savingsPaise: Math.max(0, next - ch.totalPaise),
    maxComparablePaise: max,
    maxSavingsPaise: Math.max(0, max - ch.totalPaise),
    note: 'Estimated savings versus the same dishes on the next-cheapest platform. Not added to your savings history unless you confirm an order.',
  };
}

function publicRequest(r) {
  const { _normalised, ...rest } = r;
  return { ...rest, members: r.members.map(({ matchDishIds, allergies, ...m }) => ({ ...m, hasAllergies: Boolean(allergies) })) };
}

const PLATFORM_NAMES = { swiggy: 'Swiggy', zomato: 'Zomato', eatclub: 'EatClub', eatsure: 'EatSure', toing: 'Toing', direct: 'Direct from restaurant' };
const pname = (id) => PLATFORM_NAMES[id] || id;
const round3 = (x) => Math.round(x * 1000) / 1000;
export const rupees = (p) => `₹${(p / 100).toLocaleString('en-IN', { minimumFractionDigits: p % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
