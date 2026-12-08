import http from 'node:http';
import { newDb } from 'pg-mem';
import { createApp } from '../src/app.js';
import { runMigrations } from '../src/db/migrate.js';

/**
 * Create an isolated in-memory PostgreSQL test server with real SQL migrations applied.
 */
export async function createTestHarness({
  configOverrides = {},
  llmCall,
  clientFactory,
  skipDb = false,
} = {}) {
  let pool = null;
  if (!skipDb) {
    const mem = newDb();
    const { Pool } = mem.adapters.createPg();
    pool = new Pool();
  }

  const { app, db } = createApp({
    configOverrides: {
      NODE_ENV: 'test',
      LLM_PROVIDER: 'gemini',
      GEMINI_MODEL: 'gemini-2.5-flash',
      GEMINI_API_KEY: 'test-only-stub-key',
      MOCK_MODE: 'false',
      COOKIE_SAME_SITE: '',
      AUTH_RATE_LIMIT_MAX: '100',
      ...configOverrides,
    },
    pool,
    llmCall,
    clientFactory,
  });

  if (!skipDb) {
    await runMigrations(db);
  }

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  return {
    baseUrl,
    db,
    async close() {
      await new Promise((r) => server.close(r));
      await db.close();
    },
  };
}

/**
 * Lightweight cookie-jar HTTP client for integration tests.
 */
export function createClient(baseUrl) {
  let sessionCookie = '';
  let csrfToken = '';

  function extractCookies(res) {
    const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    for (const raw of setCookies) {
      const pair = raw.split(';')[0];
      if (pair.startsWith('br_session=')) {
        const val = pair.slice('br_session='.length);
        sessionCookie = val ? pair : '';
      }
    }
  }

  async function request(method, path, body = undefined, { headers = {}, rawBody = null, omitCsrf = false } = {}) {
    const reqHeaders = { ...headers };
    if (sessionCookie) reqHeaders.Cookie = sessionCookie;
    if (csrfToken && !omitCsrf && ['POST', 'PATCH', 'PUT', 'DELETE'].includes(method)) {
      reqHeaders['X-CSRF-Token'] = csrfToken;
    }
    if (body !== undefined || rawBody !== null) {
      reqHeaders['Content-Type'] = reqHeaders['Content-Type'] || 'application/json';
    }

    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: reqHeaders,
      body: rawBody !== null ? rawBody : body !== undefined ? JSON.stringify(body) : undefined,
    });
    extractCookies(res);

    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }
    if (data && typeof data === 'object' && typeof data.csrfToken === 'string') {
      csrfToken = data.csrfToken;
    }
    if (path === '/api/auth/logout' && res.ok) {
      csrfToken = '';
    }
    return { status: res.status, headers: res.headers, data };
  }

  return {
    get: (path, opts) => request('GET', path, undefined, opts),
    post: (path, body, opts) => request('POST', path, body, opts),
    patch: (path, body, opts) => request('PATCH', path, body, opts),
    del: (path, opts) => request('DELETE', path, undefined, opts),
    getSessionCookie: () => sessionCookie,
    getCsrfToken: () => csrfToken,
  };
}

export async function registerAndLogin(client, user = {}) {
  const email = user.email || `user_${Math.random().toString(36).slice(2, 8)}@example.com`;
  const res = await client.post('/api/auth/register', {
    name: user.name || 'Test User',
    role: user.role || 'Freelancer',
    email,
    password: user.password || 'StrongPass123!',
  });
  return { ...res, email };
}
