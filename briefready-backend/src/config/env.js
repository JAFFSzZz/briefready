import dotenv from 'dotenv';

dotenv.config();

const PLACEHOLDER_RE = /^(your_|replace_|changeme|placeholder|example|xxx|<)/i;

const DEFAULT_MODELS = {
  openai: 'gpt-4o-mini',
  'openai-compatible': 'gpt-4o-mini',
  gemini: 'gemini-2.5-flash',
  anthropic: 'claude-3-5-sonnet-latest',
};

function cleanSecret(val) {
  const s = String(val || '').trim();
  if (!s || PLACEHOLDER_RE.test(s)) return '';
  return s;
}

/**
 * Resolve runtime configuration from environment variables (or test overrides).
 * Never logs or returns secret values in public diagnostics.
 */
export function getConfig(overrides = {}) {
  const env = { ...process.env, ...overrides };
  const nodeEnv = (env.NODE_ENV || 'development').trim().toLowerCase();
  const isProd = nodeEnv === 'production';

  const provider = (env.LLM_PROVIDER || 'openai').trim().toLowerCase();
  const providerKeyMap = {
    openai: env.OPENAI_API_KEY,
    'openai-compatible': env.OPENAI_API_KEY,
    gemini: env.GEMINI_API_KEY,
    anthropic: env.ANTHROPIC_API_KEY,
  };

  const apiKey = cleanSecret(env.LLM_API_KEY) || cleanSecret(providerKeyMap[provider]);
  const model = (env.LLM_MODEL || DEFAULT_MODELS[provider] || DEFAULT_MODELS.openai).trim();
  const baseUrl = (env.LLM_BASE_URL || '').trim().replace(/\/$/, '');
  const timeoutMs = Math.max(3000, Number(env.LLM_TIMEOUT_MS) || 35000);
  const port = Number(env.PORT) || 5000;

  // Mock mode is strictly forbidden in production to prevent silent fake AI responses.
  const rawMock = String(env.MOCK_MODE || 'false').trim().toLowerCase() === 'true';
  const mockMode = !isProd && rawMock;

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
    baseUrl,
    apiKey,
    hasApiKey: Boolean(apiKey),
    timeoutMs,
    mockMode,
    rawMockRequested: rawMock,
    databaseUrl,
    hasDatabase: Boolean(databaseUrl),
    databaseSsl,
    sessionTtlHours,
    cookieSameSite,
    authRateLimitMax,
    authRateLimitWindowMs,
  };
}
