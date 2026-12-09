import { env } from '../config/env.js';
import { dbReady } from '../config/db.js';
import { aiHealth } from '../services/aiClient.js';

export function health(_req, res) {
  res.json({ status: 'ok', service: 'mealscout-api', time: new Date().toISOString(), dataMode: env.DATA_MODE });
}

export async function ready(_req, res) {
  const db = dbReady();
  const ai = await aiHealth();
  res.status(db ? 200 : 503).json({ ready: db, database: db ? 'up' : 'down', aiService: ai.ok ? 'up' : 'down (deterministic fallback active)', embeddingModel: ai.model || null });
}
