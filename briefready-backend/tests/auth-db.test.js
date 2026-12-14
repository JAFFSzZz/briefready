import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient, createTestHarness, registerAndLogin } from './testHelper.js';

const MOCK_ANALYSIS_LLM = async () =>
  JSON.stringify({
    requirements: [
      {
        id: 'R1',
        key: 'deliverable',
        name: 'Deliverable type',
        value: 'Website',
        status: 'confirmed',
        scope: 'included',
        category: 'Deliverables',
        priority: 'high',
        explanation: 'Explicitly stated.',
        evidence: [{ messageId: 'msg_1', quote: 'website', start: 7, end: 14 }],
      },
      {
        id: 'R2',
        key: 'deadline',
        name: 'Deadline',
        value: '',
        status: 'missing',
        scope: 'pending',
        category: 'Deadline',
        priority: 'high',
        explanation: 'No date given.',
        question: 'When should it launch?',
        evidence: [],
      },
    ],
  });

const MOCK_REPLY_LLM = async () =>
  JSON.stringify({
    proposals: [
      {
        id: 'P1',
        type: 'Resolve',
        reqId: 'R2',
        reqName: 'Deadline',
        proposedValue: 'July 10, 2026',
        proposedStatus: 'confirmed',
        proposedScope: 'included',
        quote: 'July 10, 2026',
        start: 10,
        end: 23,
        explanation: 'Client confirmed target date.',
      },
    ],
    unmatched: [],
  });

test('Auth: registration hashes password with Argon2id, rejects duplicates, never leaks password_hash', async () => {
  const srv = await createTestHarness();
  try {
    const client = createClient(srv.baseUrl);
    const res = await client.post('/api/auth/register', {
      name: 'Alice Builder',
      role: 'Studio Lead',
      email: 'Alice@Example.com',
      password: 'Password123!',
    });

    assert.equal(res.status, 201);
    assert.equal(res.data.user.email, 'alice@example.com');
    assert.equal(res.data.user.password_hash, undefined);
    assert.equal(res.data.user.password, undefined);
    assert.ok(client.getSessionCookie().startsWith('br_session='));

    // Verify stored hash in PostgreSQL is Argon2id, not plaintext
    const dbRow = await srv.db.query('SELECT password_hash FROM users WHERE email = $1', ['alice@example.com']);
    assert.equal(dbRow.rows.length, 1);
    assert.ok(dbRow.rows[0].password_hash.startsWith('$argon2id$'));

    // Duplicate registration rejected
    const dupClient = createClient(srv.baseUrl);
    const dup = await dupClient.post('/api/auth/register', {
      name: 'Alice Two',
      email: 'alice@example.com',
      password: 'Password123!',
    });
    assert.equal(dup.status, 409);
    assert.equal(dup.data.code, 'EMAIL_EXISTS');
  } finally {
    await srv.close();
  }
});

test('Auth: login success, generic failure message, and logout invalidates session', async () => {
  const srv = await createTestHarness();
  try {
    const regClient = createClient(srv.baseUrl);
    await registerAndLogin(regClient, { email: 'bob@example.com', password: 'BobPassword9!' });

    // Login failure (wrong password & unknown email share generic error)
    const badClient = createClient(srv.baseUrl);
    const badPw = await badClient.post('/api/auth/login', {
      email: 'bob@example.com',
      password: 'WrongPassword!',
    });
    assert.equal(badPw.status, 401);
    assert.equal(badPw.data.code, 'INVALID_CREDENTIALS');

    const badEmail = await badClient.post('/api/auth/login', {
      email: 'nobody@example.com',
      password: 'WrongPassword!',
    });
    assert.equal(badEmail.status, 401);
    assert.equal(badPw.data.error, badEmail.data.error);

    // Login success
    const bobClient = createClient(srv.baseUrl);
    const loginRes = await bobClient.post('/api/auth/login', {
      email: 'bob@example.com',
      password: 'BobPassword9!',
    });
    assert.equal(loginRes.status, 200);
    assert.equal(loginRes.data.user.email, 'bob@example.com');

    const me = await bobClient.get('/api/auth/me');
    assert.equal(me.status, 200);
    assert.equal(me.data.user.email, 'bob@example.com');

    // Logout clears session
    const logoutRes = await bobClient.post('/api/auth/logout', {});
    assert.equal(logoutRes.status, 200);

    const afterLogout = await bobClient.get('/api/projects');
    assert.equal(afterLogout.status, 401);
  } finally {
    await srv.close();
  }
});

test('Auth: rate limiting blocks repeated login/register attempts with 429', async () => {
  const srv = await createTestHarness({
    configOverrides: { AUTH_RATE_LIMIT_MAX: '3', AUTH_RATE_LIMIT_WINDOW_MS: '60000' },
  });
  try {
    const client = createClient(srv.baseUrl);
    for (let i = 0; i < 3; i += 1) {
      const r = await client.post('/api/auth/login', {
        email: 'rate@example.com',
        password: 'WrongPassword1!',
      });
      assert.equal(r.status, 401);
    }
    const blocked = await client.post('/api/auth/login', {
      email: 'rate@example.com',
      password: 'WrongPassword1!',
    });
    assert.equal(blocked.status, 429);
    assert.equal(blocked.data.code, 'RATE_LIMITED');
  } finally {
    await srv.close();
  }
});

test('Security: unauthenticated requests & missing CSRF tokens are rejected', async () => {
  const srv = await createTestHarness();
  try {
    const anon = createClient(srv.baseUrl);
    assert.equal((await anon.get('/api/projects')).status, 401);
    assert.equal((await anon.post('/api/projects', { name: 'X' })).status, 401);
    assert.equal((await anon.post('/api/analyze', { text: 'Need a website soon.' })).status, 401);

    const authed = createClient(srv.baseUrl);
    await registerAndLogin(authed);
    const missingCsrf = await authed.post('/api/projects', { name: 'CSRF Test' }, { omitCsrf: true });
    assert.equal(missingCsrf.status, 403);
    assert.equal(missingCsrf.data.code, 'CSRF_INVALID');
  } finally {
    await srv.close();
  }
});

test('Persistence & Lifecycle: analyze, store, edit requirement, reply, approve update, history', async () => {
  let callIdx = 0;
  const srv = await createTestHarness({
    llmCall: async () => {
      callIdx += 1;
      return callIdx === 1 ? MOCK_ANALYSIS_LLM() : MOCK_REPLY_LLM();
    },
  });

  try {
    const alice = createClient(srv.baseUrl);
    await registerAndLogin(alice, { email: 'alice.flow@example.com' });

    // 1. Analyze & persist project atomically
    const analyzeRes = await alice.post('/api/analyze', {
      text: 'Need a website for our studio.',
      name: 'Studio Site',
      category: 'Website',
      messageId: 'msg_1',
      persist: true,
    });
    assert.equal(analyzeRes.status, 201);
    const projectId = analyzeRes.data.project.id;
    assert.equal(analyzeRes.data.project.requirements.length, 2);

    // 2. Verify project persists across fresh GET
    const fetched = await alice.get(`/api/projects/${projectId}`);
    assert.equal(fetched.status, 200);
    assert.equal(fetched.data.project.name, 'Studio Site');
    assert.equal(fetched.data.project.messages[0].text, 'Need a website for our studio.');

    // 3. Manual requirement edit persists and logs history
    const edited = await alice.patch(`/api/projects/${projectId}/requirements/R1`, {
      value: '5-page Studio Website',
      expectedVersion: fetched.data.project.version,
    });
    assert.equal(edited.status, 200);
    assert.equal(edited.data.project.requirements.find((r) => r.id === 'R1').value, '5-page Studio Website');
    assert.equal(edited.data.project.version, 2);

    // 4. Process reply persists client_replies & proposed_updates
    const replyRes = await alice.post('/api/process-reply', {
      project: edited.data.project,
      text: 'Launch by July 10, 2026 please.',
    });
    assert.equal(replyRes.status, 200);
    assert.equal(replyRes.data.proposals.length, 1);
    const proposal = replyRes.data.proposals[0];

    // 5. Reject unapproved update
    const unapproved = await alice.post('/api/apply-updates', {
      project: replyRes.data.project,
      proposal,
      approved: false,
    });
    assert.equal(unapproved.status, 400);

    // 6. Apply approved update & verify persistence
    const applied = await alice.post('/api/apply-updates', {
      project: replyRes.data.project,
      proposal: { ...proposal, decision: 'accepted' },
      approved: true,
    });
    assert.equal(applied.status, 200);

    const afterApply = await alice.get(`/api/projects/${projectId}`);
    const r2 = afterApply.data.project.requirements.find((r) => r.id === 'R2');
    assert.equal(r2.status, 'confirmed');
    assert.equal(r2.value, 'July 10, 2026');
    assert.equal(afterApply.data.project.proposals[0].decision, 'accepted');

    const hist = await alice.get(`/api/projects/${projectId}/history`);
    assert.equal(hist.status, 200);
    assert.ok(hist.data.history.some((h) => h.event === 'manual_edit'));
    assert.ok(hist.data.history.some((h) => h.event === 'resolved'));
  } finally {
    await srv.close();
  }
});

test('Authorization: cross-user access to projects, requirements, replies, and history is blocked (403)', async () => {
  const srv = await createTestHarness({ llmCall: MOCK_ANALYSIS_LLM });
  try {
    const alice = createClient(srv.baseUrl);
    await registerAndLogin(alice, { email: 'owner@example.com' });

    const created = await alice.post('/api/analyze', {
      text: 'Need a website for Alice only.',
      name: 'Private Project',
      persist: true,
    });
    assert.equal(created.status, 201);
    const pid = created.data.project.id;

    // Attacker (Bob) registers and attempts to access/mutate Alice's project
    const bob = createClient(srv.baseUrl);
    await registerAndLogin(bob, { email: 'attacker@example.com' });

    assert.equal((await bob.get('/api/projects')).data.projects.length, 0);
    assert.equal((await bob.get(`/api/projects/${pid}`)).status, 403);
    assert.equal((await bob.patch(`/api/projects/${pid}`, { name: 'Hacked' })).status, 403);
    assert.equal((await bob.del(`/api/projects/${pid}`)).status, 403);
    assert.equal((await bob.patch(`/api/projects/${pid}/requirements/R1`, { value: 'Hacked' })).status, 403);
    assert.equal((await bob.post(`/api/projects/${pid}/requirements`, { name: 'Injected' })).status, 403);
    assert.equal((await bob.get(`/api/projects/${pid}/history`)).status, 403);
    assert.equal(
      (await bob.post('/api/process-reply', { project: { id: pid, requirements: [] }, text: 'Hi' })).status,
      403
    );
    assert.equal(
      (
        await bob.post('/api/apply-updates', {
          project: { id: pid, requirements: [] },
          proposal: { id: 'P1', type: 'Add', reqName: 'X', quote: 'x', proposedStatus: 'confirmed' },
          approved: true,
        })
      ).status,
      403
    );

    // Confirm Alice's project was completely untouched
    const verify = await alice.get(`/api/projects/${pid}`);
    assert.equal(verify.status, 200);
    assert.equal(verify.data.project.name, 'Private Project');
  } finally {
    await srv.close();
  }
});

test('Database validation: unconfigured DATABASE_URL returns 503 DATABASE_UNAVAILABLE safely', async () => {
  const srv = await createTestHarness({
    skipDb: true,
    configOverrides: { DATABASE_URL: '' },
  });
  try {
    const res = await fetch(`${srv.baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const health = await res.json();
    assert.equal(health.database.configured, false);

    const client = createClient(srv.baseUrl);
    const reg = await client.post('/api/auth/register', {
      name: 'No DB User',
      email: 'nodb@example.com',
      password: 'Password123!',
    });
    assert.equal(reg.status, 503);
    assert.equal(reg.data.code, 'DATABASE_UNAVAILABLE');
  } finally {
    await srv.close();
  }
});


test('Config: DATABASE_SSL=auto handles Render internal, Render external, and Supabase pooler hosts safely', async () => {
  const { getConfig } = await import('../src/config/env.js');
  const internalCfg = getConfig({
    NODE_ENV: 'production',
    DATABASE_URL: 'postgresql://user:pw@dpg-abc123-a/briefready',
    DATABASE_SSL: 'auto',
  });
  assert.equal(internalCfg.databaseSsl, false);

  const externalCfg = getConfig({
    NODE_ENV: 'production',
    DATABASE_URL: 'postgresql://user:pw@dpg-abc123-a.oregon-postgres.render.com/briefready',
    DATABASE_SSL: 'auto',
  });
  assert.equal(externalCfg.databaseSsl, true);

  const supabasePoolerCfg = getConfig({
    NODE_ENV: 'production',
    DATABASE_URL: 'postgresql://postgres.projref:pw@aws-0-ap-south-1.pooler.supabase.com:5432/postgres',
    DATABASE_SSL: 'auto',
  });
  assert.equal(supabasePoolerCfg.databaseSsl, true);
});

test('Cross-origin auth: HTTPS cookies include SameSite=None; Secure; Partitioned and Bearer+CSRF works without Cookie', async () => {
  const srv = await createTestHarness({
    llmCall: MOCK_ANALYSIS_LLM,
  });
  try {
    // 1. Register over proxied HTTPS (X-Forwarded-Proto: https) and verify Set-Cookie attributes
    const regRes = await fetch(`${srv.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-Proto': 'https',
      },
      body: JSON.stringify({
        name: 'Cross Origin User',
        email: 'crossorigin@example.com',
        password: 'StrongPassword123!',
      }),
    });
    assert.equal(regRes.status, 201);
    const setCookies = regRes.headers.getSetCookie ? regRes.headers.getSetCookie() : [];
    const sessionCookieHeader = setCookies.find((c) => c.startsWith('br_session='));
    assert.ok(sessionCookieHeader, 'br_session cookie should be set');
    assert.match(sessionCookieHeader, /HttpOnly/i);
    assert.match(sessionCookieHeader, /Secure/i);
    assert.match(sessionCookieHeader, /SameSite=None/i);
    assert.match(sessionCookieHeader, /Partitioned/i);

    const regData = await regRes.json();
    assert.ok(regData.sessionToken, 'sessionToken should be returned for cross-origin Bearer fallback');
    assert.ok(regData.csrfToken, 'csrfToken should be returned');

    // 2. Unauthenticated POST /api/analyze with ONLY x-csrf-token (no Cookie or Authorization) must return 401
    const noCredsRes = await fetch(`${srv.baseUrl}/api/analyze`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': regData.csrfToken,
      },
      body: JSON.stringify({ text: 'Need a modern website for our studio.' }),
    });
    assert.equal(noCredsRes.status, 401);

    // 3. Bearer token WITHOUT X-CSRF-Token must still be blocked by CSRF protection (403)
    const missingCsrfRes = await fetch(`${srv.baseUrl}/api/analyze`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regData.sessionToken}`,
      },
      body: JSON.stringify({ text: 'Need a modern website for our studio.' }),
    });
    assert.equal(missingCsrfRes.status, 403);
    const missingCsrfBody = await missingCsrfRes.json();
    assert.equal(missingCsrfBody.code, 'CSRF_INVALID');

    // 4. Bearer token + X-CSRF-Token WITHOUT Cookie succeeds on POST /api/analyze and GET /api/projects
    const analyzeRes = await fetch(`${srv.baseUrl}/api/analyze`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regData.sessionToken}`,
        'X-CSRF-Token': regData.csrfToken,
      },
      body: JSON.stringify({
        text: 'Need a website for our studio.',
        name: 'Cross Origin Project',
        persist: true,
      }),
    });
    assert.equal(analyzeRes.status, 201);
    const analyzeData = await analyzeRes.json();
    assert.equal(analyzeData.source, 'ai');
    assert.equal(analyzeData.project.name, 'Cross Origin Project');

    const projRes = await fetch(`${srv.baseUrl}/api/projects`, {
      headers: { Authorization: `Bearer ${regData.sessionToken}` },
    });
    assert.equal(projRes.status, 200);
    const projData = await projRes.json();
    assert.equal(projData.projects.length, 1);

    // 5. Logout via Bearer + CSRF revokes session in DB so subsequent requests return 401
    const logoutRes = await fetch(`${srv.baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regData.sessionToken}`,
        'X-CSRF-Token': regData.csrfToken,
      },
      body: '{}',
    });
    assert.equal(logoutRes.status, 200);

    const afterLogout = await fetch(`${srv.baseUrl}/api/analyze`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regData.sessionToken}`,
        'X-CSRF-Token': regData.csrfToken,
      },
      body: JSON.stringify({ text: 'Need a website for our studio.' }),
    });
    assert.equal(afterLogout.status, 401);
  } finally {
    await srv.close();
  }
});

test('Project Brief metadata PATCH persists briefOverrides + version across reload and enforces OCC for the target project', async () => {
  const srv = await createTestHarness({ llmCall: MOCK_ANALYSIS_LLM });
  try {
    const alice = createClient(srv.baseUrl);
    await registerAndLogin(alice, { email: 'brief-persist@example.com' });

    const created = await alice.post('/api/analyze', {
      name: 'Alpha Brief Project',
      category: 'Website',
      text: 'Need a website for our studio.',
      persist: true,
    });
    assert.equal(created.status, 201);
    const proj = created.data.project;

    const patchRes = await alice.patch(`/api/projects/${proj.id}`, {
      name: 'Alpha Brief Project (Edited)',
      briefOverrides: { overview: 'Confirmed overview saved via autosave.' },
      expectedVersion: proj.version,
    });
    assert.equal(patchRes.status, 200);
    assert.equal(patchRes.data.project.id, proj.id);
    assert.equal(patchRes.data.project.version, 2);
    assert.equal(patchRes.data.project.briefOverrides.overview, 'Confirmed overview saved via autosave.');

    // Stale expectedVersion must return 409 without overwriting saved briefOverrides
    const staleRes = await alice.patch(`/api/projects/${proj.id}`, {
      name: 'Stale Overwrite Attempt',
      briefOverrides: { overview: 'Should be rejected' },
      expectedVersion: 1,
    });
    assert.equal(staleRes.status, 409);
    assert.equal(staleRes.data.code, 'VERSION_CONFLICT');

    // Simulate full page reload via GET /api/projects and GET /api/projects/:id
    const listAfterReload = await alice.get('/api/projects');
    assert.equal(listAfterReload.status, 200);
    const reloaded = listAfterReload.data.projects.find((p) => p.id === proj.id);
    assert.equal(reloaded.name, 'Alpha Brief Project (Edited)');
    assert.equal(reloaded.version, 2);
    assert.equal(reloaded.briefOverrides.overview, 'Confirmed overview saved via autosave.');
  } finally {
    await srv.close();
  }
});
