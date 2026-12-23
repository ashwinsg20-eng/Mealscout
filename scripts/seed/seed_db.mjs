#!/usr/bin/env node
// Seed MongoDB with the SIMULATED demo dataset (datasets/simulated/*).
// Run from the backend folder:  npm run seed            (add -- --fresh to wipe catalogue collections first)
// Requires: python scripts/seed/generate_demo_dataset.py to have been run (files are committed already).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
process.chdir(path.join(root, 'backend')); // so dotenv finds backend/.env
// resolve third-party packages from backend/node_modules
const Papa = createRequire(path.join(root, 'backend', 'package.json'))('papaparse');

const { env } = await import('../../backend/src/config/env.js');
const { connectDB, disconnectDB } = await import('../../backend/src/config/db.js');
const C = await import('../../backend/src/models/catalog.js');
const { importListingRows } = await import('../../backend/src/services/importService.js');
const { normalise } = await import('../../backend/src/algorithms/textMatch.js');

const sim = (f) => JSON.parse(fs.readFileSync(path.join(root, 'datasets', 'simulated', f), 'utf8'));
const fresh = process.argv.includes('--fresh');

await connectDB(env.MONGODB_URI);
const t0 = Date.now();
if (fresh) {
  for (const m of [C.Platform, C.ChargeRule, C.Locality, C.Restaurant, C.PlatformListing, C.Dish, C.MenuListing, C.Coupon, C.PriceObservation]) await m.deleteMany({});
  console.log('🧹 catalogue collections cleared');
}
await Promise.all(Object.values(C).filter((m) => m?.syncIndexes).map((m) => m.syncIndexes()));

const platforms = sim('platforms.json');
await C.Platform.bulkWrite(platforms.map((p) => ({ updateOne: { filter: { platformId: p.platformId }, update: { $set: { ...p, dataSource: 'MealScout demo generator v1', lastSyncAt: new Date() } }, upsert: true } })));

const rules = sim('charge_rules.json');
await C.ChargeRule.bulkWrite(rules.map((r) => ({ updateOne: { filter: { platformId: r.platformId, city: r.city }, update: { $set: r }, upsert: true } })));

const locs = sim('localities.json');
// match on the unique key (locality, city, PIN): GeoNames can hold the same locality and city under another PIN
await C.Locality.bulkWrite(locs.map((l) => ({ updateOne: { filter: { locality: l.locality, city: l.city, pinCode: l.pinCode }, update: { $set: { locality: l.locality, nameLower: l.locality.toLowerCase(), city: l.city, pinCode: l.pinCode, approximate: l.approximate, location: { type: 'Point', coordinates: [l.lng, l.lat] } } }, upsert: true } })));

const dishes = sim('dishes.json');
await C.Dish.bulkWrite(dishes.map((d) => ({ updateOne: { filter: { dishId: d.dishId }, update: { $set: { dishId: d.dishId, canonicalName: d.canonicalName, normalizedName: normalise(d.canonicalName), description: d.description, ingredients: d.ingredients, category: d.category, cuisine: d.cuisine, foodType: d.foodType, portionSize: d.portionSize, isCombo: d.isCombo } }, upsert: true } })));

const restaurants = sim('restaurants.json');
await C.Restaurant.bulkWrite(restaurants.map((r) => ({ updateOne: { filter: { restaurantId: r.restaurantId }, update: { $set: { restaurantId: r.restaurantId, name: r.name, outletName: r.outletName, normalizedName: normalise(r.name), cuisines: r.cuisines, categories: r.categories, foodType: r.foodType, address: r.address, locality: r.locality, city: r.city, pinCode: r.pinCode, prepMinutes: r.prepMinutes, available: true, dataType: 'simulated', location: { type: 'Point', coordinates: [r.lng, r.lat] } } }, upsert: true } })));

const csv = fs.readFileSync(path.join(root, 'datasets', 'simulated', 'listings.csv'), 'utf8');
const rows = Papa.parse(csv, { header: true, skipEmptyLines: true }).data;
const imp = await importListingRows(rows, { createObservations: false });
console.log(`📥 listings: accepted ${imp.accepted}, rejected ${imp.rejected}, duplicates ${imp.duplicates}`);
if (imp.rejected) console.log(imp.rejects.slice(0, 5));

// platform listings carry avgPrepMinutes and order URLs that the CSV does not
const pls = sim('platform_listings.json');
await C.PlatformListing.bulkWrite(pls.map((p) => ({ updateOne: { filter: { restaurantId: p.restaurantId, platformId: p.platformId }, update: { $set: { ...p, collectedAt: new Date(p.collectedAt), source: 'MealScout demo generator v1' } }, upsert: true } })));

const coupons = sim('coupons.json');
await C.Coupon.bulkWrite(coupons.map((c) => ({ updateOne: { filter: { platformId: c.platformId, code: c.code }, update: { $set: { ...c, startsAt: new Date(c.startsAt), expiresAt: new Date(c.expiresAt), status: 'active', source: 'MealScout demo generator v1' } }, upsert: true } })));

// price history (simulated)
await C.PriceObservation.deleteMany({ dataType: 'simulated', source: 'MealScout demo generator v1' });
const idByRecord = new Map((await C.MenuListing.find({}, { recordId: 1 }).lean()).map((m) => [m.recordId, m._id]));
const obs = sim('price_observations.json').map((o) => ({ ...o, menuListingId: idByRecord.get(o.recordId), observedAt: new Date(o.observedAt) })).filter((o) => o.menuListingId);
for (let i = 0; i < obs.length; i += 2000) await C.PriceObservation.insertMany(obs.slice(i, i + 2000), { ordered: false });

console.log(`✅ Seeded demo dataset in ${((Date.now() - t0) / 1000).toFixed(1)} s:`);
console.log(`   platforms ${platforms.length}, localities ${locs.length}, dishes ${dishes.length}, outlets ${restaurants.length}, menu listings ${imp.accepted}, coupons ${coupons.length}, price observations ${obs.length}`);
console.log('   ⚠️  All of this data is SIMULATED and is labelled as such in the app.');
await disconnectDB();
