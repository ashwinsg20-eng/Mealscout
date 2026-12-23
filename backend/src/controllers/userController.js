// User-owned resources. EVERY query is scoped by userId (prevents broken object-level authorization).
import mongoose from 'mongoose';
import { User, Session, SavedLocation, AuthToken } from '../models/user.js';
import { Favorite, SearchHistory, Alert, Notification, Expense, Budget, Feedback } from '../models/activity.js';
import { MenuListing } from '../models/catalog.js';
import { AssistantConversation, AssistantUsage } from '../models/assistant.js';
import { BillScan } from '../models/billScan.js';
import { exportMemberships, forgetUser } from '../services/groupService.js';
import { audit } from '../models/admin.js';
import { verifyPassword } from '../security/password.js';
import { toSafeCsv } from '../services/importService.js';
import Papa from 'papaparse';
import { badRequest, notFound } from '../utils/http.js';

const uid = (req) => req.user._id;

// ---------- preferences ----------
export async function getPreferences(req, res) {
  res.json({ preferences: req.user.preferences });
}
export async function updatePreferences(req, res) {
  const set = {};
  for (const [k, v] of Object.entries(req.body)) set[`preferences.${k}`] = v;
  if (!Object.keys(set).length) return res.json({ preferences: req.user.preferences });
  const u = await User.findByIdAndUpdate(uid(req), { $set: set }, { returnDocument: 'after' });
  res.json({ preferences: u.preferences });
}

// ---------- history ----------
export async function getHistory(req, res) {
  const items = await SearchHistory.find({ userId: uid(req) }).sort({ createdAt: -1 }).limit(100).lean();
  res.json({ history: items });
}
export async function clearHistory(req, res) {
  const r = await SearchHistory.deleteMany({ userId: uid(req) });
  res.json({ deleted: r.deletedCount });
}

// ---------- favorites ----------
export async function listFavorites(req, res) {
  res.json({ favorites: await Favorite.find({ userId: uid(req) }).sort({ createdAt: -1 }).lean() });
}
export async function addFavorite(req, res) {
  const f = await Favorite.findOneAndUpdate({ userId: uid(req), type: req.body.type, refId: req.body.refId }, { $set: { label: req.body.label, meta: req.body.meta || {} } }, { upsert: true, returnDocument: 'after' });
  res.status(201).json({ favorite: f });
}
export async function deleteFavorite(req, res) {
  const r = await Favorite.deleteOne({ _id: req.params.id, userId: uid(req) });
  if (!r.deletedCount) throw notFound('Favorite not found');
  res.json({ ok: true });
}

// ---------- saved locations ----------
export async function listLocations(req, res) {
  res.json({ locations: await SavedLocation.find({ userId: uid(req) }).sort({ isDefault: -1, createdAt: -1 }).lean() });
}
export async function addLocation(req, res) {
  const count = await SavedLocation.countDocuments({ userId: uid(req) });
  if (count >= 10) throw badRequest('You can save up to 10 locations');
  const { lat, lng, ...rest } = req.body;
  if (rest.isDefault) await SavedLocation.updateMany({ userId: uid(req) }, { $set: { isDefault: false } });
  const l = await SavedLocation.create({ ...rest, userId: uid(req), location: { type: 'Point', coordinates: [lng, lat] } });
  res.status(201).json({ location: l });
}
export async function deleteLocation(req, res) {
  const r = await SavedLocation.deleteOne({ _id: req.params.id, userId: uid(req) });
  if (!r.deletedCount) throw notFound('Location not found');
  res.json({ ok: true });
}

// ---------- alerts ----------
export async function listAlerts(req, res) {
  const alerts = await Alert.find({ userId: uid(req) }).sort({ createdAt: -1 }).lean();
  const listings = await MenuListing.find({ _id: { $in: alerts.map((a) => a.menuListingId) } }).lean();
  const by = new Map(listings.map((l) => [String(l._id), l]));
  res.json({ alerts: alerts.map((a) => ({ ...a, listing: by.get(String(a.menuListingId)) && { platformId: by.get(String(a.menuListingId)).platformId, currentPricePaise: by.get(String(a.menuListingId)).pricePaise, name: by.get(String(a.menuListingId)).externalName, dataType: by.get(String(a.menuListingId)).dataType } })) });
}
export async function createAlert(req, res) {
  const l = await MenuListing.findById(req.body.menuListingId).lean();
  if (!l) throw notFound('Listing not found');
  if ((await Alert.countDocuments({ userId: uid(req) })) >= 50) throw badRequest('Alert limit reached (50)');
  if (req.body.channel === 'email' && !req.user.emailVerified) throw badRequest('Verify your email to receive email alerts');
  const a = await Alert.create({ ...req.body, label: req.body.label || l.externalName, userId: uid(req) });
  res.status(201).json({ alert: a, note: 'Alerts compare the item price from new observations; prices change when new data is imported.' });
}
export async function updateAlert(req, res) {
  const a = await Alert.findOneAndUpdate({ _id: req.params.id, userId: uid(req) }, { $set: req.body }, { returnDocument: 'after' });
  if (!a) throw notFound('Alert not found');
  res.json({ alert: a });
}
export async function deleteAlert(req, res) {
  const r = await Alert.deleteOne({ _id: req.params.id, userId: uid(req) });
  if (!r.deletedCount) throw notFound('Alert not found');
  res.json({ ok: true });
}

// ---------- notifications ----------
export async function listNotifications(req, res) {
  const items = await Notification.find({ userId: uid(req) }).sort({ createdAt: -1 }).limit(50).lean();
  res.json({ notifications: items, unread: items.filter((n) => !n.readAt).length });
}
export async function readNotification(req, res) {
  const n = await Notification.findOneAndUpdate({ _id: req.params.id, userId: uid(req) }, { $set: { readAt: new Date() } }, { returnDocument: 'after' });
  if (!n) throw notFound('Notification not found');
  res.json({ notification: n });
}
export async function notificationPrefs(req, res) {
  const u = await User.findByIdAndUpdate(uid(req), { $set: { 'preferences.notifications': { inApp: Boolean(req.body.inApp), email: Boolean(req.body.email) } } }, { returnDocument: 'after' });
  res.json({ notifications: u.preferences.notifications });
}

// ---------- Meal Lens: expenses & budgets ----------
export async function listExpenses(req, res) {
  const limit = Math.min(200, Number(req.query.limit) || 100);
  res.json({ expenses: await Expense.find({ userId: uid(req) }).sort({ orderedAt: -1 }).limit(limit).lean() });
}
export async function createExpense(req, res) {
  res.status(201).json({ expense: await Expense.create({ ...req.body, userId: uid(req) }) });
}
export async function updateExpense(req, res) {
  const e = await Expense.findOneAndUpdate({ _id: req.params.id, userId: uid(req) }, { $set: req.body }, { returnDocument: 'after' });
  if (!e) throw notFound('Expense not found');
  res.json({ expense: e });
}
export async function deleteExpense(req, res) {
  const r = await Expense.deleteOne({ _id: req.params.id, userId: uid(req) });
  if (!r.deletedCount) throw notFound('Expense not found');
  res.json({ ok: true });
}

export async function expenseAnalytics(req, res) {
  const userId = new mongoose.Types.ObjectId(String(uid(req)));
  const months = Math.min(24, Number(req.query.months) || 6);
  const since = new Date();
  since.setMonth(since.getMonth() - months + 1, 1);
  since.setHours(0, 0, 0, 0);
  const match = { userId, orderedAt: { $gte: since } };
  const [totals] = await Expense.aggregate([
    { $match: match },
    { $group: { _id: null, total: { $sum: '$totalPaise' }, orders: { $sum: 1 }, fees: { $sum: '$feesPaise' }, tax: { $sum: '$taxPaise' }, discounts: { $sum: '$discountPaise' } } },
  ]);
  const monthly = await Expense.aggregate([{ $match: match }, { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$orderedAt', timezone: 'Asia/Kolkata' } }, total: { $sum: '$totalPaise' }, orders: { $sum: 1 } } }, { $sort: { _id: 1 } }]);
  const weekly = await Expense.aggregate([{ $match: { userId, orderedAt: { $gte: new Date(Date.now() - 12 * 7 * 864e5) } } }, { $group: { _id: { $dateToString: { format: '%G-W%V', date: '$orderedAt', timezone: 'Asia/Kolkata' } }, total: { $sum: '$totalPaise' }, orders: { $sum: 1 } } }, { $sort: { _id: 1 } }]);
  const byPlatform = await Expense.aggregate([{ $match: match }, { $group: { _id: '$platformId', total: { $sum: '$totalPaise' }, orders: { $sum: 1 } } }, { $sort: { total: -1 } }]);
  const byRestaurant = await Expense.aggregate([{ $match: match }, { $group: { _id: '$restaurantName', total: { $sum: '$totalPaise' }, orders: { $sum: 1 } } }, { $sort: { total: -1 } }, { $limit: 8 }]);
  const frequentDishes = await Expense.aggregate([{ $match: match }, { $unwind: '$items' }, { $group: { _id: { $toLower: '$items.name' }, count: { $sum: '$items.quantity' } } }, { $sort: { count: -1 } }, { $limit: 8 }]);
  const potential = await SearchHistory.aggregate([{ $match: { userId, createdAt: { $gte: since }, potentialSavingsPaise: { $gt: 0 } } }, { $group: { _id: null, total: { $sum: '$potentialSavingsPaise' }, comparisons: { $sum: 1 } } }]);
  const budget = await Budget.findOne({ userId }).lean();
  const monthKey = new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Kolkata' }).slice(0, 7);
  const thisMonth = monthly.find((m) => m._id === monthKey)?.total || 0;
  const budgetStatus = budget?.monthlyLimitPaise
    ? { limitPaise: budget.monthlyLimitPaise, spentPaise: thisMonth, pct: Math.round((thisMonth / budget.monthlyLimitPaise) * 100), warnAtPct: budget.warnAtPct, warning: thisMonth >= (budget.monthlyLimitPaise * budget.warnAtPct) / 100 }
    : null;
  res.json({
    period: { since, months },
    totals: totals ? { totalPaise: totals.total, orders: totals.orders, avgOrderPaise: Math.round(totals.total / totals.orders), feesPaise: totals.fees, taxPaise: totals.tax, confirmedSavingsPaise: totals.discounts } : { totalPaise: 0, orders: 0, avgOrderPaise: 0, feesPaise: 0, taxPaise: 0, confirmedSavingsPaise: 0 },
    potentialSavings: potential[0] ? { totalPaise: potential[0].total, comparisons: potential[0].comparisons, note: 'Differences found by comparisons (not money actually saved).' } : { totalPaise: 0, comparisons: 0 },
    monthly,
    weekly,
    byPlatform,
    byRestaurant,
    frequentDishes,
    budget: budgetStatus,
    note: 'Meal Lens analyses only expenses you entered or imported; MealScout never reads your delivery-app accounts.',
  });
}

export async function getBudget(req, res) {
  res.json({ budget: (await Budget.findOne({ userId: uid(req) }).lean()) || { monthlyLimitPaise: null, warnAtPct: 80 } });
}
export async function putBudget(req, res) {
  res.json({ budget: await Budget.findOneAndUpdate({ userId: uid(req) }, { $set: req.body }, { upsert: true, returnDocument: 'after' }) });
}

/** Import personal expenses from CSV: Date,Platform,Restaurant,Items,Item_Total,Fees,Tax,Discount,Total */
export async function importExpenses(req, res) {
  if (!req.file) throw badRequest('Attach a CSV file');
  const parsed = Papa.parse(req.file.buffer.toString('utf8').replace(/^﻿/, ''), { header: true, skipEmptyLines: true });
  const docs = [];
  const rejects = [];
  const rs = (v) => Math.round(Number(String(v ?? '0').replace(/[₹,]/g, '')) * 100);
  parsed.data.slice(0, 2000).forEach((r, i) => {
    const d = new Date(r.Date);
    const total = rs(r.Total);
    if (Number.isNaN(d.getTime()) || !Number.isFinite(total) || total < 0) return rejects.push({ line: i + 2, reason: 'invalid Date or Total' });
    if ([r.Restaurant, r.Items].some((x) => typeof x === 'string' && /^[=+\-@]/.test(x))) return rejects.push({ line: i + 2, reason: 'formula not allowed' });
    const platform = String(r.Platform || 'other').toLowerCase();
    docs.push({
      userId: uid(req), orderedAt: d, platformId: ['swiggy', 'zomato', 'eatclub', 'eatsure', 'toing', 'direct'].includes(platform) ? platform : 'other',
      restaurantName: String(r.Restaurant || '').slice(0, 120), items: String(r.Items || '').split(';').filter(Boolean).slice(0, 30).map((n) => ({ name: n.trim().slice(0, 120), quantity: 1 })),
      itemTotalPaise: rs(r.Item_Total) || 0, feesPaise: rs(r.Fees) || 0, taxPaise: rs(r.Tax) || 0, discountPaise: rs(r.Discount) || 0, totalPaise: total, source: 'csv_import',
    });
  });
  if (docs.length) await Expense.insertMany(docs);
  res.json({ imported: docs.length, rejected: rejects.length, rejects: rejects.slice(0, 50) });
}

export async function exportExpenses(req, res) {
  const items = await Expense.find({ userId: uid(req) }).sort({ orderedAt: -1 }).lean();
  const csv = toSafeCsv(items.map((e) => ({ Date: e.orderedAt.toISOString().slice(0, 10), Platform: e.platformId, Restaurant: e.restaurantName || '', Items: (e.items || []).map((i) => i.name).join(';'), Item_Total: e.itemTotalPaise / 100, Fees: e.feesPaise / 100, Tax: e.taxPaise / 100, Discount: e.discountPaise / 100, Total: e.totalPaise / 100, Source: e.source })));
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="meal-lens-expenses.csv"');
  res.send(csv);
}

// ---------- feedback ----------
export async function feedback(req, res) {
  await Feedback.create({ ...req.body, userId: req.user?._id ?? null });
  res.status(201).json({ ok: true });
}

// ---------- privacy: export & delete ----------
export async function exportData(req, res) {
  const id = uid(req);
  const [user, locations, favorites, history, alerts, notifications, expenses, budget, sessions, assistantChats, billScans, groups, feedback] = await Promise.all([
    User.findById(id).lean(), SavedLocation.find({ userId: id }).lean(), Favorite.find({ userId: id }).lean(), SearchHistory.find({ userId: id }).lean(), Alert.find({ userId: id }).lean(),
    Notification.find({ userId: id }).lean(), Expense.find({ userId: id }).lean(), Budget.findOne({ userId: id }).lean(), Session.find({ userId: id }, { tokenHash: 0, previousHashes: 0 }).lean(),
    AssistantConversation.find({ ownerKey: `u:${id}` }, { title: 1, display: 1, createdAt: 1, updatedAt: 1 }).lean(),
    BillScan.find({ userId: id }).lean(), exportMemberships(id), Feedback.find({ userId: id }).lean(),
  ]);
  delete user.passwordHash;
  delete user.twoFactor;
  res.setHeader('Content-Disposition', 'attachment; filename="mealscout-my-data.json"');
  res.json({ exportedAt: new Date(), user, locations, favorites, history, alerts, notifications, expenses, budget, sessions, assistantChats, billScans, groups, feedback });
}

export async function deleteAccount(req, res) {
  const user = await User.findById(uid(req)).select('+passwordHash');
  if (user.passwordHash && !(await verifyPassword(req.body?.password || '', user.passwordHash))) throw badRequest('Password is incorrect');
  if (user.role === 'admin' && (await User.countDocuments({ role: 'admin', status: 'active' })) <= 1) throw badRequest('Cannot delete the last admin account');
  const id = user._id;
  await Promise.all([
    SavedLocation.deleteMany({ userId: id }), Favorite.deleteMany({ userId: id }), SearchHistory.deleteMany({ userId: id }), Alert.deleteMany({ userId: id }),
    Notification.deleteMany({ userId: id }), Expense.deleteMany({ userId: id }), Budget.deleteMany({ userId: id }), Session.deleteMany({ userId: id }), AuthToken.deleteMany({ userId: id }),
    AssistantConversation.deleteMany({ ownerKey: `u:${id}` }), AssistantUsage.deleteMany({ ownerKey: `u:${id}` }),
    BillScan.deleteMany({ userId: id }), forgetUser(id), Feedback.updateMany({ userId: id }, { $set: { userId: null } }),
  ]);
  await User.deleteOne({ _id: id });
  await audit(req, 'user.account_deleted', { category: 'security', target: String(id) });
  res.clearCookie('ms_at', { path: '/' });
  res.clearCookie('ms_rt', { path: '/api/auth' });
  res.json({ ok: true, message: 'Your account and personal data were deleted.' });
}

