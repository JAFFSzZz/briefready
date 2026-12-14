import dotenv from 'dotenv';

dotenv.config();

const PLACEHOLDER_RE = /^(your_|replace_|changeme|placeholder|example|xxx|<)/i;
const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-20b';

function cleanSecret(val) {
  const s = String(val || '').trim();
  if (!s || PLACEHOLDER_RE.test(s)) return '';
  return s;
}

/**
 * Resolve runtime configuration from environment variables (or test overrides).
 * Uses Groq via `process.env.GROQ_API_KEY` and `process.env.GROQ_MODEL`.
 * Never logs or returns secret values in public diagnostics.
 */
export function getConfig(overrides = {}) {
  const env = { ...process.env, ...overrides };
  const nodeEnv = (env.NODE_ENV || 'development').trim().toLowerCase();
  const isProd = nodeEnv === 'production';

  const provider = (env.LLM_PROVIDER || 'groq').trim().toLowerCase();
  const apiKey = cleanSecret(env.GROQ_API_KEY);
  const hasApiKey = Boolean(apiKey);
  const model = (env.GROQ_MODEL || DEFAULT_GROQ_MODEL).trim();
  const timeoutMs = Math.max(3000, Number(env.LLM_TIMEOUT_MS) || 35000);
  const port = Number(env.PORT) || 5000;

  // Mock mode fallback when no Groq key is configured in non-production, unless MOCK_MODE=false.
  // Production never silently replaces real AI with mock output.
  const rawMockStr = String(env.MOCK_MODE ?? 'auto').trim().toLowerCase();
  const rawMockRequested = rawMockStr === 'true';
  const mockMode =
    !isProd && (rawMockStr === 'true' || (rawMockStr === 'auto' && !hasApiKey));

  const corsOrigins = String(env.CORS_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  const databaseUrl = cleanSecret(env.DATABASE_URL);
  const rawSsl = String(env.DATABASE_SSL || 'auto').trim().toLowerCase();
  const isRemoteSslHost = /\.(?:render\.com|supabase\.(?:com|co))(?:[:/]|$)/i.test(databaseUrl);
  const databaseSsl =
    rawSsl === 'true'
      ? true
      : rawSsl === 'false'
        ? false
        : isRemoteSslHost || /sslmode=require|ssl=true/i.test(databaseUrl);

  const sessionTtlHours = Math.max(1, Number(env.SESSION_TTL_HOURS) || 24 * 7);
  const demoSessionTtlHours = Math.max(0.05, Number(env.DEMO_SESSION_TTL_HOURS) || 2);
  const cookieSameSiteRaw = String(env.COOKIE_SAME_SITE || '').trim().toLowerCase();
  const cookieSameSite = ['lax', 'strict', 'none'].includes(cookieSameSiteRaw)
    ? cookieSameSiteRaw
    : isProd
      ? 'none'
      : '';

  const authRateLimitMax = Math.max(3, Number(env.AUTH_RATE_LIMIT_MAX) || 15);
  const authRateLimitWindowMs = Math.max(1000, Number(env.AUTH_RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000);
  const demoRateLimitMax = Math.max(3, Number(env.DEMO_RATE_LIMIT_MAX) || 20);
  const demoRateLimitWindowMs = Math.max(1000, Number(env.DEMO_RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000);
  const demoAiRateLimitMax = Math.max(2, Number(env.DEMO_AI_RATE_LIMIT_MAX) || 15);
  const demoAiRateLimitWindowMs = Math.max(1000, Number(env.DEMO_AI_RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000);
  const demoResetRateLimitMax = Math.max(2, Number(env.DEMO_RESET_RATE_LIMIT_MAX) || 10);

  return {
    nodeEnv,
    isProd,
    port,
    corsOrigins,
    provider,
    model,
    apiKey,
    hasApiKey,
    timeoutMs,
    mockMode,
    rawMockRequested,
    databaseUrl,
    hasDatabase: Boolean(databaseUrl),
    databaseSsl,
    sessionTtlHours,
    demoSessionTtlHours,
    cookieSameSite,
    authRateLimitMax,
    authRateLimitWindowMs,
    demoRateLimitMax,
    demoRateLimitWindowMs,
    demoAiRateLimitMax,
    demoAiRateLimitWindowMs,
    demoResetRateLimitMax,
  };
}
