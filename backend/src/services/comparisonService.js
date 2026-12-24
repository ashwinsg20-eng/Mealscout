// Core comparison engine: search, dish comparison, restaurant menu comparison, deals and smart cart.
// All arithmetic is deterministic (integer paise). AI is used only for matching/explanations.
import { env } from '../config/env.js';
import { fanOut, adapterById } from '../integrations/index.js';
import { chargesFromRule } from '../integrations/base.js';
import { optimizeCoupons } from '../algorithms/coupons.js';
import { rankOptions } from '../algorithms/ranking.js';
import { dishMatchesMood, moodInfo } from '../algorithms/moods.js';
import { optimizeCart } from '../algorithms/cart.js';
import { classifyPair, querySimilarity, attributes, normalise, tokens, ratio } from '../algorithms/textMatch.js';
import { haversineKm } from '../algorithms/geo.js';
import { getCatalog, getDish } from './catalogService.js';
import { nearbyRestaurants, coverageInfo } from './locationService.js';
import { searchDishes, matchCandidates } from './aiClient.js';
import { explainComparison } from './explanationService.js';
import { Restaurant, MenuListing } from '../models/catalog.js';
import { notFound, badRequest } from '../utils/http.js';

export const DISCLAIMER_DEMO =
  'DEVELOPMENT DATA: restaurants, prices, fees, coupons and ratings are SIMULATED and are not live platform data. Delivery time and serviceability are estimates.';
export const DISCLAIMER_REAL =
  'Prices come from curated/licensed/user-provided observations with the timestamps shown; they may differ from the live app at checkout. MealScout is not affiliated with any platform.';

export const disclaimer = () => (env.DATA_MODE === 'demo' ? DISCLAIMER_DEMO : DISCLAIMER_REAL);

export function userContext(user, overrides = {}) {
  const p = user?.preferences || {};
  const firstOrderPlatforms = overrides.firstOrder ? ['swiggy', 'zomato', 'eatclub', 'eatsure', 'toing'] : p.firstOrderPlatforms || [];
  return {
    firstOrderPlatforms,
    memberships: p.memberships || [],
    paymentMethod: overrides.paymentMethod ?? p.paymentMethod ?? null,
  };
}

/** Turn an adapter listing into a fully priced option (best coupon applied). */
export function priceListing(listing, { quantity = 1, userCtx = {}, now = new Date() } = {}) {
  const adapter = adapterById.get(listing.platformId);
  const input = adapter.billInput(listing, quantity);
  const r = optimizeCoupons(input, listing.coupons, { platformId: listing.platformId, restaurantId: listing.menuListing.restaurantId, now, user: userCtx });
  const m = listing.menuListing;
  const notServiceable = listing.serviceability.status === 'not_serviceable';
  return {
    id: String(m._id),
    listingId: String(m._id),
    platformId: listing.platformId,
    restaurantId: m.restaurantId,
    restaurantName: listing.restaurant.name,
    outletName: listing.restaurant.outletName,
    locality: listing.restaurant.locality,
    dishId: m.dishId,
    dishName: m.externalName,
    portionSize: m.portionSize,
    quantity,
    unitPricePaise: m.pricePaise,
    distanceKm: listing.distanceKm,
    serviceability: listing.serviceability,
    etaMinutes: listing.etaMinutes,
    etaBasis: listing.etaBasis,
    rating: listing.platformListing.rating,
    totalReviews: listing.platformListing.totalReviews,
    bill: r.finalBill,
    baselineBill: r.baseline,
    bestCoupon: r.best,
    bestCashback: r.bestCashback, // credited later; finalPaise does not include it
    coupons: r.evaluated,
    finalPaise: r.finalBill.finalPaise,
    complete: r.finalBill.complete,
    available: m.available && !notServiceable,
    unavailableReason: !m.available ? 'item unavailable' : notServiceable ? 'outside delivery radius' : null,
    dataType: listing.dataType,
    collectedAt: listing.collectedAt,
    freshness: listing.freshness,
    orderUrl: listing.orderUrl,
    source: m.source,
  };
}

// --------------------------------------------------------------------------------------------
// SEARCH
// --------------------------------------------------------------------------------------------
/** When nothing in range sells what was asked for, the radius widens in these steps (km) to the nearest outlets that
 *  do. It stays within one metro area and the response always says so (widened, requestedRadiusKm). */
export const WIDEN_STEPS_KM = Object.freeze([12, 20, 30]);
const nextRadius = (km) => WIDEN_STEPS_KM.find((r) => r > km);

export async function searchFoods(args) {
  const result = await searchFoodsWithin(args);
  const { q, radiusKm = 7, widen = true } = args;
  if (!widen || !q?.trim() || result.directMatches > 0) return result;
  // Nothing in range matches the query itself (at most alternatives, or matches that can't deliver here): look
  // further out for the nearest real matches. Keep a wider result only if it found some; otherwise the nearby
  // alternatives are the better answer.
  for (let km = nextRadius(radiusKm); km; km = nextRadius(km)) {
    const wider = await searchFoodsWithin({ ...args, radiusKm: km });
    if (wider.directMatches > 0) return { ...wider, widened: true, requestedRadiusKm: radiusKm };
  }
  return result;
}

async function searchFoodsWithin({ q, origin, radiusKm = 7, filters = {}, sort = 'value', page = 1, limit = 20, user, quantity = 1 }) {
  const catalog = await getCatalog();
  const nearby = await nearbyRestaurants(origin, radiusKm);
  const coverage = await coverageInfo(origin, radiusKm, nearby.size);
  let primaryIds = [];
  let altIds = [];
  let restaurantsMatched = [];
  let method = 'browse';
  // only dishes actually sold by outlets in range are searched, so 2,000+ catalogue variants cannot crowd them out
  const nearbyDishIds = nearby.size ? await MenuListing.distinct('dishId', { restaurantId: { $in: [...nearby.keys()] }, disabled: { $ne: true } }) : [];
  if (q && q.trim()) {
    const scored = nearbyDishIds.length ? await searchDishes(q, catalog, { topK: 150, ids: nearbyDishIds }) : [];
    method = scored[0]?.method || 'fuzzy-js-fallback';
    // Same guard as comparisons: when the query names a diet or protein ("chicken biryani", "veg pulao"),
    // a dish with a different diet/protein is at most an alternative, never a direct match.
    const conflict = queryConflict(q, new Map(catalog.map((d) => [d.dishId, d])));
    primaryIds = scored.filter((s) => s.score >= 0.78 && !conflict(s.id)).map((s) => s.id);
    altIds = scored.filter((s) => s.score >= 0.6 && (s.score < 0.78 || conflict(s.id))).slice(0, 10).map((s) => s.id);
    // Restaurant name search
    restaurantsMatched = [...nearby.values()]
      .filter((r) => querySimilarity(q, r.restaurant.name) >= 0.85)
      .map((r) => ({ restaurantId: r.restaurant.restaurantId, name: r.restaurant.name, outletName: r.restaurant.outletName, locality: r.restaurant.locality, distanceKm: r.distanceKm, cuisines: r.restaurant.cuisines }))
      .sort((a, b) => a.distanceKm - b.distanceKm);
    if (!primaryIds.length && restaurantsMatched.length) {
      // query is a restaurant name: show that restaurant's dishes as primary results
      const rid = new Set(restaurantsMatched.map((r) => r.restaurantId));
      for (const [k] of nearby) if (!rid.has(k)) nearby.delete(k);
      primaryIds = catalog.map((d) => d.dishId);
    }
  } else {
    primaryIds = nearbyDishIds;
  }
  const dishFilter = (d) => dishMatchesFilters(d, filters);
  const byId = new Map(catalog.map((d) => [d.dishId, d]));
  primaryIds = primaryIds.filter((id) => byId.has(id) && dishFilter(byId.get(id)));
  altIds = altIds.filter((id) => byId.has(id) && dishFilter(byId.get(id)));
  const allIds = [...new Set([...primaryIds, ...altIds])];
  if (!allIds.length || !nearby.size) {
    return { results: [], total: 0, directMatches: 0, page, limit, restaurants: restaurantsMatched, adapterStatus: [], method, location: origin, radiusKm, coverage, disclaimer: disclaimer(), dataMode: env.DATA_MODE };
  }
  const { listings, status } = await fanOut({ dishIds: allIds, restaurants: nearby }, { platforms: filters.platforms });
  const userCtx = userContext(user, filters);
  const cards = new Map();
  for (const l of listings) {
    const o = priceListing(l, { quantity, userCtx });
    const key = `${o.dishId}|${o.restaurantId}`;
    if (!cards.has(key)) {
      const d = byId.get(o.dishId);
      cards.set(key, {
        key,
        dishId: o.dishId,
        dishName: d.canonicalName,
        category: d.category,
        cuisine: d.cuisine,
        foodType: d.foodType,
        portionSize: d.portionSize,
        isCombo: d.isCombo,
        isVegan: d.isVegan ?? null,
        isJain: d.isJain ?? null,
        spiceLevel: d.spiceLevel ?? null,
        image: d.image || null,
        restaurantId: o.restaurantId,
        restaurantName: o.restaurantName,
        outletName: o.outletName,
        locality: o.locality,
        distanceKm: o.distanceKm,
        matchType: primaryIds.includes(o.dishId) ? 'match' : 'alternative',
        platforms: [],
      });
    }
    cards.get(key).platforms.push({
      platformId: o.platformId,
      listingId: o.listingId,
      unitPricePaise: o.unitPricePaise,
      finalPaise: o.finalPaise,
      complete: o.complete,
      rating: o.rating,
      etaMinutes: o.etaMinutes,
      bestCoupon: o.bestCoupon?.code || null,
      available: o.available,
      dataType: o.dataType,
    });
  }
  let results = [...cards.values()].map(summariseCard).filter((c) => c.availablePlatforms > 0 || filters.includeUnavailable);
  // filters on aggregated metrics
  results = results.filter(
    (c) =>
      (!filters.maxPricePaise || c.bestFinalPaise <= filters.maxPricePaise) &&
      (!filters.minRating || (c.rating ?? 0) >= filters.minRating) &&
      (!filters.maxEta || (c.etaMinutes ?? 999) <= filters.maxEta) &&
      (!filters.maxDistanceKm || c.distanceKm <= filters.maxDistanceKm) &&
      (!filters.offersOnly || c.hasOffer),
  );
  // value score (same formula as comparison ranking)
  const ranked = rankOptions(
    results.map((c) => ({ id: c.key, finalPaise: c.bestFinalPaise, rating: c.rating, etaMinutes: c.etaMinutes, complete: c.complete, matchType: 'exact' })),
    { weights: user?.preferences?.personalization !== false ? user?.preferences?.rankingWeights : undefined },
  );
  const scoreBy = new Map(ranked.ranked.map((r) => [r.id, r.score]));
  results.forEach((c) => (c.valueScore = scoreBy.get(c.key) ?? 0));
  const sorters = {
    final: (a, b) => a.bestFinalPaise - b.bestFinalPaise,
    rating: (a, b) => (b.rating ?? 0) - (a.rating ?? 0),
    eta: (a, b) => (a.etaMinutes ?? 999) - (b.etaMinutes ?? 999),
    distance: (a, b) => a.distanceKm - b.distanceKm,
    value: (a, b) => b.valueScore - a.valueScore,
    savings: (a, b) => b.savingsPaise - a.savingsPaise,
  };
  results.sort((a, b) => (a.matchType === b.matchType ? 0 : a.matchType === 'match' ? -1 : 1) || (sorters[sort] || sorters.value)(a, b) || a.bestFinalPaise - b.bestFinalPaise);
  const total = results.length;
  const facets = {
    platforms: countBy(results.flatMap((r) => r.platforms.map((p) => p.platformId))),
    categories: countBy(results.map((r) => r.category)),
  };
  return {
    results: results.slice((page - 1) * limit, page * limit),
    total,
    directMatches: results.filter((r) => r.matchType === 'match').length,
    page,
    limit,
    facets,
    restaurants: restaurantsMatched.slice(0, 10),
    adapterStatus: status,
    method,
    location: origin,
    radiusKm,
    coverage,
    dataMode: env.DATA_MODE,
    disclaimer: disclaimer(),
  };
}

/**
 * Dish-level filters. Diet/allergen/spice filters only act on data that exists: a dish whose Jain status is unknown
 * (null) is NOT shown for a Jain filter, and allergen exclusion uses the ingredient-derived allergen list.
 */
/** (dishId) => true when the dish contradicts a diet or protein named in the query. */
export function queryConflict(q, byId) {
  const qa = attributes({ name: q });
  if (!qa.diet && !qa.protein) return () => false;
  return (id) => {
    const d = byId.get(id);
    if (!d) return false;
    const da = attributes({ name: d.canonicalName, foodType: d.foodType });
    if (qa.diet && da.diet && qa.diet !== da.diet) return true;
    return Boolean(qa.protein && qa.protein !== 'veg' && da.protein && da.protein !== qa.protein);
  };
}

export function dishMatchesFilters(d, filters = {}) {
  const diet = filters.diet;
  if (diet && diet !== 'any') {
    if (diet === 'veg' && !(d.foodType === 'veg' || d.foodType === 'vegan')) return false;
    if (diet === 'vegan' && !(d.isVegan === true || d.foodType === 'vegan')) return false;
    if (diet === 'jain' && d.isJain !== true) return false;
    if ((diet === 'non-veg' || diet === 'egg') && d.foodType !== diet) return false;
  }
  if (filters.category && d.category !== filters.category && d.section !== filters.category && !(d.categories || []).includes(filters.category)) return false;
  if (filters.cuisine) {
    const c = filters.cuisine.toLowerCase();
    if (d.cuisine?.toLowerCase() !== c && d.cuisineId !== c) return false;
  }
  if (filters.maxSpice !== undefined && filters.maxSpice !== null && (d.spiceLevel ?? 0) > filters.maxSpice) return false;
  if (filters.excludeAllergens?.length && (d.allergens || []).some((a) => filters.excludeAllergens.includes(a))) return false;
  if (filters.maxCalories && !(d.nutrition?.calories && d.nutrition.calories <= filters.maxCalories)) return false;
  return true;
}

function summariseCard(c) {
  const avail = c.platforms.filter((p) => p.available);
  const pool = avail.length ? avail : c.platforms;
  const finals = pool.map((p) => p.finalPaise);
  const completeFinals = pool.filter((p) => p.complete).map((p) => p.finalPaise);
  c.platforms.sort((a, b) => a.finalPaise - b.finalPaise);
  return {
    ...c,
    availablePlatforms: avail.length,
    startingPricePaise: Math.min(...pool.map((p) => p.unitPricePaise)),
    bestFinalPaise: Math.min(...finals),
    complete: completeFinals.length > 0 && Math.min(...completeFinals) === Math.min(...finals),
    savingsPaise: Math.max(...finals) - Math.min(...finals),
    rating: maxOrNull(pool.map((p) => p.rating)),
    etaMinutes: minOrNull(pool.map((p) => p.etaMinutes)),
    hasOffer: pool.some((p) => p.bestCoupon),
    cheapestPlatform: pool.slice().sort((a, b) => a.finalPaise - b.finalPaise)[0]?.platformId,
  };
}

// --------------------------------------------------------------------------------------------
// DISH COMPARISON
// --------------------------------------------------------------------------------------------
export async function compareDish({ dishId, restaurantId, origin, radiusKm: requestedRadiusKm = 7, quantity = 1, mode = 'best', weights, user, platforms, paymentMethod, firstOrder, includeAlternatives = true, widen = true }) {
  const ref = await getDish(dishId);
  if (!ref) throw notFound('Dish not found');
  // Nearest first: start at the requested radius and widen only while no outlet in range lists the dish.
  let radiusKm = requestedRadiusKm;
  let nearby, listings, status, first;
  for (;;) {
    nearby = await nearbyRestaurants(origin, radiusKm);
    if (restaurantId && !nearby.has(restaurantId)) {
      const r = await Restaurant.findOne({ restaurantId }).lean();
      if (!r) throw notFound('Restaurant not found');
      const [lng, lat] = r.location.coordinates;
      nearby.set(restaurantId, { restaurant: r, distanceKm: Math.round(haversineKm(origin.lat, origin.lng, lat, lng) * 10) / 10 });
    }
    ({ listings, status } = await fanOut({ dishIds: [dishId], restaurants: nearby }, { platforms }));
    first ??= { radiusKm, nearby, listings, status };
    // stop once an outlet in range has the dish in stock and can deliver here
    if (listings.some((l) => l.menuListing.available && l.serviceability?.status !== 'not_serviceable')) break;
    const next = widen ? nextRadius(radiusKm) : undefined;
    if (!next) {
      // nothing deliverable even at the widest step: answer for the radius that was asked for
      ({ radiusKm, nearby, listings, status } = first);
      break;
    }
    radiusKm = next;
  }
  const userCtx = userContext(user, { paymentMethod, firstOrder });
  const refForMatch = { name: ref.canonicalName, foodType: ref.foodType, portionSize: ref.portionSize, isCombo: ref.isCombo, category: ref.category, dishId: ref.dishId, restaurantId };
  const matches = await matchCandidates(
    refForMatch,
    listings.map((l) => ({ id: String(l.menuListing._id), name: l.menuListing.externalName, portionSize: l.menuListing.portionSize, category: ref.category, foodType: ref.foodType, isCombo: ref.isCombo, dishId: l.menuListing.dishId, restaurantId: l.menuListing.restaurantId })),
  );
  const matchBy = new Map(matches.map((m) => [String(m.id), m]));
  const options = listings.map((l) => {
    const o = priceListing(l, { quantity, userCtx });
    const m = matchBy.get(o.id) || { matchType: 'uncertain', score: 0, explanation: 'not verified' };
    let matchType = m.matchType;
    if (matchType === 'exact' || matchType === 'equivalent') matchType = restaurantId && o.restaurantId === restaurantId ? 'exact' : 'equivalent';
    return { ...o, matchType, match: { score: m.score, confidence: m.confidence, explanation: m.explanation, differences: m.differences || [], method: m.method } };
  });
  const effectiveWeights = weights || (user?.preferences?.personalization !== false ? user?.preferences?.rankingWeights : undefined);
  const ranking = rankOptions(options, { mode, weights: effectiveWeights });
  const ranked = ranking.ranked;

  // Group same outlet across platforms (identical dish, same kitchen)
  const outletMap = new Map();
  for (const o of ranked) {
    if (!outletMap.has(o.restaurantId)) outletMap.set(o.restaurantId, { restaurantId: o.restaurantId, restaurantName: o.restaurantName, outletName: o.outletName, locality: o.locality, distanceKm: o.distanceKm, options: [] });
    outletMap.get(o.restaurantId).options.push(o);
  }
  const outlets = [...outletMap.values()].map((g) => {
    const s = g.options.slice().sort((a, b) => a.finalPaise - b.finalPaise);
    return { ...g, options: s, cheapestPlatform: s[0]?.platformId, maxDifferencePaise: s.length > 1 ? s[s.length - 1].finalPaise - s[0].finalPaise : 0 };
  });
  if (restaurantId) outlets.sort((a, b) => (a.restaurantId === restaurantId ? -1 : b.restaurantId === restaurantId ? 1 : a.distanceKm - b.distanceKm));
  else outlets.sort((a, b) => a.distanceKm - b.distanceKm);

  const pick = (badge) => ranked.find((o) => o.badges.includes(badge)) || null;
  const summary = {
    optionCount: ranked.length,
    platformsCovered: [...new Set(ranked.map((o) => o.platformId))],
    cheapest: brief(pick('cheapest')),
    fastest: brief(pick('fastest')),
    highestRated: brief(pick('highest_rated')),
    bestOverall: brief(pick('best_overall')),
    maxSavingsPaise: ranked.length ? Math.max(...ranked.map((o) => o.finalPaise)) - Math.min(...ranked.map((o) => o.finalPaise)) : 0,
    incompleteCount: ranked.filter((o) => !o.complete).length,
  };
  const alternatives = includeAlternatives ? await findAlternatives(ref, nearby, { quantity, userCtx, exclude: dishId }) : [];
  const explanation = await explainComparison(ref, summary, ranked, { quantity, mode });
  return {
    reference: { dishId: ref.dishId, name: ref.canonicalName, category: ref.category, cuisine: ref.cuisine, foodType: ref.foodType, portionSize: ref.portionSize, isCombo: ref.isCombo, description: ref.description },
    restaurantId: restaurantId || null,
    location: origin,
    radiusKm,
    requestedRadiusKm,
    widened: radiusKm > requestedRadiusKm,
    quantity,
    mode,
    weights: ranking.weights,
    summary,
    explanation,
    ranked,
    excluded: ranking.excluded,
    outlets,
    alternatives,
    adapterStatus: status,
    dataMode: env.DATA_MODE,
    disclaimer: disclaimer(),
    generatedAt: new Date().toISOString(),
  };
}

const brief = (o) =>
  o && { listingId: o.listingId, platformId: o.platformId, restaurantName: o.restaurantName, outletName: o.outletName, finalPaise: o.finalPaise, rating: o.rating, etaMinutes: o.etaMinutes, complete: o.complete, coupon: o.bestCoupon?.code || null, savingsPaise: o.bestCoupon?.savingsPaise || 0 };

/** Smart alternatives: cheaper / better-rated / faster similar dishes, diet-compatible, with differences. */
export async function findAlternatives(ref, nearby, { quantity = 1, userCtx = {}, exclude, limit = 6 } = {}) {
  const catalog = await getCatalog();
  const candidates = catalog
    .filter((d) => d.dishId !== exclude && d.foodType === ref.foodType && (d.category === ref.category || d.cuisine === ref.cuisine))
    .map((d) => ({ d, m: classifyPair({ name: ref.canonicalName, foodType: ref.foodType, portionSize: ref.portionSize, isCombo: ref.isCombo, category: ref.category }, { name: d.canonicalName, foodType: d.foodType, portionSize: d.portionSize, isCombo: d.isCombo, category: d.category }) }))
    .filter((x) => x.m.matchType !== 'non_match')
    .sort((a, b) => b.m.score - a.m.score)
    .slice(0, 8);
  if (!candidates.length) return [];
  const { listings } = await fanOut({ dishIds: candidates.map((c) => c.d.dishId), restaurants: nearby });
  const best = new Map();
  for (const l of listings) {
    const o = priceListing(l, { quantity, userCtx });
    if (!o.available) continue;
    const cur = best.get(o.dishId);
    if (!cur || o.finalPaise < cur.finalPaise) best.set(o.dishId, o);
  }
  return candidates
    .filter((c) => best.has(c.d.dishId))
    .map((c) => {
      const o = best.get(c.d.dishId);
      return {
        dishId: c.d.dishId,
        name: c.d.canonicalName,
        foodType: c.d.foodType,
        portionSize: c.d.portionSize,
        isCombo: c.d.isCombo,
        similarity: c.m.score,
        differences: c.m.differences,
        why: c.m.differences.length ? `Differs in ${c.m.differences.join(', ')}` : `Similar ${c.d.category} (${c.d.cuisine})`,
        cheapest: { platformId: o.platformId, restaurantName: o.restaurantName, outletName: o.outletName, finalPaise: o.finalPaise, rating: o.rating, etaMinutes: o.etaMinutes, listingId: o.listingId, restaurantId: o.restaurantId },
      };
    })
    .sort((a, b) => a.cheapest.finalPaise - b.cheapest.finalPaise)
    .slice(0, limit);
}

// --------------------------------------------------------------------------------------------
// RESTAURANT MENU COMPARISON
// --------------------------------------------------------------------------------------------
export async function restaurantMenu(restaurantId, origin, user) {
  const r = await Restaurant.findOne({ restaurantId }).lean();
  if (!r) throw notFound('Restaurant not found');
  const [lng, lat] = r.location.coordinates;
  const distanceKm = origin ? Math.round(haversineKm(origin.lat, origin.lng, lat, lng) * 10) / 10 : 2;
  const map = new Map([[restaurantId, { restaurant: r, distanceKm }]]);
  const { listings, status } = await fanOut({ dishIds: null, restaurants: map });
  const userCtx = userContext(user);
  const catalog = await getCatalog();
  const byId = new Map(catalog.map((d) => [d.dishId, d]));
  const dishes = new Map();
  for (const l of listings) {
    const o = priceListing(l, { userCtx });
    if (!dishes.has(o.dishId)) {
      const d = byId.get(o.dishId) || {};
      dishes.set(o.dishId, { dishId: o.dishId, name: d.canonicalName || o.dishName, category: d.category, foodType: d.foodType, portionSize: d.portionSize, options: [] });
    }
    dishes.get(o.dishId).options.push({ platformId: o.platformId, listingId: o.listingId, unitPricePaise: o.unitPricePaise, finalPaise: o.finalPaise, complete: o.complete, available: o.available, bestCoupon: o.bestCoupon?.code || null, rating: o.rating, etaMinutes: o.etaMinutes });
  }
  const menu = [...dishes.values()].map((d) => ({ ...d, options: d.options.sort((a, b) => a.finalPaise - b.finalPaise) }));
  menu.sort((a, b) => (a.category || '').localeCompare(b.category || '') || a.name.localeCompare(b.name));
  return { restaurant: { ...r, distanceKm }, menu, adapterStatus: status, dataMode: env.DATA_MODE, disclaimer: disclaimer() };
}

// --------------------------------------------------------------------------------------------
// NEARBY DEALS
// --------------------------------------------------------------------------------------------
// Explore sorts. "value" = rating per ₹100 of the final bill (unrated deals last); "savings" =
// gap between the cheapest and dearest platform for the SAME dish at the SAME restaurant
// (only when at least two platforms price it, otherwise the deal has no savings figure).
export const DEAL_SORTS = ['price', 'fastest', 'rating', 'value', 'savings'];
export async function nearbyDeals({ origin, radiusKm = 6, q, budgetPaise, category, diet, mood, platforms, freeDelivery, fast, highRated, mealForTwo, limit = 24, sort, user }) {
  const nearby = await nearbyRestaurants(origin, radiusKm);
  const catalog = await getCatalog();
  const byId = new Map(catalog.map((d) => [d.dishId, d]));
  // budgetPaise is compared against the FINAL payable amount below (item + delivery + packaging +
  // platform fee + taxes + small-order fee − best eligible coupon), never the base item price.
  let relevance = null; // dishId -> match tier (0 exact, 1 every query word, 2 partial) when q is given
  let dishIds = catalog
    .filter((d) => dishMatchesFilters(d, { category, diet }) && dishMatchesMood(d, mood))
    .map((d) => d.dishId);
  // Free-text search (typo-tolerant, aliases and native scripts) narrows the dishes before any listing is priced.
  if (q && dishIds.length) {
    const hits = (await searchDishes(q, catalog, { topK: 80, ids: dishIds })).filter((h) => h.score >= 0.62);
    dishIds = hits.map((h) => h.id);
    relevance = new Map(hits.map((h) => [h.id, matchTier(q, byId.get(h.id), h.score)]));
  }
  const { listings, status } = await fanOut({ dishIds, restaurants: nearby }, { platforms });
  const qty = mealForTwo ? 2 : 1;
  const userCtx = userContext(user);
  const best = new Map();
  const spread = new Map(); // dish|restaurant -> platformId -> lowest final price
  for (const l of listings) {
    const o = priceListing(l, { quantity: qty, userCtx });
    if (!o.available) continue;
    const pk = `${o.dishId}|${o.restaurantId}`;
    if (o.complete !== false) {
      const sp = spread.get(pk) || new Map();
      sp.set(o.platformId, Math.min(sp.get(o.platformId) ?? Infinity, o.finalPaise));
      spread.set(pk, sp);
    }
    if (budgetPaise && o.finalPaise > budgetPaise) continue;
    if (freeDelivery && o.bill.deliveryPaise !== 0) continue;
    if (fast && o.etaMinutes > 30) continue;
    if (highRated && (o.rating ?? 0) < 4.2) continue;
    const key = `${o.dishId}|${o.restaurantId}`;
    const cur = best.get(key);
    if (!cur || o.finalPaise < cur.finalPaise) best.set(key, o);
  }
  const deals = [...best.values()]
    .map((o) => {
      const d = byId.get(o.dishId);
      const tags = [];
      if (o.bill.deliveryPaise === 0) tags.push('free delivery');
      if (o.etaMinutes <= 30) tags.push('fast');
      if ((o.rating ?? 0) >= 4.2) tags.push('highly rated');
      if (o.bestCoupon) tags.push(`coupon ${o.bestCoupon.code}`);
      const prices = [...(spread.get(`${o.dishId}|${o.restaurantId}`)?.values() || [])];
      const platformsPriced = prices.length;
      const maxFinalPaise = platformsPriced >= 2 ? Math.max(...prices) : null;
      const savingsVsDearestPaise = maxFinalPaise != null ? Math.max(0, maxFinalPaise - o.finalPaise) : null;
      const valueScore = o.rating != null && o.finalPaise > 0 ? Math.round((o.rating / (o.finalPaise / 10000)) * 1000) / 1000 : null;
      return { ...brief(o), dishId: o.dishId, dishName: d?.canonicalName, category: d?.category, foodType: d?.foodType, restaurantId: o.restaurantId, locality: o.locality, distanceKm: o.distanceKm, quantity: qty, tags, dataType: o.dataType, collectedAt: o.collectedAt, orderUrl: o.orderUrl || null, conditional: Boolean(o.bestCoupon?.conditional), platformsPriced, maxFinalPaise, savingsVsDearestPaise, valueScore };
    })
    .sort(withRelevance(relevance, dealSorter(sort, highRated)))
    .slice(0, limit);
  const coverage = await coverageInfo(origin, radiusKm, nearby.size);
  return { deals, adapterStatus: status, location: origin, coverage, dataMode: env.DATA_MODE, disclaimer: disclaimer(), ...(mood ? { mood: moodInfo(mood) } : {}) };
}

// A searched dish ranks by how well it matches before the chosen sort applies, so a cheaper
// partial match ("Masala Chai" for "masala dosa") never buries the dish that was asked for.
//   0: the dish's name or an alias is the query;   1: every query word is in the name or an
//   alias (typos tolerated);   2: any other match the search accepted.
// Queries in a native script carry no Latin words: the search score alone decides 0 or 1 there.
export function matchTier(q, dish, score = 0) {
  const nq = normalise(q);
  const qt = tokens(q);
  if (!dish) return 2;
  const names = [dish.canonicalName, ...(dish.aliases || []).map((a) => a.text)].filter(Boolean);
  if (!qt.length) return score >= 0.99 ? 0 : 1;
  if (names.some((n) => normalise(n) === nq)) return 0;
  const word = (t, nt) => nt.some((x) => x === t || (t.length >= 4 && ratio(t, x) >= 0.8));
  return names.some((n) => {
    const nt = tokens(n);
    return qt.every((t) => word(t, nt));
  })
    ? 1
    : 2;
}

function withRelevance(relevance, sorter) {
  if (!relevance) return sorter;
  return (a, b) => (relevance.get(a.dishId) ?? 2) - (relevance.get(b.dishId) ?? 2) || sorter(a, b);
}

function dealSorter(sort, highRated) {
  const price = (a, b) => a.finalPaise - b.finalPaise || (b.rating ?? 0) - (a.rating ?? 0);
  const nullLast = (x, y) => (x == null) - (y == null);
  switch (sort) {
    case 'fastest':
      return (a, b) => a.etaMinutes - b.etaMinutes || price(a, b);
    case 'rating':
      return (a, b) => nullLast(a.rating, b.rating) || (b.rating ?? 0) - (a.rating ?? 0) || price(a, b);
    case 'value':
      return (a, b) => nullLast(a.valueScore, b.valueScore) || (b.valueScore ?? 0) - (a.valueScore ?? 0) || price(a, b);
    case 'savings':
      return (a, b) => nullLast(a.savingsVsDearestPaise, b.savingsVsDearestPaise) || (b.savingsVsDearestPaise ?? 0) - (a.savingsVsDearestPaise ?? 0) || price(a, b);
    default:
      return (a, b) => (highRated ? (b.rating ?? 0) - (a.rating ?? 0) : 0) || price(a, b);
  }
}

// --------------------------------------------------------------------------------------------
// SMART CART
// --------------------------------------------------------------------------------------------
export async function compareCart({ items, origin, user, paymentMethod, firstOrder }) {
  if (!items?.length) throw badRequest('Cart is empty');
  const rids = [...new Set(items.map((i) => i.restaurantId))];
  const rs = await Restaurant.find({ restaurantId: { $in: rids } }).lean();
  if (rs.length !== rids.length) throw badRequest('One or more restaurants not found');
  const map = new Map(
    rs.map((r) => {
      const [lng, lat] = r.location.coordinates;
      return [r.restaurantId, { restaurant: r, distanceKm: Math.round(haversineKm(origin.lat, origin.lng, lat, lng) * 10) / 10 }];
    }),
  );
  const { listings, status } = await fanOut({ dishIds: [...new Set(items.map((i) => i.dishId))], restaurants: map });
  const userCtx = userContext(user, { paymentMethod, firstOrder });
  const idx = new Map(listings.map((l) => [`${l.menuListing.restaurantId}|${l.menuListing.dishId}|${l.platformId}`, l]));
  const platformIds = [...new Set(listings.map((l) => l.platformId))];
  const catalog = await getCatalog();
  const dishName = new Map(catalog.map((d) => [d.dishId, d.canonicalName]));
  const groups = rids.map((rid) => {
    const its = items.filter((i) => i.restaurantId === rid);
    const platforms = {};
    for (const pid of platformIds) {
      const ls = its.map((i) => idx.get(`${rid}|${i.dishId}|${pid}`));
      const missing = its.filter((_, k) => !ls[k] || !ls[k].menuListing.available || ls[k].serviceability.status === 'not_serviceable').map((i) => dishName.get(i.dishId) || i.dishId);
      if (missing.length) {
        platforms[pid] = { available: false, missingItems: missing };
        continue;
      }
      const subtotal = ls.reduce((s, l, k) => s + l.menuListing.pricePaise * its[k].quantity, 0);
      platforms[pid] = {
        available: true,
        items: ls.map((l, k) => ({ unitPricePaise: l.menuListing.pricePaise, quantity: its[k].quantity, packagingPaise: l.menuListing.packagingPaise })),
        charges: chargesFromRule(ls[0].rule || {}, ls[0].distanceKm, subtotal),
        coupons: ls[0].coupons,
      };
    }
    return { restaurantId: rid, restaurantName: map.get(rid).restaurant.outletName, platforms };
  });
  const result = optimizeCart(groups, { user: userCtx });
  return { ...result, items: items.map((i) => ({ ...i, dishName: dishName.get(i.dishId) })), adapterStatus: status, dataMode: env.DATA_MODE, disclaimer: disclaimer() };
}

function countBy(arr) {
  const m = {};
  for (const x of arr) m[x] = (m[x] || 0) + 1;
  return m;
}
const maxOrNull = (a) => {
  const v = a.filter((x) => x != null);
  return v.length ? Math.max(...v) : null;
};
const minOrNull = (a) => {
  const v = a.filter((x) => x != null);
  return v.length ? Math.min(...v) : null;
};
