import { env } from '../config/env.js';
import { User } from '../models/user.js';
import { Restaurant, Dish, MenuListing, PlatformListing, Coupon, PriceObservation, Platform } from '../models/catalog.js';
import { SearchStat, Feedback, SearchHistory } from '../models/activity.js';
import { ImportLog, AuditLog, audit } from '../models/admin.js';
import { parseUpload, importListingRows } from '../services/importService.js';
import { loadCatalog } from '../services/catalogService.js';
import { evaluateAlerts } from '../services/alertService.js';
import { aiHealth } from '../services/aiClient.js';
import { adapters, adapterStats } from '../integrations/index.js';
import { clearAdapterCaches } from '../integrations/base.js';
import { badRequest, notFound, paginate } from '../utils/http.js';

export async function analytics(_req, res) {
  const since7 = new Date(Date.now() - 7 * 864e5);
  const [users, admins, restaurants, dishes, listings, coupons, observations, comparisons7d] = await Promise.all([
    User.countDocuments(), User.countDocuments({ role: 'admin' }), Restaurant.countDocuments(), Dish.countDocuments(), MenuListing.countDocuments(), Coupon.countDocuments({ status: 'active' }), PriceObservation.countDocuments(),
    SearchHistory.countDocuments({ kind: 'comparison', createdAt: { $gte: since7 } }),
  ]);
  const byPlatform = await MenuListing.aggregate([{ $group: { _id: { platformId: '$platformId', dataType: '$dataType' }, listings: { $sum: 1 }, avgPricePaise: { $avg: '$pricePaise' }, latest: { $max: '$collectedAt' } } }, { $sort: { '_id.platformId': 1 } }]);
  const byLocality = await Restaurant.aggregate([{ $group: { _id: '$locality', outlets: { $sum: 1 } } }, { $sort: { outlets: -1 } }]);
  const popular = await SearchStat.aggregate([{ $match: { day: { $gte: since7.toISOString().slice(0, 10) } } }, { $group: { _id: '$term', count: { $sum: '$count' } } }, { $sort: { count: -1 } }, { $limit: 10 }]);
  const activeUsers7d = (await SearchHistory.distinct('userId', { createdAt: { $gte: since7 } })).length;
  const feedback = await Feedback.find({}).sort({ createdAt: -1 }).limit(10).lean();
  res.json({
    counts: { users, admins, restaurants, dishes, listings, coupons, observations, comparisons7d, activeUsers7d },
    coverage: { byPlatform, byLocality },
    popularSearches: popular,
    integrations: adapterStats(),
    ai: await aiHealth(true),
    feedback,
    scope: 'Counts reflect only the data stored in this MealScout instance. No national-level claims.',
    dataMode: env.DATA_MODE,
  });
}

export async function dataStatus(_req, res) {
  const fresh = await MenuListing.aggregate([{ $group: { _id: '$dataType', count: { $sum: 1 }, oldest: { $min: '$collectedAt' }, newest: { $max: '$collectedAt' } } }]);
  const incomplete = await MenuListing.countDocuments({ packagingPaise: null });
  const unavailable = await MenuListing.countDocuments({ available: false });
  const expiredCoupons = await Coupon.countDocuments({ expiresAt: { $lte: new Date() } });
  res.json({ byDataType: fresh, quality: { listingsWithUnknownPackaging: incomplete, unavailableListings: unavailable, expiredCoupons }, dataMode: env.DATA_MODE });
}

export async function integrationStatus(_req, res) {
  res.json({ adapters: await Promise.all(adapters.map((a) => a.health())), stats: adapterStats(), ai: await aiHealth(true), platforms: await Platform.find({}).lean() });
}

export async function importData(req, res) {
  if (!req.file) throw badRequest('Attach a .csv or .json file');
  const dryRun = req.query.dryRun !== 'false';
  let parsed;
  try {
    parsed = parseUpload(req.file.buffer, req.file.originalname);
  } catch (e) {
    throw badRequest(e.message);
  }
  if (parsed.rows.length > 20000) throw badRequest('Max 20,000 rows per import');
  const r = await importListingRows(parsed.rows, { dryRun });
  await ImportLog.create({ adminId: req.user._id, fileName: req.file.originalname.slice(0, 120), format: parsed.format, dryRun, ...r });
  await audit(req, dryRun ? 'admin.import_preview' : 'admin.import', { category: 'data', target: req.file.originalname, details: { accepted: r.accepted, rejected: r.rejected } });
  if (!dryRun) {
    clearAdapterCaches();
    await loadCatalog();
    evaluateAlerts().catch(() => {});
  }
  res.json({ dryRun, ...r, preview: dryRun ? parsed.rows.slice(0, 10) : undefined });
}

export async function importLogs(req, res) {
  const { limit, skip } = paginate(req.query);
  res.json({ logs: await ImportLog.find({}, { rejects: { $slice: 20 } }).sort({ createdAt: -1 }).skip(skip).limit(limit).lean() });
}

export async function securityLogs(req, res) {
  const { limit, skip } = paginate(req.query, { defaultLimit: 50 });
  const filter = req.query.category ? { category: String(req.query.category) } : {};
  res.json({ logs: await AuditLog.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean() });
}

// ---------- restaurants ----------
export async function listRestaurantsAdmin(req, res) {
  const { limit, skip, page } = paginate(req.query, { defaultLimit: 25 });
  const filter = req.query.q ? { name: { $regex: String(req.query.q).replace(/[^\w\s-]/g, ''), $options: 'i' } } : {};
  const [items, total] = await Promise.all([Restaurant.find(filter).sort({ restaurantId: 1 }).skip(skip).limit(limit).lean(), Restaurant.countDocuments(filter)]);
  res.json({ restaurants: items, total, page, limit });
}
export async function upsertRestaurant(req, res) {
  const { lat, lng, ...rest } = req.body;
  const r = await Restaurant.findOneAndUpdate({ restaurantId: rest.restaurantId }, { $set: { ...rest, location: { type: 'Point', coordinates: [lng, lat] } } }, { upsert: true, returnDocument: 'after' });
  await audit(req, 'admin.restaurant_upsert', { category: 'data', target: rest.restaurantId });
  clearAdapterCaches();
  res.json({ restaurant: r });
}
export async function deleteRestaurant(req, res) {
  const id = req.params.id;
  const r = await Restaurant.deleteOne({ restaurantId: id });
  if (!r.deletedCount) throw notFound('Restaurant not found');
  const m = await MenuListing.deleteMany({ restaurantId: id });
  await PlatformListing.deleteMany({ restaurantId: id });
  await audit(req, 'admin.restaurant_delete', { category: 'data', target: id, details: { menuListings: m.deletedCount } });
  res.json({ ok: true, deletedMenuListings: m.deletedCount });
}

// ---------- menu listings ----------
export async function listMenuAdmin(req, res) {
  const { limit, skip, page } = paginate(req.query, { defaultLimit: 50 });
  const filter = {};
  if (req.query.restaurantId) filter.restaurantId = String(req.query.restaurantId);
  if (req.query.platformId) filter.platformId = String(req.query.platformId);
  const [items, total] = await Promise.all([MenuListing.find(filter).sort({ restaurantId: 1 }).skip(skip).limit(limit).lean(), MenuListing.countDocuments(filter)]);
  res.json({ listings: items, total, page, limit });
}
export async function updateMenuListing(req, res) {
  const before = await MenuListing.findById(req.params.id).lean();
  if (!before) throw notFound('Listing not found');
  const m = await MenuListing.findByIdAndUpdate(req.params.id, { $set: { ...req.body, collectedAt: new Date() } }, { returnDocument: 'after' });
  if (req.body.pricePaise && req.body.pricePaise !== before.pricePaise) {
    await PriceObservation.create({ menuListingId: m._id, recordId: m.recordId, platformId: m.platformId, restaurantId: m.restaurantId, dishId: m.dishId, basePricePaise: m.pricePaise, packagingPaise: m.packagingPaise, dataType: m.dataType, source: `admin edit by ${req.user.email}`, observedAt: new Date(), conditions: 'admin manual entry' });
    evaluateAlerts().catch(() => {});
  }
  await audit(req, 'admin.menu_update', { category: 'data', target: String(m._id), details: { before: { pricePaise: before.pricePaise, available: before.available }, after: req.body } });
  clearAdapterCaches();
  res.json({ listing: m });
}
export async function deleteMenuListing(req, res) {
  const r = await MenuListing.deleteOne({ _id: req.params.id });
  if (!r.deletedCount) throw notFound('Listing not found');
  await audit(req, 'admin.menu_delete', { category: 'data', target: req.params.id });
  res.json({ ok: true });
}

// ---------- coupons ----------
export async function listCouponsAdmin(_req, res) {
  res.json({ coupons: await Coupon.find({}).sort({ platformId: 1, code: 1 }).lean() });
}
export async function createCoupon(req, res) {
  const c = await Coupon.create(req.body);
  await audit(req, 'admin.coupon_create', { category: 'data', target: `${c.platformId}:${c.code}` });
  clearAdapterCaches();
  res.status(201).json({ coupon: c });
}
export async function updateCoupon(req, res) {
  const c = await Coupon.findByIdAndUpdate(req.params.id, { $set: req.body }, { returnDocument: 'after', runValidators: true });
  if (!c) throw notFound('Coupon not found');
  await audit(req, 'admin.coupon_update', { category: 'data', target: `${c.platformId}:${c.code}` });
  clearAdapterCaches();
  res.json({ coupon: c });
}
export async function deleteCoupon(req, res) {
  const c = await Coupon.findByIdAndDelete(req.params.id);
  if (!c) throw notFound('Coupon not found');
  await audit(req, 'admin.coupon_delete', { category: 'data', target: `${c.platformId}:${c.code}` });
  clearAdapterCaches();
  res.json({ ok: true });
}

// ---------- users ----------
export async function listUsers(req, res) {
  const { limit, skip, page } = paginate(req.query, { defaultLimit: 25 });
  const [users, total] = await Promise.all([User.find({}).sort({ createdAt: -1 }).skip(skip).limit(limit), User.countDocuments()]);
  res.json({ users: users.map((u) => u.toSafeJSON()), total, page, limit });
}
export async function setUserStatus(req, res) {
  if (String(req.params.id) === String(req.user._id)) throw badRequest('You cannot change your own status');
  const u = await User.findByIdAndUpdate(req.params.id, { $set: { status: req.body.status } }, { returnDocument: 'after' });
  if (!u) throw notFound('User not found');
  await audit(req, 'admin.user_status', { category: 'admin', target: String(u._id), details: { status: req.body.status } });
  res.json({ user: u.toSafeJSON() });
}

// ---------- demo helpers ----------
/** DEMO MODE ONLY: record a new, clearly labelled simulated price observation to demonstrate alerts. */
export async function simulateObservation(req, res) {
  if (env.DATA_MODE !== 'demo') throw badRequest('Only available in demo mode');
  const m = await MenuListing.findById(req.body.listingId);
  if (!m) throw notFound('Listing not found');
  const pct = Math.max(-50, Math.min(50, Number(req.body.changePct ?? -10)));
  const newPrice = Math.max(1900, Math.round((m.pricePaise * (100 + pct)) / 100 / 100) * 100);
  m.pricePaise = newPrice;
  m.collectedAt = new Date();
  await m.save();
  await PriceObservation.create({ menuListingId: m._id, recordId: m.recordId, platformId: m.platformId, restaurantId: m.restaurantId, dishId: m.dishId, basePricePaise: newPrice, packagingPaise: m.packagingPaise, dataType: 'simulated', source: 'admin demo simulation', observedAt: new Date(), conditions: 'simulated change for demo' });
  const alerts = await evaluateAlerts();
  await audit(req, 'admin.simulate_observation', { category: 'data', target: String(m._id), details: { newPrice, pct } });
  clearAdapterCaches();
  res.json({ listingId: m._id, newPricePaise: newPrice, alerts });
}
