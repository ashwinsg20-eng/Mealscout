// Load an exported dataset bundle (export_dataset.py → datasets/india/export/<mode>/<set>/mongo/*.jsonl) into a
// STANDALONE MongoDB database, one collection per file, e.g. synthetic_food_listings, verified_locations.
// This is for analysis / sharing the bundle; the app itself is seeded by seed_india.mjs and refresh_dataset.mjs.
//
//   node scripts/dataset/import_bundle.mjs --mode medium [--db mealscout_dataset] [--sets verified,reference,synthetic] [--drop]
//
// Uses MONGODB_URI's host from backend/.env but always a separate database (default mealscout_dataset), and refuses
// to write into the app database. Without --drop, documents are upserted by _id. Equivalent with MongoDB tools:
//   mongoimport --db mealscout_dataset --collection synthetic_food_listings --file .../synthetic/mongo/food_listings.jsonl --mode upsert
import { createRequire } from 'node:module';
import { createReadStream, existsSync, readdirSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const req = createRequire(join(root, 'backend', 'package.json'));
const mongoose = req('mongoose');
req('dotenv').config({ path: join(root, 'backend', '.env') });

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const MODE = opt('--mode', 'medium');
const DB = opt('--db', 'mealscout_dataset');
const SETS = opt('--sets', 'verified,reference,synthetic').split(',');
const DROP = args.includes('--drop');
const base = join(root, 'datasets', 'india', 'export', MODE);
if (!existsSync(base)) throw new Error(`no export at ${base}; run export_dataset.py --mode ${MODE}`);

const appDb = new URL(process.env.MONGODB_URI.replace(/^mongodb(\+srv)?:/, 'http:')).pathname.replace('/', '') || 'test';
if (DB === appDb) throw new Error(`refusing to import into the app database "${appDb}"; pick another --db`);
const revive = (_k, v) => (v && typeof v === 'object' && Object.keys(v).length === 1 && typeof v.$date === 'string' ? new Date(v.$date) : v);

await mongoose.connect(process.env.MONGODB_URI, { dbName: DB });
const db = mongoose.connection.db;
try {
  for (const set of SETS) {
    const dir = join(base, set, 'mongo');
    if (!existsSync(dir)) continue;
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.jsonl'))) {
      const name = `${set}_${file.replace(/\.jsonl$/, '')}`;
      const col = db.collection(name);
      if (DROP) await col.deleteMany({});
      let ops = [], n = 0;
      const flush = async () => { if (ops.length) { await col.bulkWrite(ops.splice(0), { ordered: false }); } };
      for await (const line of createInterface({ input: createReadStream(join(dir, file)), crlfDelay: Infinity })) {
        if (!line.trim()) continue;
        const doc = JSON.parse(line, revive);
        ops.push({ replaceOne: { filter: { _id: doc._id }, replacement: doc, upsert: true } });
        n++;
        if (ops.length >= 2000) await flush();
      }
      await flush();
      console.log(`${DB}.${name}: ${n} documents`);
    }
  }
} finally {
  await mongoose.disconnect();
}
