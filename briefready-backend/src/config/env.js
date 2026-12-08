import dotenv from 'dotenv';

dotenv.config();

const PLACEHOLDER_RE = /^(your_|replace_|changeme|placeholder|example|xxx|<)/i;
const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';

function cleanSecret(val) {
  const s = String(val || '').trim();
  if (!s || PLACEHOLDER_RE.test(s)) return '';
  return s;
}

/**
 * Resolve runtime configuration from environment variables (or test overrides).
 * Uses Google Gemini via `process.env.GEMINI_API_KEY` and `process.env.GEMINI_MODEL`.
 * Never logs or returns secret values in public diagnostics.
 */
export function getConfig(overrides = {}) {
  const env = { ...process.env, ...overrides };
  const nodeEnv = (env.NODE_ENV || 'development').trim().toLowerCase();
  const isProd = nodeEnv === 'production';

  const provider = (env.LLM_PROVIDER || 'gemini').trim().toLowerCase();
  const apiKey = cleanSecret(env.GEMINI_API_KEY) || cleanSecret(env.LLM_API_KEY);
  const hasApiKey = Boolean(apiKey);
  const model = (env.GEMINI_MODEL || env.LLM_MODEL || DEFAULT_GEMINI_MODEL).trim();
  const timeoutMs = Math.max(3000, Number(env.LLM_TIMEOUT_MS) || 35000);
  const port = Number(env.PORT) || 5000;

  // Mock mode fallback when no Gemini key is configured in non-production, unless MOCK_MODE=false.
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
  const cookieSameSiteRaw = String(env.COOKIE_SAME_SITE || '').trim().toLowerCase();
  const cookieSameSite = ['lax', 'strict', 'none'].includes(cookieSameSiteRaw)
    ? cookieSameSiteRaw
    : isProd
      ? 'none'
      : 'lax';

  const authRateLimitMax = Math.max(3, Number(env.AUTH_RATE_LIMIT_MAX) || 15);
  const authRateLimitWindowMs = Math.max(1000, Number(env.AUTH_RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000);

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
    cookieSameSite,
    authRateLimitMax,
    authRateLimitWindowMs,
  };
}
