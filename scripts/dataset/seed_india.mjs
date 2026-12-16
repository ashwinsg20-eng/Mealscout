// Incremental, resumable importer for the MealScout India dataset.
//
//   node scripts/dataset/seed_india.mjs --mode small            all steps (migrate, geo, dishes, listings, offers, stats)
//   node scripts/dataset/seed_india.mjs --mode medium --only listings,offers,stats
//   node scripts/dataset/seed_india.mjs --dry-run               validate files and print what would change
//   node scripts/dataset/seed_india.mjs --mode medium --prune   also delete THIS dataset's synthetic records that are no
//                                                               longer in the generated files (e.g. after regenerating)
//   node scripts/dataset/seed_india.mjs --remove-synthetic      delete ONLY records with datasetTag=india-v1 & isSynthetic
//
// Safety rules
//  * Never runs deleteMany on existing data. Every write is an upsert keyed by a stable id.
//  * Records that already exist WITHOUT this dataset's tag (the original demo data, user data) are never overwritten:
//    legacy dishes (D001..) only receive the new enrichment fields; demo localities keep their coordinates.
//  * Users, carts, history, alerts, bill scans etc. are not touched.
//  * Each step is logged in the datasetimports collection with the source file checksum; a step whose input did not
//    change since its last successful run is skipped (use --force to redo it), so an interrupted run can be resumed.
// Run scripts/dataset/backup_db.mjs first.
import { createRequire } from 'node:module';
import { createReadStream, readFileSync, existsSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createGunzip } from 'node:zlib';
import { createInterface } from 'node:readline';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const req = createRequire(join(root, 'backend', 'package.json'));
const mongoose = req('mongoose');
req('dotenv').config({ path: join(root, 'backend', '.env') });
const M = await import(pathToFileURL(join(root, 'backend', 'src', 'models', 'catalog.js')).href);

const TAG = 'india-v1';
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const MODE = opt('--mode', 'small');
const ONLY = opt('--only', 'migrate,geo,dishes,listings,offers,stats').split(',');
const DRY = args.includes('--dry-run');
const FORCE = args.includes('--force');
const PRUNE = args.includes('--prune');
const seen = { restaurants: new Set(), platform: new Set(), menu: new Set(), offers: new Set() };
const IND = join(root, 'datasets', 'india');
const GEN = join(IND, 'generated', MODE);
const CHUNK = 2000;

const sha = (files) => { const h = createHash('sha256'); for (const f of files) h.update(readFileSync(f)); return h.digest('hex').slice(0, 16); };
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
async function* jsonl(file) {
  const input = file.endsWith('.gz') ? createReadStream(file).pipe(createGunzip()) : createReadStream(file);
  for await (const line of createInterface({ input, crlfDelay: Infinity })) if (line.trim()) yield JSON.parse(line);
}
async function flush(model, ops, counts) {
  if (!ops.length) return;
  if (!DRY) {
    const r = await model.bulkWrite(ops.splice(0), { ordered: false });
    counts.upserted += r.upsertedCount; counts.modified += r.modifiedCount; counts.matched += r.matchedCount;
  } else { counts.wouldWrite += ops.length; ops.length = 0; }
}
async function step(name, files, fn) {
  if (!ONLY.includes(name.split(':')[0])) return;
  const checksum = files.length ? sha(files) : null;
  const stepMode = name.startsWith('listings') || name === 'offers' ? MODE : 'all'; // geo + dishes do not depend on the mode
  const prev = await M.DatasetImport.findOne({ datasetTag: TAG, step: name, mode: stepMode, status: 'done' }).sort({ finishedAt: -1 }).lean();
  if (prev && checksum && prev.checksum === checksum && !FORCE) { log(`skip ${name}: unchanged since ${prev.finishedAt.toISOString()} (use --force)`); return; }
  const rec = DRY ? null : await M.DatasetImport.create({ datasetTag: TAG, step: name, mode: stepMode, checksum, startedAt: new Date() });
  const counts = { upserted: 0, modified: 0, matched: 0, skipped: 0, wouldWrite: 0 };
  const t = Date.now();
  try {
    await fn(counts);
    counts.seconds = +((Date.now() - t) / 1000).toFixed(1);
    if (rec) await M.DatasetImport.updateOne({ _id: rec._id }, { status: 'done', counts, finishedAt: new Date() });
    log(`${name}:`, JSON.stringify(counts));
  } catch (e) {
    if (rec) await M.DatasetImport.updateOne({ _id: rec._id }, { status: 'failed', error: String(e.message || e), finishedAt: new Date() });
    throw e;
  }
}

await mongoose.connect(process.env.MONGODB_URI);
log(`MealScout India dataset import: mode=${MODE} steps=${ONLY} ${DRY ? '(dry run)' : ''}`);

if (args.includes('--remove-synthetic')) {
  const f = { datasetTag: TAG, isSynthetic: true };
  for (const m of [M.MenuListing, M.PlatformListing, M.Restaurant, M.Coupon]) {
    const n = await m.countDocuments(f);
    if (!DRY) await m.deleteMany(f);
    log(`${DRY ? 'would remove' : 'removed'} ${n} ${m.collection.name}`);
  }
  await mongoose.disconnect();
  process.exit(0);
}

// 1. migrate: locality unique key (locality, city) -> (locality, city, pinCode); India localities share names across PINs
await step('migrate', [], async (c) => {
  const idx = await M.Locality.collection.indexes().catch(() => []);
  if (idx.some((i) => i.name === 'locality_1_city_1')) {
    if (!DRY) await M.Locality.collection.dropIndex('locality_1_city_1');
    c.droppedIndex = 'locality_1_city_1';
  }
  // demo localities created before nameLower existed: fill it so prefix search finds them
  if (!DRY) c.nameLowerFilled = (await M.Locality.updateMany({ nameLower: { $exists: false } }, [{ $set: { nameLower: { $toLower: '$locality' } } }], { updatePipeline: true })).modifiedCount;
  if (!DRY) { await M.Locality.syncIndexes(); for (const m of [M.Restaurant, M.Dish, M.MenuListing, M.PlatformListing, M.Coupon, M.GeoState, M.GeoCity, M.GeoDistrict]) await m.createIndexes(); }
});

// 2. geography
const geo = (f) => join(IND, 'geo', f);
await step('geo:states', [geo('states.json'), geo('districts.json')], async (c) => {
  const states = JSON.parse(readFileSync(geo('states.json'), 'utf8'));
  const ops = states.map((s) => ({ updateOne: { filter: { stateId: s.stateId }, update: { $set: { name: s.name, kind: s.kind, localities: s.localities, cities: s.cities, districts: s.districts, source: 'GeoNames admin1 (CC BY 4.0)' } }, upsert: true } }));
  await flush(M.GeoState, ops, c);
  const ds = JSON.parse(readFileSync(geo('districts.json'), 'utf8'));
  for (let i = 0; i < ds.length; i += CHUNK) await flush(M.GeoDistrict, ds.slice(i, i + CHUNK).map((d) => ({ updateOne: { filter: { districtId: d.districtId }, update: { $set: d }, upsert: true } })), c);
});
await step('geo:cities', [geo('cities.json')], async (c) => {
  const cities = JSON.parse(readFileSync(geo('cities.json'), 'utf8'));
  const ops = [];
  for (const x of cities) {
    ops.push({ updateOne: { filter: { cityId: x.cityId }, upsert: true, update: { $set: {
      name: x.name, nameLower: x.name.toLowerCase(), alternateNames: (x.alternateNames || []).filter((n) => /^[\x20-\x7E]+$/.test(n)).slice(0, 12),
      stateId: x.stateId, state: x.state, districtId: x.districtId, district: x.district, location: { type: 'Point', coordinates: [x.lng, x.lat] },
      population: x.population, tier: x.tier, radiusKm: x.radiusKm, localities: x.localities, source: 'GeoNames cities (CC BY 4.0)' } } } });
    if (ops.length >= CHUNK) await flush(M.GeoCity, ops, c);
  }
  await flush(M.GeoCity, ops, c);
});
await step('geo:localities', [geo('localities.jsonl.gz')], async (c) => {
  const ops = [];
  for await (const l of jsonl(geo('localities.jsonl.gz'))) {
    const meta = { localityId: l.localityId, officeName: l.officeName, cityId: l.cityId, cityKind: l.cityKind, subdistrict: l.subdistrict, district: l.district,
      districtId: l.districtId, state: l.state, stateId: l.stateId, coordinateQuality: l.coordinateQuality, source: l.source, nameLower: l.locality.toLowerCase() };
    // $setOnInsert for coordinates: an existing (demo) locality keeps its own location and flags
    ops.push({ updateOne: { filter: { locality: l.locality, city: l.city, pinCode: l.pinCode }, upsert: true,
      update: { $set: meta, $setOnInsert: { location: { type: 'Point', coordinates: [l.lng, l.lat] }, approximate: l.coordinateQuality !== 'matched', dataType: 'licensed', datasetTag: TAG } } } });
    if (ops.length >= CHUNK) await flush(M.Locality, ops, c);
  }
  await flush(M.Locality, ops, c);
});

// 3. dishes
await step('dishes', [join(IND, 'dishes.json')], async (c) => {
  const dishes = JSON.parse(readFileSync(join(IND, 'dishes.json'), 'utf8'));
  const legacy = new Set((await M.Dish.find({ dishId: { $in: dishes.filter((d) => !d.dishId.startsWith('IN-')).map((d) => d.dishId) } }, { dishId: 1, datasetTag: 1 }).lean()).filter((d) => d.datasetTag !== TAG).map((d) => d.dishId));
  const ops = [];
  for (const d of dishes) {
    const enrich = { aliases: d.aliases, aliasText: [...new Set(d.aliases.map((a) => a.text))].join(' | '), cuisineId: d.cuisineId, subCuisine: d.subCuisine,
      section: d.section, categories: d.categories, mainProtein: d.mainProtein, isVegan: d.isVegan, isJain: d.isJain, dietBasis: d.dietBasis,
      dietConfidence: d.dietConfidence, spiceLevel: d.spiceLevel, spiceLabel: d.spiceLabel, servingSizes: d.servingSizes, preparationStyle: d.preparationStyle,
      nutrition: d.nutrition, allergens: d.allergens, allergenBasis: d.allergenBasis, seasonality: d.seasonality, regionalStates: d.regionalStates,
      restrictedToStates: d.restrictedToStates, image: d.image, referencePriceRange: d.referencePriceRange, origin: d.origin, family: d.family,
      legacyDishIds: d.legacyDishIds, confidence: d.confidence };
    if (legacy.has(d.dishId)) {
      // original demo dish: keep its name, category, cuisine, food type, portion, description, ingredients
      ops.push({ updateOne: { filter: { dishId: d.dishId }, update: { $set: enrich } } });
    } else {
      ops.push({ updateOne: { filter: { dishId: d.dishId }, upsert: true, update: { $set: { ...enrich, canonicalName: d.canonicalName, normalizedName: d.normalizedName,
        description: d.description, ingredients: d.ingredients.join(', '), category: d.category, cuisine: d.cuisine, foodType: d.foodType,
        portionSize: d.servingSizes[0] || 'regular', isCombo: d.isCombo, source: d.source, dataType: 'curated', datasetTag: TAG } } } });
    }
    if (ops.length >= CHUNK) await flush(M.Dish, ops, c);
  }
  await flush(M.Dish, ops, c);
  c.legacyEnriched = legacy.size;
});

// 4. synthetic restaurants and listings (mode)
const need = (f) => { if (!existsSync(join(GEN, f))) throw new Error(`Missing ${join(GEN, f)}. Run: python scripts/dataset/generate_listings.py --mode ${MODE}`); return join(GEN, f); };
if (ONLY.includes('listings') || ONLY.includes('offers')) need('report.json');
await step('listings:restaurants', ONLY.includes('listings') ? [need('restaurants.jsonl')] : [], async (c) => {
  const ops = [];
  for await (const r of jsonl(need('restaurants.jsonl'))) {
    const { restaurantId, ...rest } = r;
    seen.restaurants.add(restaurantId);
    // filter on the dataset tag too: an id that exists outside this dataset is never overwritten (upsert then fails on the unique id -> reported)
    ops.push({ updateOne: { filter: { restaurantId, datasetTag: TAG }, update: { $set: rest, $setOnInsert: { restaurantId } }, upsert: true } });
    if (ops.length >= CHUNK) await flush(M.Restaurant, ops, c);
  }
  await flush(M.Restaurant, ops, c);
});
await step('listings:platform', ONLY.includes('listings') ? [need('platform_listings.jsonl')] : [], async (c) => {
  const ops = [];
  for await (const p of jsonl(need('platform_listings.jsonl'))) {
    seen.platform.add(p.restaurantId + '|' + p.platformId);
    ops.push({ updateOne: { filter: { restaurantId: p.restaurantId, platformId: p.platformId, datasetTag: TAG }, update: { $set: { ...p, collectedAt: new Date(p.collectedAt) } }, upsert: true } });
    if (ops.length >= CHUNK) await flush(M.PlatformListing, ops, c);
  }
  await flush(M.PlatformListing, ops, c);
});
await step('listings:menu', ONLY.includes('listings') ? [need('menu_listings.jsonl')] : [], async (c) => {
  const ops = [];
  for await (const m of jsonl(need('menu_listings.jsonl'))) {
    const { recordId, ...rest } = m;
    seen.menu.add(recordId);
    ops.push({ updateOne: { filter: { recordId, datasetTag: TAG }, update: { $set: { ...rest, collectedAt: new Date(m.collectedAt) }, $setOnInsert: { recordId } }, upsert: true } });
    if (ops.length >= CHUNK) await flush(M.MenuListing, ops, c);
  }
  await flush(M.MenuListing, ops, c);
});
await step('offers', ONLY.includes('offers') ? [need('coupons.json')] : [], async (c) => {
  const coupons = JSON.parse(readFileSync(need('coupons.json'), 'utf8'));
  for (const x of coupons) seen.offers.add(x.platformId + '|' + x.code);
  const ops = coupons.map((x) => ({ updateOne: { filter: { platformId: x.platformId, code: x.code, datasetTag: TAG }, upsert: true,
    update: { $set: { ...x, startsAt: new Date(x.startsAt), expiresAt: new Date(x.expiresAt), status: 'active' } } } }));
  for (let i = 0; i < ops.length; i += CHUNK) await flush(M.Coupon, ops.slice(i, i + CHUNK), c);
});

// 4b. prune: remove ONLY synthetic records carrying this dataset's tag that the current generation no longer contains.
// Needs the listings + offers steps in the same run (otherwise the "seen" sets would be empty) and --force so they run.
if (PRUNE) {
  if (!['listings', 'offers'].every((x) => ONLY.includes(x)) || !FORCE) throw new Error('--prune needs the listings and offers steps and --force');
  const tagged = { datasetTag: TAG, isSynthetic: true };
  const plan = [
    [M.MenuListing, { recordId: 1 }, (d) => seen.menu.has(d.recordId)],
    [M.PlatformListing, { restaurantId: 1, platformId: 1 }, (d) => seen.platform.has(d.restaurantId + '|' + d.platformId)],
    [M.Restaurant, { restaurantId: 1 }, (d) => seen.restaurants.has(d.restaurantId)],
    [M.Coupon, { platformId: 1, code: 1 }, (d) => seen.offers.has(d.platformId + '|' + d.code)],
  ];
  for (const [model, proj, keep] of plan) {
    const stale = (await model.find(tagged, proj).lean()).filter((d) => !keep(d)).map((d) => d._id);
    if (!DRY) for (let i = 0; i < stale.length; i += 5000) await model.deleteMany({ _id: { $in: stale.slice(i, i + 5000) }, ...tagged });
    log(`prune ${model.collection.name}: ${DRY ? 'would remove' : 'removed'} ${stale.length}`);
  }
}

// 5. stats: restaurants per city (for the location picker's coverage information)
await step('stats', [], async (c) => {
  const agg = await M.Restaurant.aggregate([{ $match: { cityId: { $ne: null }, available: { $ne: false }, disabled: { $ne: true } } }, { $group: { _id: '$cityId', n: { $sum: 1 } } }]);
  // original demo outlets carry only a city name: attribute them to the most populous GeoNames city of that name
  const byName = await M.Restaurant.aggregate([{ $match: { cityId: null, available: { $ne: false }, disabled: { $ne: true } } }, { $group: { _id: '$city', n: { $sum: 1 } } }]);
  for (const b of byName) {
    const city = b._id && (await M.GeoCity.findOne({ nameLower: String(b._id).toLowerCase() }).sort({ population: -1 }).lean());
    if (!city) continue;
    const hit = agg.find((a) => a._id === city.cityId);
    if (hit) hit.n += b.n; else agg.push({ _id: city.cityId, n: b.n });
  }
  if (!DRY) {
    await M.GeoCity.updateMany({ restaurants: { $gt: 0 } }, { $set: { restaurants: 0 } });
    for (let i = 0; i < agg.length; i += CHUNK) await M.GeoCity.bulkWrite(agg.slice(i, i + CHUNK).map((a) => ({ updateOne: { filter: { cityId: a._id }, update: { $set: { restaurants: a.n } } } })));
  }
  c.citiesWithRestaurants = agg.length;
});

const counts = {};
for (const [k, m] of Object.entries({ geostates: M.GeoState, geodistricts: M.GeoDistrict, geocities: M.GeoCity, localities: M.Locality, dishes: M.Dish, restaurants: M.Restaurant, platformlistings: M.PlatformListing, menulistings: M.MenuListing, coupons: M.Coupon })) counts[k] = await m.estimatedDocumentCount();
log('collection counts', JSON.stringify(counts));
const st = await mongoose.connection.db.stats();
log(`database size: data ${(st.dataSize / 1048576).toFixed(1)} MB, storage ${(st.storageSize / 1048576).toFixed(1)} MB, indexes ${(st.indexSize / 1048576).toFixed(1)} MB`);
await mongoose.disconnect();
