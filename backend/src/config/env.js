import dotenv from 'dotenv';
dotenv.config({ quiet: true });
import { z } from 'zod';

// Listed as "Free of charge" on https://ai.google.dev/gemini-api/docs/pricing (checked December 2026)
const FREE_GEMINI_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-2.5-flash-lite', 'gemini-3.6-flash', 'gemini-3.8-flash'];

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(5000),
  MONGODB_URI: z.string().min(1).default('mongodb://127.0.0.1:27017/mealscout'),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  DATA_ENCRYPTION_KEY: z.string().min(32, 'DATA_ENCRYPTION_KEY must be at least 32 characters'),
  FRONTEND_ORIGINS: z.string().default('http://localhost:5173'),
  APP_URL: z.string().default('http://localhost:5173'),
  AI_SERVICE_URL: z.string().default('http://127.0.0.1:8000'),
  AI_SERVICE_TIMEOUT_MS: z.coerce.number().int().default(2500),
  // Health probe timeout. Raise it (e.g. 10000) where the AI service has cold starts, such as a serverless function.
  AI_HEALTH_TIMEOUT_MS: z.coerce.number().int().min(500).max(30000).default(1500),
  // Shared secret the API sends to the AI service (header x-ai-secret). Required when the AI service is reachable from
  // the internet (e.g. both on Vercel); empty for a local AI service bound to localhost.
  AI_SHARED_SECRET: z.string().optional().default(''),
  // Vercel Cron sends "Authorization: Bearer <CRON_SECRET>" to the scheduled-job endpoints. Empty = those endpoints are off.
  CRON_SECRET: z.string().optional().default(''),
  // real = only curated / licensed / user-provided / live data is served (production).
  // demo = also serves the simulated dataset, labelled as simulated everywhere, until verified data is available.
  DATA_MODE: z.enum(['demo', 'real']).default('real'),
  SMTP_HOST: z.string().optional().default(''),
  SMTP_PORT: z.coerce.number().int().default(587),
  SMTP_USER: z.string().optional().default(''),
  SMTP_PASS: z.string().optional().default(''),
  EMAIL_FROM: z.string().default('MealScout <no-reply@mealscout.local>'),
  GOOGLE_CLIENT_ID: z.string().optional().default(''),
  // YouTube Data API v3 key (server-side only; never sent to the browser). Empty = curated links + search fallback.
  YOUTUBE_API_KEY: z.string().optional().default(''),
  ENABLE_JOBS: z.string().default('true'),
  // Real (non-simulated) prices older than this many days are switched off by the daily dataset maintenance job
  DATASET_STALE_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  // AI assistant (Google Gemini, free tier). The key stays on the server. Only models with a free tier are accepted, so a
  // typo cannot select a paid one. Zero cost also requires that billing is never linked to the key's Google project.
  GEMINI_API_KEY: z.string().trim().optional().default(''),
  ASSISTANT_MODEL: z.enum(FREE_GEMINI_MODELS).default('gemini-3.5-flash-lite'),
  ASSISTANT_FALLBACK_MODEL: z.union([z.literal(''), z.enum(FREE_GEMINI_MODELS)]).default('gemini-3.1-flash-lite'), // has its own free quota
  ASSISTANT_THINKING: z.enum(['minimal', 'low', 'medium', 'high']).default('low'),
  ASSISTANT_DAILY_REQUESTS: z.coerce.number().int().min(1).max(100000).default(450), // app-wide, per model, per day
  ASSISTANT_TIMEOUT_MS: z.coerce.number().int().min(5000).max(300000).default(60000),
  ASSISTANT_MAX_TURNS: z.coerce.number().int().min(4).max(200).default(40), // user messages per conversation
  ASSISTANT_DAILY_MESSAGES: z.coerce.number().int().min(1).max(100000).default(40), // per signed-in user or guest
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('❌ Invalid environment configuration:');
  for (const issue of parsed.error.issues) console.error(`   - ${issue.path.join('.')}: ${issue.message}`);
  console.error('   Copy backend/.env.example to backend/.env and fill the values.');
  process.exit(1);
}

const e = parsed.data;
if (e.NODE_ENV === 'test') e.SMTP_HOST = ''; // automated tests never use the real mailbox in backend/.env
if (e.NODE_ENV === 'production' && /change-me/.test(e.JWT_ACCESS_SECRET + e.DATA_ENCRYPTION_KEY)) {
  console.error('❌ Refusing to start in production with placeholder secrets.');
  process.exit(1);
}
if (e.SMTP_HOST && e.NODE_ENV === 'production' && !/^https:\/\/(?!localhost|127\.)/.test(e.APP_URL)) {
  console.error('❌ APP_URL must be the public https address of the website: it is used in verification and password-reset links.');
  process.exit(1);
}
if (e.SMTP_HOST && e.SMTP_USER && !e.SMTP_PASS) console.warn('⚠️  SMTP_USER is set but SMTP_PASS is empty: emails will fail.');
if (!e.SMTP_HOST && e.NODE_ENV !== 'test') console.warn('⚠️  Email is not configured (SMTP_HOST is empty): new accounts are not verified and passwords cannot be reset by email.');
if (e.NODE_ENV === 'production' && e.DATA_MODE === 'demo') {
  console.warn('⚠️  DATA_MODE=demo in production: prices and offers are simulated and labelled as such. Switch to real once verified data is imported.');
}

export const env = {
  ...e,
  APP_URL: e.APP_URL.replace(/\/+$/, ''), // links are built as APP_URL + '/path'
  isProd: e.NODE_ENV === 'production',
  isTest: e.NODE_ENV === 'test',
  origins: e.FRONTEND_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean),
  jobsEnabled: e.ENABLE_JOBS !== 'false',
};
