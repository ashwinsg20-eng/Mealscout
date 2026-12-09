// Backup / restore every collection of the MealScout database as Extended JSON lines (no mongodump needed).
//
//   node scripts/dataset/backup_db.mjs                     → backups/<timestamp>/<collection>.jsonl + manifest.json
//   node scripts/dataset/backup_db.mjs --restore <dir>     → restores ONLY collections that are currently empty
//                                                            (never overwrites; add --force to replace a collection)
//
// Reads MONGODB_URI from backend/.env. Backups contain user accounts and history: keep them private
// (backups/ is git-ignored) and delete old ones you no longer need.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, readFileSync, readdirSync, createWriteStream, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const req = createRequire(join(root, 'backend', 'package.json'));
const mongoose = req('mongoose');
const { EJSON } = req('bson');
req('dotenv').config({ path: join(root, 'backend', '.env') });

const uri = process.env.MONGODB_URI;
if (!uri) throw new Error('MONGODB_URI missing in backend/.env');
const args = process.argv.slice(2);
await mongoose.connect(uri);
const db = mongoose.connection.db;

if (args[0] === '--restore') {
  const dir = resolve(args[1] || '');
  if (!existsSync(join(dir, 'manifest.json'))) throw new Error('Not a backup folder: ' + dir);
  const force = args.includes('--force');
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.jsonl'))) {
    const name = f.replace(/\.jsonl$/, '');
    const coll = db.collection(name);
    const existing = await coll.estimatedDocumentCount();
    if (existing && !force) {
      console.log(`skip ${name}: has ${existing} documents (use --force to replace)`);
      continue;
    }
    if (existing && force) await coll.deleteMany({});
    const docs = readFileSync(join(dir, f), 'utf8').split('\n').filter(Boolean).map((l) => EJSON.parse(l, { relaxed: false }));
    for (let i = 0; i < docs.length; i += 5000) await coll.insertMany(docs.slice(i, i + 5000), { ordered: false });
    console.log(`restored ${name}: ${docs.length}`);
  }
} else {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const dir = join(root, 'backups', stamp);
  mkdirSync(dir, { recursive: true });
  const manifest = { createdAt: new Date().toISOString(), database: db.databaseName, collections: {} };
  for (const { name } of await db.listCollections({}, { nameOnly: true }).toArray()) {
    if (name.startsWith('system.')) continue;
    const out = createWriteStream(join(dir, `${name}.jsonl`));
    let n = 0;
    for await (const doc of db.collection(name).find({})) {
      if (!out.write(EJSON.stringify(doc, { relaxed: false }) + '\n')) await new Promise((r) => out.once('drain', r));
      n++;
    }
    await new Promise((r) => out.end(r));
    manifest.collections[name] = n;
  }
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  console.log('Backup written to', dir);
  console.log(manifest.collections);
}
await mongoose.disconnect();
