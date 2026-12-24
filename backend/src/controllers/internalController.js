// Server-to-server endpoints for hosted deployments: the AI service pulls the dish catalogue after a cold start,
// and Vercel Cron runs the scheduled jobs (a serverless API has no long-running process for node-cron).
// Each is off unless its secret is configured, and compares secrets in constant time.
import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { getCatalog } from '../services/catalogService.js';
import { aiCatalogItems } from '../services/aiClient.js';
import { evaluateAlerts } from '../services/alertService.js';
import { runMaintenance } from '../services/datasetMaintenance.js';
import { notFound } from '../utils/http.js';

const same = (a, b) => {
  const x = Buffer.from(String(a || ''));
  const y = Buffer.from(String(b || ''));
  return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
};
// 404 (not 401/403) when the secret is missing or wrong, so the endpoints don't advertise themselves.
const guard = (ok) => {
  if (!ok) throw notFound('Not found');
};

export async function aiCatalog(req, res) {
  guard(env.AI_SHARED_SECRET && same(req.get('x-ai-secret'), env.AI_SHARED_SECRET));
  res.set('Cache-Control', 'no-store').json({ items: aiCatalogItems(await getCatalog()) });
}

const cronOk = (req) => env.CRON_SECRET && same(req.get('authorization'), `Bearer ${env.CRON_SECRET}`);

export async function cronAlerts(req, res) {
  guard(cronOk(req));
  res.json(await evaluateAlerts());
}

export async function cronMaintenance(req, res) {
  guard(cronOk(req));
  res.json(await runMaintenance({ maxAgeDays: env.DATASET_STALE_DAYS }));
}
