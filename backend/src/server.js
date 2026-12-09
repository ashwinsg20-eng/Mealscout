import { env } from './config/env.js';
import { connectDB, disconnectDB } from './config/db.js';
import { createApp } from './app.js';
import { loadCatalog } from './services/catalogService.js';
import { startJobs } from './jobs/scheduler.js';

async function main() {
  await connectDB(env.MONGODB_URI);
  const n = await loadCatalog();
  console.log(`📚 Dish catalogue loaded: ${n} dishes${n ? '' : ' (run "npm run seed" to load the demo dataset)'}`);
  const app = createApp();
  const server = app.listen(env.PORT, () => console.log(`🚀 MealScout API on http://localhost:${env.PORT}/api  (data mode: ${env.DATA_MODE})`));
  const stopJobs = env.jobsEnabled ? startJobs() : () => {};
  const shutdown = async (sig) => {
    console.log(`${sig} received, shutting down…`);
    stopJobs();
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((e) => {
  console.error('❌ Failed to start:', e.message);
  if (/ECONNREFUSED|querySrv|Server selection timed out/i.test(e.message)) console.error('   Is MongoDB running? Check MONGODB_URI in backend/.env');
  process.exit(1);
});
