// Modular dataset update for MealScout: load verified feeds, retire what disappeared, expire offers, report freshness.
//
//   node scripts/dataset/refresh_dataset.mjs                      maintenance + status (the default)
//   node scripts/dataset/refresh_dataset.mjs --feed datasets/verified/<feed-id> [--dry-run]
//                                                                  load a feed cleaned by import_feed.py
//   node scripts/dataset/refresh_dataset.mjs --maintenance [--stale-days 30]
//   node scripts/dataset/refresh_dataset.mjs --status              last successful run of every import / refresh step
//   node scripts/dataset/refresh_dataset.mjs --remove-feed <id>    delete ONLY the records tagged feed:<id> (e.g. a licence ended)
//
// A feed load (all writes are upserts keyed by stable ids; nothing is deleted):
//   1. restaurants, platform listings, menu listings and offers from the feed folder are upserted with the feed's
//      datasetTag (feed:<id>), dataType (licensed / curated / user_provided / live) and verificationStatus 'verified'.
//      Records that belong to the synthetic dataset or to users are never matched by these ids (VF- prefix).
//   2. menu listings and offers carrying this feed's tag but absent from the new snapshot are switched off
//      (available:false / status 'retired'): the platform no longer lists them.
//   3. restaurant counts of the affected GeoNames cities are recomputed (new locations become searchable).
//   4. the run is logged in datasetimports (step 'feed', with the input checksum) - see --status.
// Maintenance (also run daily by the backend scheduler): expire past-due offers; switch off REAL prices older than
// --stale-days (simulated demo data is never touched).
//
// Adding a platform or an authorised API later: write an adapter that produces the same flat CSV
// (datasets/metadata/verified_listing_template.csv), run import_feed.py on it, then this script. No code here changes.
import { createRequire } from 'node:module';
import { createReadStream, existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createInterface } from 'node:readline';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const req = createRequire(join(root, 'backend', 'package.json'));
const mongoose = req('mongoose');
req('dotenv').config({ path: join(root, 'backend', '.env') });
const M = await import(pathToFileURL(join(root, 'backend', 'src', 'models', 'catalog.js')).href);
const maint = await import(pathToFileURL(join(root, 'backend', 'src', 'services', 'datasetMaintenance.js')).href);

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const FEED = opt('--feed');
const REMOVE = opt('--remove-feed');
const DRY = args.includes('--dry-run');
const STALE = Number(opt('--stale-days', process.env.DATASET_STALE_DAYS || 30));
const doMaint = args.includes('--maintenance') || (!FEED && !REMOVE && !args.includes('--status'));
const doStatus = args.includes('--status') || (!FEED && !REMOVE && !args.includes('--maintenance'));
const CHUNK = 1000;
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

async function* jsonl(file) {
  if (!existsSync(file)) return;
  for await (const line of createInterface({ input: createReadStream(file), crlfDelay: Infinity })) if (line.trim()) yield JSON.parse(line);
}
async function bulk(model, ops, counts) {
  if (!ops.length) return;
  const batch = ops.splice(0);
  if (DRY) { counts.wouldWrite += batch.length; return; }
  const r = await model.bulkWrite(batch, { ordered: false });
  counts.upserted += r.upsertedCount; counts.modified += r.modifiedCount;
}
const dates = (o, keys) => { for (const k of keys) if (o[k]) o[k] = new Date(o[k]); return o; };

async function loadFeed(dir) {
  const folder = resolve(root, dir);
  const report = JSON.parse(readFileSync(join(folder, 'report.json'), 'utf8'));
  const tag = report.datasetTag;
  if (!/^feed:[a-z0-9-]+$/.test(tag)) throw new Error(`unexpected datasetTag ${tag}`);
  const files = ['restaurants.jsonl', 'platform_listings.jsonl', 'menu_listings.jsonl', 'coupons.jsonl'].map((f) => join(folder, f)).filter(existsSync);
  const h = createHash('sha256'); for (const f of files) h.update(readFileSync(f));
  const checksum = h.digest('hex').slice(0, 16);
  log(`feed ${tag} (${report.source}; licence: ${report.license}) ${DRY ? '[dry run]' : ''}`);

  const run = DRY ? (_step, fn) => fn() : maint.recordRun; // a dry run is not logged as a refresh
  return run('feed', async () => {
    const counts = { upserted: 0, modified: 0, wouldWrite: 0, checksum, retiredListings: 0, retiredOffers: 0, cities: 0 };
    const guard = (r, idKey) => {
      if (!String(r[idKey]).startsWith('VF-') && idKey !== 'code') throw new Error(`refusing ${idKey} ${r[idKey]} without the VF- prefix`);
      if (r.isSynthetic || r.dataType === 'simulated') throw new Error(`refusing synthetic record ${r[idKey]} in a verified feed`);
    };
    let ops = [];
    const cityIds = new Set();
    for await (const r of jsonl(join(folder, 'restaurants.jsonl'))) {
      guard(r, 'restaurantId');
      if (r.cityId) cityIds.add(r.cityId);
      ops.push({ updateOne: { filter: { restaurantId: r.restaurantId }, update: { $set: r }, upsert: true } });
      if (ops.length >= CHUNK) await bulk(M.Restaurant, ops, counts);
    }
    await bulk(M.Restaurant, ops, counts);
    for await (const p of jsonl(join(folder, 'platform_listings.jsonl'))) {
      guard(p, 'restaurantId');
      ops.push({ updateOne: { filter: { restaurantId: p.restaurantId, platformId: p.platformId }, update: { $set: dates(p, ['collectedAt']) }, upsert: true } });
      if (ops.length >= CHUNK) await bulk(M.PlatformListing, ops, counts);
    }
    await bulk(M.PlatformListing, ops, counts);
    const seen = [];
    for await (const m of jsonl(join(folder, 'menu_listings.jsonl'))) {
      guard(m, 'recordId');
      seen.push(m.recordId);
      ops.push({ updateOne: { filter: { recordId: m.recordId }, update: { $set: dates(m, ['collectedAt']), $unset: { staleSince: '' } }, upsert: true } });
      if (ops.length >= CHUNK) await bulk(M.MenuListing, ops, counts);
    }
    await bulk(M.MenuListing, ops, counts);
    const codes = [];
    for await (const c of jsonl(join(folder, 'coupons.jsonl'))) {
      guard(c, 'code');
      codes.push(`${c.platformId}:${c.code}`);
      // never overwrite a coupon that belongs to another dataset (demo, admin-entered) with the same code
      const clash = await M.Coupon.findOne({ platformId: c.platformId, code: c.code, datasetTag: { $ne: tag } }).lean();
      if (clash) { counts.couponClashes = (counts.couponClashes || 0) + 1; continue; }
      ops.push({ updateOne: { filter: { platformId: c.platformId, code: c.code }, update: { $set: dates(c, ['startsAt', 'expiresAt']) }, upsert: true } });
    }
    await bulk(M.Coupon, ops, counts);
    if (!DRY) {
      const gone = await M.MenuListing.updateMany({ datasetTag: tag, recordId: { $nin: seen }, available: true }, { $set: { available: false } });
      counts.retiredListings = gone.modifiedCount;
      const all = await M.Coupon.find({ datasetTag: tag }, { platformId: 1, code: 1 }).lean();
      const stale = all.filter((c) => !codes.includes(`${c.platformId}:${c.code}`)).map((c) => c._id);
      if (stale.length) counts.retiredOffers = (await M.Coupon.updateMany({ _id: { $in: stale }, status: 'active' }, { $set: { status: 'retired' } })).modifiedCount;
      for (const cityId of cityIds) {
        const n = await M.Restaurant.countDocuments({ cityId, available: { $ne: false }, disabled: { $ne: true } });
        await M.GeoCity.updateOne({ cityId }, { $set: { restaurants: n } });
      }
      counts.cities = cityIds.size;
    }
    return counts;
  }, { datasetTag: tag });
}

await mongoose.connect(process.env.MONGODB_URI);
try {
  if (REMOVE) {
    if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(REMOVE)) throw new Error('--remove-feed takes a feed id such as acme-2026-12');
    const filter = { datasetTag: `feed:${REMOVE}` };
    const out = {};
    const cityIds = await M.Restaurant.distinct('cityId', filter);
    for (const [name, model] of Object.entries({ restaurants: M.Restaurant, platformListings: M.PlatformListing, menuListings: M.MenuListing, coupons: M.Coupon })) {
      out[name] = DRY ? await model.countDocuments(filter) : (await model.deleteMany(filter)).deletedCount;
    }
    if (!DRY) {
      for (const cityId of cityIds.filter(Boolean)) {
        const n = await M.Restaurant.countDocuments({ cityId, available: { $ne: false }, disabled: { $ne: true } });
        await M.GeoCity.updateOne({ cityId }, { $set: { restaurants: n } });
      }
      out.citiesRecounted = cityIds.filter(Boolean).length;
    }
    log(`${DRY ? 'would remove' : 'removed'} feed:${REMOVE}`, JSON.stringify(out));
  }
  if (FEED) log('feed loaded', JSON.stringify(await loadFeed(FEED)));
  if (doMaint) log('maintenance', JSON.stringify(DRY ? { skipped: 'dry run' } : await maint.runMaintenance({ maxAgeDays: STALE })));
  if (doStatus) {
    const runs = await maint.lastSuccessfulRuns();
    console.log('\nLast successful run per dataset step:');
    for (const r of runs) console.log(`  ${r.finishedAt?.toISOString().slice(0, 19).replace('T', ' ')}  ${r._id.datasetTag.padEnd(22)} ${r._id.step.padEnd(22)} ${JSON.stringify(r.counts).slice(0, 110)}`);
    const counts = await Promise.all([
      M.MenuListing.countDocuments({ dataType: 'simulated' }), M.MenuListing.countDocuments({ dataType: { $ne: 'simulated' } }),
      M.MenuListing.countDocuments({ dataType: { $ne: 'simulated' }, available: true }), M.Coupon.countDocuments({ status: 'active' }),
      M.Coupon.countDocuments({ status: 'expired' }),
    ]);
    console.log(`\nmenu listings: ${counts[0]} simulated, ${counts[1]} verified/real (${counts[2]} available) · offers: ${counts[3]} active, ${counts[4]} expired`);
  }
} finally {
  await mongoose.disconnect();
}
