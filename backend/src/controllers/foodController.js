import { env } from '../config/env.js';
import { resolveLocation, geocode, reverseGeocode, nearbyRestaurants, coverageInfo, listStates, listCities } from '../services/locationService.js';
import { searchFoods, compareDish, compareCart, nearbyDeals, restaurantMenu, priceListing, userContext, disclaimer } from '../services/comparisonService.js';
import { getCatalog, getDish, categories } from '../services/catalogService.js';
import { searchDishes } from '../services/aiClient.js';
import { recommend } from '../services/recommendationService.js';
import { adapterById, adapters, adapterStats } from '../integrations/index.js';
import { MenuListing, PriceObservation, Platform, Restaurant, PlatformListing } from '../models/catalog.js';
import { SearchHistory, SearchStat } from '../models/activity.js';
import { classifyDeal, priceStats } from '../algorithms/dealIntel.js';
import { querySimilarity } from '../algorithms/textMatch.js';
import { serviceability, haversineKm } from '../algorithms/geo.js';
import { badRequest, notFound } from '../utils/http.js';

async function recordSearch(req, entry) {
  const day = new Date().toISOString().slice(0, 10);
  if (entry.query) SearchStat.updateOne({ term: entry.query.toLowerCase().slice(0, 60), day }, { $inc: { count: 1 } }, { upsert: true }).catch(() => {});
  if (req.user && req.user.preferences?.saveHistory !== false) SearchHistory.create({ userId: req.user._id, ...entry }).catch(() => {});
}

// ---------- Location ----------
const GEO_SOURCE = 'Localities & PIN codes: GeoNames (CC BY 4.0) + MealScout gazetteer. Coordinates are approximate.';
export async function statesCtl(req, res) {
  res.set('Cache-Control', 'public, max-age=300');
  res.json({ states: await listStates(), source: GEO_SOURCE });
}
export async function citiesCtl(req, res) {
  const q = req.query;
  res.json({ cities: await listCities({ stateId: q.stateId, q: q.q, coveredOnly: q.coveredOnly === 'true', limit: q.limit }), source: GEO_SOURCE });
}
export async function locationSearchCtl(req, res) {
  res.json({ results: await geocode(req.query.q, { limit: 10 }), source: GEO_SOURCE });
}
export async function geocodeCtl(req, res) {
  res.json({ results: await geocode(req.body.query), source: GEO_SOURCE });
}
export async function reverseGeocodeCtl(req, res) {
  const r = await reverseGeocode(Number(req.body.lat), Number(req.body.lng));
  res.json({ result: r });
}
export async function serviceabilityCtl(req, res) {
  const origin = await resolveLocation(req.query);
  const nearby = await nearbyRestaurants(origin, 10);
  const out = [];
  for (const a of adapters) {
    const rule = await a.chargeRule();
    const ids = [...nearby.keys()];
    const pls = await PlatformListing.find({ platformId: a.platformId, restaurantId: { $in: ids } }, { restaurantId: 1 }).lean();
    const inRange = pls.filter((p) => serviceability(nearby.get(p.restaurantId).distanceKm, rule?.maxServiceKm ?? null).status !== 'not_serviceable').length;
    out.push({ platformId: a.platformId, name: a.name, mode: a.mode, outletsInRange: inRange, maxServiceKm: rule?.maxServiceKm ?? null, status: inRange ? 'estimated_serviceable' : 'no_coverage_in_dataset' });
  }
  res.json({ location: origin, platforms: out, note: 'Proximity-based estimate; confirmed serviceability requires the platform.', dataMode: env.DATA_MODE });
}
export async function nearbyRestaurantsCtl(req, res) {
  const origin = await resolveLocation(req.query);
  const radius = Math.min(15, Number(req.query.radiusKm) || 5);
  const nearby = await nearbyRestaurants(origin, radius, 200);
  const ids = [...nearby.keys()];
  const pls = await PlatformListing.find({ restaurantId: { $in: ids } }).lean();
  const byR = new Map();
  for (const p of pls) {
    if (!byR.has(p.restaurantId)) byR.set(p.restaurantId, []);
    byR.get(p.restaurantId).push({ platformId: p.platformId, rating: p.rating, totalReviews: p.totalReviews });
  }
  const list = [...nearby.values()].map(({ restaurant: r, distanceKm }) => ({
    restaurantId: r.restaurantId, name: r.name, outletName: r.outletName, cuisines: r.cuisines, categories: r.categories, locality: r.locality, distanceKm, foodType: r.foodType,
    platforms: byR.get(r.restaurantId) || [], rating: Math.max(0, ...(byR.get(r.restaurantId) || []).map((p) => p.rating || 0)) || null, dataType: r.dataType,
  }));
  const coverage = await coverageInfo(origin, radius, nearby.size);
  res.json({ location: origin, restaurants: list.slice(0, Number(req.query.limit) || 60), total: list.length, coverage, dataMode: env.DATA_MODE, disclaimer: disclaimer() });
}

// ---------- Foods ----------
export async function search(req, res) {
  const q = req.query;
  const origin = await resolveLocation(q);
  const t0 = Date.now();
  const r = await searchFoods({
    q: q.q,
    origin,
    radiusKm: q.radiusKm,
    quantity: q.quantity,
    filters: { diet: q.diet, category: q.category, cuisine: q.cuisine, maxSpice: q.maxSpice, excludeAllergens: q.excludeAllergens, maxCalories: q.maxCalories, platforms: q.platforms, maxPricePaise: q.maxPrice ? q.maxPrice * 100 : undefined, minRating: q.minRating, maxEta: q.maxEta, maxDistanceKm: q.maxDistanceKm, offersOnly: q.offersOnly, firstOrder: q.firstOrder },
    sort: q.sort,
    page: q.page,
    limit: q.limit,
    user: req.user,
  });
  r.tookMs = Date.now() - t0;
  if (q.q) recordSearch(req, { kind: 'search', query: q.q, locality: origin.locality, resultCount: r.total, bestFinalPaise: r.results[0]?.bestFinalPaise });
  res.json(r);
}

export async function suggestions(req, res) {
  const q = String(req.query.q || '').trim().slice(0, 60);
  if (q.length < 2) return res.json({ suggestions: [] });
  const catalog = await getCatalog();
  const dishes = (await searchDishes(q, catalog, { topK: 8 })).filter((d) => d.score >= 0.55);
  const byId = new Map(catalog.map((d) => [d.dishId, d]));
  const cats = [...new Set(catalog.map((d) => d.category))].filter((c) => querySimilarity(q, c) >= 0.7).slice(0, 3);
  const rest = await Restaurant.aggregate([{ $group: { _id: '$name' } }, { $limit: 500 }]);
  const restaurants = rest.map((r) => r._id).filter((n) => querySimilarity(q, n) >= 0.8).slice(0, 3);
  res.json({
    suggestions: [
      ...cats.map((c) => ({ type: 'category', label: c, value: c })),
      ...dishes.map((d) => ({ type: 'dish', label: byId.get(d.id)?.canonicalName, value: byId.get(d.id)?.canonicalName, dishId: d.id, score: d.score })),
      ...restaurants.map((n) => ({ type: 'restaurant', label: n, value: n })),
    ],
  });
}

export async function categoriesCtl(_req, res) {
  await getCatalog();
  res.json({ categories: categories() });
}

export async function getFood(req, res) {
  const d = await getDish(req.params.id);
  if (!d) throw notFound('Dish not found');
  res.json({ dish: d });
}

/**
 * SSRF-safe URL resolution: the URL is PARSED, never fetched. Only allowlisted platform domains are
 * accepted; the path is turned into a search query for the user to confirm.
 */
const URL_HOSTS = { 'swiggy.com': 'swiggy', 'zomato.com': 'zomato', 'eatclub.in': 'eatclub', 'eatsure.com': 'eatsure', 'toing.in': 'toing' };
export async function resolveUrl(req, res) {
  let u;
  try {
    u = new URL(req.body.url);
  } catch {
    throw badRequest('Not a valid URL');
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw badRequest('Only http(s) links are supported');
  const host = u.hostname.toLowerCase().replace(/\.$/, '');
  const match = Object.keys(URL_HOSTS).find((d) => host === d || host.endsWith('.' + d));
  if (!match) throw badRequest('Unsupported link. Paste a Swiggy, Zomato, EatClub, EatSure or Toing link, or search manually.');
  const platformId = URL_HOSTS[match];
  const words = decodeURIComponent(u.pathname)
    .split('/')
    .filter(Boolean)
    .flatMap((seg) => seg.split(/[-_+]/))
    .filter((w) => /^[a-z]{3,}$/i.test(w) && !['restaurants', 'restaurant', 'menu', 'order', 'online', 'city', 'dish', 'delivery', 'info', 'www', 'item'].includes(w.toLowerCase()));
  const guess = words.join(' ').slice(0, 100);
  const catalog = await getCatalog();
  const rnames = (await Restaurant.aggregate([{ $group: { _id: '$name' } }])).map((r) => r._id);
  const restaurant = rnames.map((n) => ({ n, s: querySimilarity(n, guess) })).sort((a, b) => b.s - a.s)[0];
  const dishes = guess ? (await searchDishes(guess, catalog, { topK: 3 })).filter((d) => d.score >= 0.7) : [];
  res.json({
    platformId,
    resolved: Boolean(dishes.length || (restaurant && restaurant.s >= 0.85)),
    query: guess,
    restaurant: restaurant && restaurant.s >= 0.85 ? restaurant.n : null,
    dishes: dishes.map((d) => ({ dishId: d.id, name: catalog.find((c) => c.dishId === d.id)?.canonicalName, score: d.score })),
    note: 'The link was parsed locally and never fetched. Confirm the dish/restaurant and your location to compare.',
  });
}

// ---------- Restaurants / platforms ----------
export async function listRestaurants(req, res) {
  const filter = {};
  if (req.query.locality) filter.locality = String(req.query.locality).slice(0, 60);
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Number(req.query.limit) || 30);
  const [items, total] = await Promise.all([Restaurant.find(filter).sort({ name: 1 }).skip((page - 1) * limit).limit(limit).lean(), Restaurant.countDocuments(filter)]);
  res.json({ restaurants: items, total, page, limit });
}
export async function getRestaurant(req, res) {
  const r = await Restaurant.findOne({ restaurantId: req.params.id }).lean();
  if (!r) throw notFound('Restaurant not found');
  const platforms = await PlatformListing.find({ restaurantId: r.restaurantId }).lean();
  res.json({ restaurant: r, platforms, dataMode: env.DATA_MODE });
}
export async function getRestaurantMenu(req, res) {
  let origin = null;
  if (req.query.lat || req.query.locality || req.query.pin) origin = await resolveLocation(req.query);
  res.json(await restaurantMenu(req.params.id, origin, req.user));
}
export async function listPlatforms(_req, res) {
  const ps = await Platform.find({}).lean();
  res.json({ platforms: ps.map((p) => ({ ...p, mode: adapterById.get(p.platformId)?.mode, capabilities: adapterById.get(p.platformId)?.capabilities() })), dataMode: env.DATA_MODE });
}
export async function platformStatus(_req, res) {
  res.json({ status: await Promise.all(adapters.map((a) => a.health())), stats: adapterStats() });
}
export async function platformCapabilities(_req, res) {
  res.json({ capabilities: Object.fromEntries(adapters.map((a) => [a.platformId, a.capabilities()])) });
}

// ---------- Comparison ----------
export async function compare(req, res) {
  const b = req.body;
  const origin = await resolveLocation(b.location);
  const t0 = Date.now();
  // the app sends the user's radius inside `location`; it wins over the schema's default top-level 7 km
  const r = await compareDish({ ...b, radiusKm: b.location.radiusKm ?? b.radiusKm, origin, user: req.user });
  r.tookMs = Date.now() - t0;
  recordSearch(req, { kind: 'comparison', query: r.reference.name, dishId: b.dishId, locality: origin.locality, resultCount: r.ranked.length, bestFinalPaise: r.summary.cheapest?.finalPaise, potentialSavingsPaise: r.summary.maxSavingsPaise });
  res.json(r);
}
export async function compareCartCtl(req, res) {
  const origin = await resolveLocation(req.body.location);
  const r = await compareCart({ ...req.body, origin, user: req.user });
  recordSearch(req, { kind: 'cart', query: `${req.body.items.length} items`, locality: origin.locality, potentialSavingsPaise: r.recommendation?.savingsPaise });
  res.json(r);
}
export async function optimizeCouponsCtl(req, res) {
  const { listingId, quantity, paymentMethod, firstOrder } = req.body;
  const m = await MenuListing.findById(listingId).lean();
  if (!m) throw notFound('Listing not found');
  const origin = await resolveLocation(req.body.location);
  const r = await Restaurant.findOne({ restaurantId: m.restaurantId }).lean();
  const [lng, lat] = r.location.coordinates;
  const map = new Map([[r.restaurantId, { restaurant: r, distanceKm: Math.round(haversineKm(origin.lat, origin.lng, lat, lng) * 10) / 10 }]]);
  const adapter = adapterById.get(m.platformId);
  const { listings } = await adapter.getListings({ dishIds: [m.dishId], restaurants: map });
  const l = listings.find((x) => String(x.menuListing._id) === String(listingId));
  if (!l) throw notFound('Listing not available');
  const o = priceListing(l, { quantity, userCtx: userContext(req.user, { paymentMethod, firstOrder }) });
  res.json({ listingId, platformId: m.platformId, baseline: o.baselineBill, best: o.bestCoupon, finalBill: o.bill, coupons: o.coupons, note: 'Coupons are conditional and not guaranteed; copy the code and verify at checkout. MealScout never auto-applies coupons.', dataMode: env.DATA_MODE });
}
export async function dealsCtl(req, res) {
  const q = req.query;
  const origin = await resolveLocation(q);
  res.json(await nearbyDeals({ origin, radiusKm: q.radiusKm, q: q.q, budgetPaise: q.budget ? q.budget * 100 : undefined, category: q.category, diet: q.diet, mood: q.mood, platforms: q.platforms, freeDelivery: q.freeDelivery, fast: q.fast, highRated: q.highRated, mealForTwo: q.mealForTwo, limit: q.limit, sort: q.sort, user: req.user }));
}
export async function recommendationsCtl(req, res) {
  const origin = await resolveLocation(req.body?.location || {});
  res.json(await recommend({ origin, user: req.user }));
}

// ---------- Price history ----------
export async function priceHistory(req, res) {
  const { listingId, days } = req.query;
  const m = await MenuListing.findById(listingId).lean();
  if (!m) throw notFound('Listing not found');
  const filter = { menuListingId: m._id };
  if (days !== 'all') filter.observedAt = { $gte: new Date(Date.now() - Number(days) * 864e5) };
  const obs = await PriceObservation.find(filter).sort({ observedAt: 1 }).limit(1000).lean();
  const all = await PriceObservation.find({ menuListingId: m._id }, { basePricePaise: 1 }).lean();
  const values = obs.map((o) => o.basePricePaise);
  const changes = obs.slice(1).map((o, i) => ({ at: o.observedAt, fromPaise: obs[i].basePricePaise, toPaise: o.basePricePaise })).filter((c) => c.fromPaise !== c.toPaise);
  const dish = await getDish(m.dishId);
  res.json({
    listing: { id: m._id, platformId: m.platformId, restaurantId: m.restaurantId, dishId: m.dishId, dishName: dish?.canonicalName || m.externalName, currentPricePaise: m.pricePaise, dataType: m.dataType, collectedAt: m.collectedAt },
    observations: obs.map((o) => ({ observedAt: o.observedAt, basePricePaise: o.basePricePaise, packagingPaise: o.packagingPaise, dataType: o.dataType, source: o.source })),
    stats: priceStats(values),
    latestPaise: values.at(-1) ?? null,
    changes,
    deal: classifyDeal(m.pricePaise, all.map((o) => o.basePricePaise)),
    note: 'History shows item (menu) price observations only, under the same conditions; fees are computed at comparison time.',
    dataMode: env.DATA_MODE,
  });
}
