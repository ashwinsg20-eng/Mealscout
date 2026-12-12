// Dev helper: runs a local MongoDB on 127.0.0.1:27017 without installing MongoDB.
// Data persists in backend/.local-mongo-data. Stop with Ctrl+C.
import { MongoMemoryServer } from 'mongodb-memory-server';
import { mkdirSync } from 'node:fs';

const dbPath = new URL('./.local-mongo-data/', import.meta.url);
mkdirSync(dbPath, { recursive: true });

// Pinned: .local-mongo-data was written by mongod 7.0, which newer default binaries (8.x) cannot open directly.
// Override with MONGOMS_VERSION after migrating or deleting the data folder.
const server = await MongoMemoryServer.create({
  binary: { version: process.env.MONGOMS_VERSION || '7.0.24' },
  instance: { port: 27017, ip: '127.0.0.1', dbPath: decodeURIComponent(dbPath.pathname.replace(/^\/([A-Za-z]:)/, '$1')), storageEngine: 'wiredTiger' },
});
console.log('Local MongoDB running at', server.getUri());
const stop = async () => { await server.stop({ doCleanup: false }); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
setInterval(() => {}, 1 << 30);
