import dotenv from 'dotenv';
dotenv.config({ quiet: true });
import { z } from 'zod';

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
  DATA_MODE: z.enum(['demo', 'real']).default('demo'),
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
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('❌ Invalid environment configuration:');
  for (const issue of parsed.error.issues) console.error(`   - ${issue.path.join('.')}: ${issue.message}`);
  console.error('   Copy backend/.env.example to backend/.env and fill the values.');
  process.exit(1);
}

const e = parsed.data;
if (e.NODE_ENV === 'production' && /change-me/.test(e.JWT_ACCESS_SECRET + e.DATA_ENCRYPTION_KEY)) {
  console.error('❌ Refusing to start in production with placeholder secrets.');
  process.exit(1);
}

export const env = {
  ...e,
  isProd: e.NODE_ENV === 'production',
  isTest: e.NODE_ENV === 'test',
  origins: e.FRONTEND_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean),
  jobsEnabled: e.ENABLE_JOBS !== 'false',
};
