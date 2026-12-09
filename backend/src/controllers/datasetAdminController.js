// Admin data management for the India dataset: quality dashboard (computed from the live database), dish/outlet
// review (add, update, verify, disable), duplicate report and export. Mounted behind requireAuth + requireRole('admin').
import { Dish, Restaurant, MenuListing, PlatformListing, Coupon, Locality, GeoCity, GeoState, DatasetImport } from '../models/catalog.js';
import { audit } from '../models/admin.js';
import { reloadCatalog } from '../services/catalogService.js';
import { clearAdapterCaches } from '../integrations/base.js';
import { badRequest, notFound } from '../utils/http.js';
import { escapeRegex } from '../utils/http.js';

const group = (model, field, match = {}) => model.aggregate([{ $match: match }, { $group: { _id: `$${field}`, n: { $sum: 1 } } }, { $sort: { n: -1 } }]).then((r) => Object.fromEntries(r.map((x) => [x._id ?? 'unset', x.n])));

/** Quality dashboard: every number is counted from the database at request time. */
export async function datasetStats(_req, res) {
  const t = Date.now();
  const [counts, dishByOrigin, dishByFood, dishByConf, nutritionBasis, restByType, restByTier, restByState, listingsByPlatform, listingsByType, locQuality, citiesCovered, statesCovered, imports] = await Promise.all([
    Promise.all([Dish, Restaurant, MenuListing, PlatformListing, Coupon, Locality, GeoCity, GeoState].map((m) => m.estimatedDocumentCount())).then(([dishes, restaurants, menuListings, platformListings, coupons, localities, cities, states]) => ({ dishes, restaurants, menuListings, platformListings, coupons, localities, cities, states })),
    group(Dish, 'origin'),
    group(Dish, 'foodType'),
    group(Dish, 'confidence'),
    group(Dish, 'nutrition.basis'),
    group(Restaurant, 'dataType'),
    group(Restaurant, 'cityTier'),
    group(Restaurant, 'stateId'),
    group(MenuListing, 'platformId'),
    group(MenuListing, 'dataType'),
    group(Locality, 'coordinateQuality'),
    GeoCity.countDocuments({ restaurants: { $gt: 0 } }),
    GeoCity.distinct('stateId', { restaurants: { $gt: 0 } }).then((x) => x.length),
    DatasetImport.find({}).sort({ startedAt: -1 }).limit(15).lean(),
  ]);
  // integrity checks (ids compared in memory: fast enough for a few hundred thousand listings)
  const [dishIds, listedDishIds, restIds, listedRestIds, dupNames, dupListings, disabled, aliasLangs, unknownJain, cuisines] = await Promise.all([
    Dish.distinct('dishId'),
    MenuListing.distinct('dishId'),
    Restaurant.distinct('restaurantId'),
    MenuListing.distinct('restaurantId'),
    Dish.aggregate([{ $group: { _id: '$normalizedName', n: { $sum: 1 }, ids: { $push: '$dishId' } } }, { $match: { n: { $gt: 1 }, _id: { $ne: null } } }, { $limit: 50 }]),
    MenuListing.aggregate([{ $group: { _id: { d: '$dishId', r: '$restaurantId', p: '$platformId' }, n: { $sum: 1 } } }, { $match: { n: { $gt: 1 } } }, { $count: 'n' }]),
    Promise.all([Dish.countDocuments({ disabled: true }), Restaurant.countDocuments({ disabled: true })]),
    Dish.aggregate([{ $unwind: '$aliases' }, { $group: { _id: '$aliases.lang', n: { $sum: 1 } } }, { $sort: { n: -1 } }]),
    Dish.countDocuments({ foodType: 'veg', isJain: null, datasetTag: { $exists: true } }),
    Dish.distinct('cuisineId'),
  ]);
  const dishSet = new Set(dishIds);
  const restSet = new Set(restIds);
  res.json({
    counts,
    dishes: { byOrigin: dishByOrigin, byFoodType: dishByFood, byConfidence: dishByConf, nutritionBasis, cuisines: cuisines.filter(Boolean).length, aliasesByLanguage: Object.fromEntries(aliasLangs.map((a) => [a._id, a.n])), vegWithUnknownJainStatus: unknownJain, listedInMenus: listedDishIds.length },
    restaurants: { byDataType: restByType, byTier: restByTier, byState: restByState, citiesCovered, statesCovered },
    listings: { byPlatform: listingsByPlatform, byDataType: listingsByType },
    localities: { byCoordinateQuality: locQuality },
    integrity: {
      listingsWithUnknownDish: listedDishIds.filter((d) => !dishSet.has(d)).length,
      listingsWithUnknownRestaurant: listedRestIds.filter((r) => !restSet.has(r)).length,
      duplicateDishNames: dupNames.map((d) => ({ name: d._id, dishIds: d.ids })),
      duplicateListingKeys: dupListings[0]?.n || 0,
      disabledDishes: disabled[0],
      disabledRestaurants: disabled[1],
    },
    imports,
    computedInMs: Date.now() - t,
    note: 'Synthetic outlets, prices, ratings and offers are simulated demo data (dataType=simulated). Geography: GeoNames (CC BY 4.0). Nutrition values are category-template estimates.',
  });
}

export async function listDatasetDishes(req, res) {
  const { q = '', page = 1, origin, disabled } = req.query;
  const f = {};
  if (q) f.normalizedName = new RegExp(escapeRegex(String(q).toLowerCase().trim()));
  if (origin) f.origin = origin;
  if (disabled === 'true') f.disabled = true;
  const limit = 40;
  const [items, total] = await Promise.all([
    Dish.find(f, 'dishId canonicalName category section cuisine foodType isVegan isJain spiceLevel origin confidence disabled aliases regionalStates').sort({ canonicalName: 1 }).skip((page - 1) * limit).limit(limit).lean(),
    Dish.countDocuments(f),
  ]);
  res.json({ items, total, page: Number(page), limit });
}

/** Add or update a dish (admin-curated). Legacy and dataset dishes keep their id. */
export async function upsertDatasetDish(req, res) {
  const { dishId } = req.params;
  const b = req.body;
  const existing = await Dish.findOne({ dishId }).lean();
  if (!existing && !b.canonicalName) throw badRequest('canonicalName, category, cuisine and foodType are required for a new dish');
  const set = { ...b, updatedAt: new Date() };
  if (b.canonicalName) set.normalizedName = b.canonicalName.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  if (b.aliases) set.aliasText = b.aliases.map((a) => a.text).join(' | ');
  if (!existing) Object.assign(set, { dataType: 'curated', source: 'admin', origin: 'admin', confidence: b.confidence || 'medium' });
  await Dish.updateOne({ dishId }, { $set: set }, { upsert: true, runValidators: true });
  await audit(req, existing ? 'admin.dish_update' : 'admin.dish_create', { category: 'data', target: dishId, details: Object.keys(b) });
  await reloadCatalog();
  res.json({ ok: true, dish: await Dish.findOne({ dishId }).lean() });
}

export async function setDishStatus(req, res) {
  const { dishId } = req.params;
  const { disabled, verified } = req.body;
  const set = {};
  if (disabled !== undefined) set.disabled = disabled;
  if (verified) Object.assign(set, { confidence: 'admin-verified', verifiedAt: new Date() });
  const r = await Dish.updateOne({ dishId }, { $set: set });
  if (!r.matchedCount) throw notFound('Dish not found');
  await audit(req, 'admin.dish_status', { category: 'data', target: dishId, details: set });
  await reloadCatalog();
  res.json({ ok: true, dishId, ...set });
}

export async function setRestaurantStatus(req, res) {
  const { restaurantId } = req.params;
  const r = await Restaurant.updateOne({ restaurantId }, { $set: { disabled: req.body.disabled } });
  if (!r.matchedCount) throw notFound('Restaurant not found');
  await MenuListing.updateMany({ restaurantId }, { $set: { disabled: req.body.disabled } });
  clearAdapterCaches();
  await audit(req, 'admin.restaurant_status', { category: 'data', target: restaurantId, details: { disabled: req.body.disabled } });
  res.json({ ok: true, restaurantId, disabled: req.body.disabled });
}

const EXPORTS = {
  dishes: { model: Dish, fields: ['dishId', 'canonicalName', 'category', 'section', 'cuisine', 'foodType', 'isVegan', 'isJain', 'spiceLevel', 'origin', 'confidence'] },
  restaurants: { model: Restaurant, fields: ['restaurantId', 'name', 'outletName', 'locality', 'city', 'state', 'pinCode', 'foodType', 'dataType', 'isSynthetic'] },
  menulistings: { model: MenuListing, fields: ['recordId', 'platformId', 'restaurantId', 'dishId', 'externalName', 'pricePaise', 'packagingPaise', 'available', 'dataType'] },
  cities: { model: GeoCity, fields: ['cityId', 'name', 'state', 'stateId', 'district', 'population', 'tier', 'restaurants'] },
};

/** Streams CSV or JSON lines (max 200k rows). */
export async function exportDataset(req, res) {
  const { collection, format = 'csv', limit = 50000 } = req.query;
  const spec = EXPORTS[collection];
  if (!spec) throw badRequest(`collection must be one of ${Object.keys(EXPORTS).join(', ')}`);
  const max = Math.min(200000, Number(limit) || 50000);
  const esc = (v) => (v === null || v === undefined ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  res.setHeader('Content-Type', format === 'json' ? 'application/x-ndjson; charset=utf-8' : 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="mealscout-${collection}.${format === 'json' ? 'jsonl' : 'csv'}"`);
  if (format !== 'json') res.write(spec.fields.join(',') + '\n');
  for await (const d of spec.model.find({}, spec.fields.join(' ')).limit(max).lean()) {
    const row = Object.fromEntries(spec.fields.map((k) => [k, d[k]]));
    res.write(format === 'json' ? JSON.stringify(row) + '\n' : spec.fields.map((k) => esc(row[k])).join(',') + '\n');
  }
  await audit(req, 'admin.dataset_export', { category: 'data', target: collection, details: { format, max } });
  res.end();
}
