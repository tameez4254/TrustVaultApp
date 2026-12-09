const { z } = require('zod');
const dotenv = require('dotenv');
const path = require('path');

// Load .env from backend root if present (never overrides already-set env vars)
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  FRONTEND_URL: z.string().default('http://localhost:5173'),
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  CROSS_SITE_COOKIES: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),

  SESSION_SECRET: z.string().optional(),
  SESSION_MAX_AGE_MS: z.coerce.number().int().positive().default(24 * 60 * 60 * 1000),

  DATABASE_URL: z.string().optional(),
  DATABASE_SSL: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
  TEST_DATABASE_URL: z.string().optional(),

  SUPABASE_URL: z.string().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
  SUPABASE_STORAGE_BUCKET: z.string().default('trustvault-documents'),
});

function loadConfig() {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
    process.exit(1);
  }

  const cfg = parsed.data;

  // Enforce strict secrets & infrastructure requirements in production
  if (cfg.NODE_ENV === 'production') {
    const missing = [];
    if (!cfg.SESSION_SECRET || cfg.SESSION_SECRET.length < 32) {
      missing.push('SESSION_SECRET (must be at least 32 characters)');
    }
    if (!cfg.DATABASE_URL) missing.push('DATABASE_URL');
    if (!cfg.SUPABASE_URL) missing.push('SUPABASE_URL');
    if (!cfg.SUPABASE_SERVICE_ROLE_KEY) missing.push('SUPABASE_SERVICE_ROLE_KEY');
    if (!cfg.SUPABASE_STORAGE_BUCKET) missing.push('SUPABASE_STORAGE_BUCKET');
    if (!cfg.FRONTEND_URL) missing.push('FRONTEND_URL');

    if (missing.length > 0) {
      throw new Error(`Missing required production environment variables: ${missing.join(', ')}`);
    }
  } else {
    // Provide safe ephemeral secret ONLY for non-production local/test runs
    if (!cfg.SESSION_SECRET) {
      if (cfg.NODE_ENV === 'test') {
        cfg.SESSION_SECRET = 'test-only-ephemeral-session-secret-32chars!';
      } else {
        throw new Error('SESSION_SECRET must be set in .env for development.');
      }
    }
  }

  // Parse comma-separated CORS allowlist and strip any trailing slashes
  cfg.ALLOWED_ORIGINS = cfg.FRONTEND_URL.split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  return cfg;
}

module.exports = { loadConfig };
