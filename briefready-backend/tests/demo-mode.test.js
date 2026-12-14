import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestHarness, createClient, registerAndLogin } from './testHelper.js';
import { getConfig } from '../src/config/env.js';
import { createAuthRepo, hashSessionToken } from '../src/repositories/authRepo.js';
import {
  DEMO_OWNER_EMAIL,
  DEMO_OWNER_ID,
  DEMO_PROJECT_ID,
  DEMO_USER_EMAIL,
  DEMO_USER_ID,
  evaluateDemoSeedGuard,
  seedDemoProject,
} from '../src/db/seedDemo.js';

test('Demo mode: POST /api/auth/demo creates short-lived shared-owner demo session without leaking credentials', async () => {
  const harness = await createTestHarness({
    configOverrides: { DEMO_SESSION_TTL_HOURS: '2' },
  });

  try {
    const client = createClient(harness.baseUrl);
    const demoRes = await client.post('/api/auth/demo', {});
    assert.equal(demoRes.status, 200);
    assert.equal(demoRes.data.user.id, DEMO_USER_ID);
    assert.equal(demoRes.data.user.isDemo, true);
    assert.equal(demoRes.data.demoProjectId, DEMO_PROJECT_ID);
    assert.ok(demoRes.data.csrfToken);
    assert.ok(demoRes.data.sessionToken);
    assert.equal(demoRes.data.user.passwordHash, undefined);
    assert.equal(demoRes.data.user.password_hash, undefined);
    assert.ok(client.getSessionCookie().startsWith('br_session='));

    // Session persists cleanly via GET /api/auth/me with isDemo=true
    const meRes = await client.get('/api/auth/me');
    assert.equal(meRes.status, 200);
    assert.equal(meRes.data.user.id, DEMO_USER_ID);
    assert.equal(meRes.data.user.isDemo, true);

    // Demo session expiration respects DEMO_SESSION_TTL_HOURS (~2h, much shorter than 168h)
    const sessionId = hashSessionToken(demoRes.data.sessionToken);
    const sessRow = await harness.db.query('SELECT expires_at FROM sessions WHERE id = $1', [sessionId]);
    assert.equal(sessRow.rows.length, 1);
    const remainingMs = new Date(sessRow.rows[0].expires_at).getTime() - Date.now();
    assert.ok(remainingMs > 60 * 60 * 1000 && remainingMs <= 2 * 60 * 60 * 1000 + 5000);

    // Demo session works with Bearer header too when cookie is cleared
    const bearerRes = await fetch(`${harness.baseUrl}/api/projects`, {
      headers: { Authorization: `Bearer ${demoRes.data.sessionToken}` },
    });
    assert.equal(bearerRes.status, 200);
    const bearerBody = await bearerRes.json();
    assert.equal(bearerBody.projects.length, 1);
    assert.equal(bearerBody.projects[0].id, DEMO_PROJECT_ID);
    assert.equal(bearerBody.projects[0].currentUserRole, 'owner');

    // Logout works for demo users too
    const logoutRes = await client.post('/api/auth/logout', {});
    assert.equal(logoutRes.status, 200);
    const afterLogout = await client.get('/api/auth/me');
    assert.equal(afterLogout.data.user, null);
  } finally {
    await harness.close();
  }
});

test('Demo mode: expired demo sessions are rejected cleanly', async () => {
  const harness = await createTestHarness();
  try {
    const client = createClient(harness.baseUrl);
    const demoRes = await client.post('/api/auth/demo', {});
    assert.equal(demoRes.status, 200);

    const sessionId = hashSessionToken(demoRes.data.sessionToken);
    await harness.db.query('UPDATE sessions SET expires_at = $1 WHERE id = $2', [
      new Date(Date.now() - 60_000),
      sessionId,
    ]);

    const meRes = await client.get('/api/auth/me');
    assert.equal(meRes.status, 200);
    assert.equal(meRes.data.user, null);

    const projRes = await client.get('/api/projects');
    assert.equal(projRes.status, 401);
    assert.equal(projRes.data.code, 'UNAUTHENTICATED');
  } finally {
    await harness.close();
  }
});

test('Demo mode: demo endpoint is rate-limited', async () => {
  const harness = await createTestHarness({
    configOverrides: { DEMO_RATE_LIMIT_MAX: '3', DEMO_RATE_LIMIT_WINDOW_MS: '60000' },
  });
  try {
    const client = createClient(harness.baseUrl);
    for (let i = 0; i < 3; i += 1) {
      const okRes = await client.post('/api/auth/demo', {});
      assert.equal(okRes.status, 200);
    }
    const blocked = await client.post('/api/auth/demo', {});
    assert.equal(blocked.status, 429);
    assert.equal(blocked.data.code, 'RATE_LIMITED');
  } finally {
    await harness.close();
  }
});

test('Demo mode: demo user has owner workflow strictly on UrbanCart demo project and changes persist across sessions', async () => {
  const harness = await createTestHarness({ configOverrides: { MOCK_MODE: 'true' } });

  try {
    const demoClient = createClient(harness.baseUrl);
    const demoRes = await demoClient.post('/api/auth/demo', {});
    assert.equal(demoRes.status, 200);

    // 1. Seeded UrbanCart project opens with owner role and valid evidence offsets
    const listRes = await demoClient.get('/api/projects');
    assert.equal(listRes.status, 200);
    assert.equal(listRes.data.projects.length, 1);
    let proj = listRes.data.projects[0];
    assert.equal(proj.id, DEMO_PROJECT_ID);
    assert.equal(proj.currentUserRole, 'owner');
    assert.ok(proj.requirements.some((r) => r.status === 'confirmed' && r.scope === 'included'));
    assert.ok(proj.requirements.some((r) => r.status === 'missing' || r.status === 'unclear'));
    assert.ok(proj.requirements.some((r) => r.scope === 'excluded'));
    assert.ok(proj.requirements.some((r) => r.key === 'budget'));
    assert.ok(proj.requirements.some((r) => r.key === 'deadline'));
    assert.ok(proj.briefBase?.fields?.overview);
    assert.ok(proj.messages.some((m) => m.type === 'reply'));
    assert.ok(proj.proposals.some((p) => p.decision === 'pending'));
    assert.ok(proj.proposals.some((p) => p.decision === 'accepted'));
    assert.equal(proj.scopeCheck?.ok, true);
    assert.ok(Array.isArray(proj.scopeCheck?.issues));

    const msgById = new Map(proj.messages.map((m) => [m.id, m.text]));
    for (const req of proj.requirements) {
      for (const ev of req.evidence) {
        const src = msgById.get(ev.messageId);
        assert.ok(src, `Expected message ${ev.messageId}`);
        assert.equal(src.slice(ev.start, ev.end), ev.quote);
      }
    }

    // 2. Edit Project Brief (autosave-equivalent PATCH) with expectedVersion and verify persistence on reload
    const patchBriefRes = await demoClient.patch(`/api/projects/${DEMO_PROJECT_ID}`, {
      briefOverrides: { overview: 'Judge updated UrbanCart overview before reload.' },
      expectedVersion: proj.version,
    });
    assert.equal(patchBriefRes.status, 200);
    proj = patchBriefRes.data.project;
    assert.equal(proj.briefOverrides.overview, 'Judge updated UrbanCart overview before reload.');

    const refreshBeforeGen = await demoClient.get(`/api/projects/${DEMO_PROJECT_ID}`);
    assert.equal(refreshBeforeGen.status, 200);
    assert.equal(refreshBeforeGen.data.project.briefOverrides.overview, 'Judge updated UrbanCart overview before reload.');

    // Stale expectedVersion returns 409 VERSION_CONFLICT
    const staleRes = await demoClient.patch(`/api/projects/${DEMO_PROJECT_ID}`, {
      briefOverrides: { overview: 'Stale overwrite' },
      expectedVersion: proj.version - 1,
    });
    assert.equal(staleRes.status, 409);
    assert.equal(staleRes.data.code, 'VERSION_CONFLICT');

    // 3. Edit an existing requirement manually
    const editReqRes = await demoClient.patch(`/api/projects/${DEMO_PROJECT_ID}/requirements/R1`, {
      value: '250 fashion & lifestyle SKUs',
      expectedVersion: proj.version,
    });
    assert.equal(editReqRes.status, 200);
    proj = editReqRes.data.project;
    assert.equal(proj.requirements.find((r) => r.id === 'R1').value, '250 fashion & lifestyle SKUs');

    // 4. Add a ScopeGuard exclusion clause
    const addReqRes = await demoClient.post(`/api/projects/${DEMO_PROJECT_ID}/requirements`, {
      name: 'No ERP sync in Phase 1',
      value: 'SAP ERP integration excluded from Phase 1',
      status: 'confirmed',
      scope: 'excluded',
      expectedVersion: proj.version,
    });
    assert.equal(addReqRes.status, 201);
    proj = addReqRes.data.project;
    assert.ok(proj.requirements.some((r) => r.name === 'No ERP sync in Phase 1' && r.scope === 'excluded'));

    // 5. Run validate-scope & generate-brief
    const valRes = await demoClient.post('/api/validate-scope', {
      projectId: DEMO_PROJECT_ID,
      project: proj,
      expectedVersion: proj.version,
    });
    assert.equal(valRes.status, 200);
    proj = valRes.data.project;

    const genBriefRes = await demoClient.post('/api/generate-brief', {
      projectId: DEMO_PROJECT_ID,
      project: proj,
      expectedVersion: proj.version,
    });
    assert.equal(genBriefRes.status, 200);
    proj = genBriefRes.data.project;

    // 6. Submit client reply -> process-reply -> approve pending proposal -> reject another pending proposal
    const replyRes = await demoClient.post('/api/process-reply', {
      projectId: DEMO_PROJECT_ID,
      project: proj,
      text: 'Please use Razorpay for UPI and cards, and ship across India via Shiprocket within 30 days.',
      expectedVersion: proj.version,
    });
    assert.equal(replyRes.status, 200);
    proj = replyRes.data.project;

    const pendingProp = proj.proposals.find((p) => p.decision === 'pending');
    assert.ok(pendingProp, 'Expected at least one pending proposal');
    const approveRes = await demoClient.post('/api/apply-updates', {
      projectId: DEMO_PROJECT_ID,
      project: proj,
      proposal: pendingProp,
      approved: true,
      expectedVersion: proj.version,
    });
    assert.equal(approveRes.status, 200);
    proj = approveRes.data.project;

    const anotherPending = proj.proposals.find((p) => p.decision === 'pending');
    if (anotherPending) {
      const rejectRes = await demoClient.post(
        `/api/projects/${DEMO_PROJECT_ID}/proposals/${anotherPending.id}/reject`,
        { expectedVersion: proj.version }
      );
      assert.equal(rejectRes.status, 200);
      proj = rejectRes.data.project;
    }

    // Re-apply a Project Brief manual edit after regeneration and verify it survives a brand-new demo session
    const postGenBriefEdit = await demoClient.patch(`/api/projects/${DEMO_PROJECT_ID}`, {
      briefOverrides: { overview: 'Judge updated UrbanCart overview in shared demo.' },
      expectedVersion: proj.version,
    });
    assert.equal(postGenBriefEdit.status, 200);
    proj = postGenBriefEdit.data.project;

    // 7. Change history recorded edits & persisted across refresh AND a brand-new demo session
    const histRes = await demoClient.get(`/api/projects/${DEMO_PROJECT_ID}/history`);
    assert.equal(histRes.status, 200);
    assert.ok(histRes.data.history.length >= 6);

    const secondDemoSession = createClient(harness.baseUrl);
    const secondLogin = await secondDemoSession.post('/api/auth/demo', {});
    assert.equal(secondLogin.status, 200);
    const reloaded = await secondDemoSession.get(`/api/projects/${DEMO_PROJECT_ID}`);
    assert.equal(reloaded.status, 200);
    assert.equal(
      reloaded.data.project.briefOverrides.overview,
      'Judge updated UrbanCart overview in shared demo.'
    );
    assert.equal(reloaded.data.project.version, proj.version);

    // 8. Demo user CANNOT create new projects, delete UrbanCart, run /analyze, or use stateless fallback
    const blockedDemoCalls = [
      () => demoClient.post('/api/projects', { name: 'Injected', text: 'Build app' }),
      () =>
        demoClient.del(`/api/projects/${DEMO_PROJECT_ID}`, {
          headers: { 'If-Match': String(proj.version) },
        }),
      () =>
        demoClient.post('/api/analyze', {
          name: 'Unauthorized AI Run',
          category: 'SaaS',
          text: 'Build me an analytics dashboard with Stripe billing.',
          persist: true,
        }),
      () =>
        demoClient.post('/api/validate-scope', {
          project: { id: 'stateless_spoof', currentUserRole: 'owner', messages: [], requirements: [] },
        }),
      () =>
        demoClient.post('/api/generate-brief', {
          project: { id: 'stateless_spoof', currentUserRole: 'owner', messages: [], requirements: [] },
        }),
    ];

    for (const execCall of blockedDemoCalls) {
      const res = await execCall();
      assert.equal(res.status, 403);
    }
  } finally {
    await harness.close();
  }
});

test('Demo mode: AI rate limiter throttles excessive demo AI calls while leaving normal users unaffected', async () => {
  const harness = await createTestHarness({
    configOverrides: {
      MOCK_MODE: 'true',
      DEMO_AI_RATE_LIMIT_MAX: '2',
      DEMO_RATE_LIMIT_WINDOW_MS: '60000',
    },
  });
  try {
    const demoClient = createClient(harness.baseUrl);
    await demoClient.post('/api/auth/demo', {});
    let demoProj = (await demoClient.get('/api/projects')).data.projects[0];

    for (let i = 0; i < 2; i += 1) {
      const ok = await demoClient.post('/api/generate-brief', {
        projectId: DEMO_PROJECT_ID,
        project: demoProj,
        expectedVersion: demoProj.version,
      });
      assert.equal(ok.status, 200);
      demoProj = ok.data.project;
    }

    const limited = await demoClient.post('/api/generate-brief', {
      projectId: DEMO_PROJECT_ID,
      project: demoProj,
      expectedVersion: demoProj.version,
    });
    assert.equal(limited.status, 429);
    assert.equal(limited.data.code, 'DEMO_AI_RATE_LIMITED');

    // Normal authenticated user is NOT throttled by demoAiLimiter
    const normalClient = createClient(harness.baseUrl);
    await registerAndLogin(normalClient, {
      email: 'unlimited-normal@studio.example',
      password: 'ValidPassword123!',
    });
    const created = await normalClient.post('/api/projects', {
      name: 'Normal Store',
      category: 'E-commerce',
      text: 'Build a store with checkout and shipping tracking in 2 weeks for $5000.',
    });
    assert.equal(created.status, 201);
    let normalProj = created.data.project;

    for (let i = 0; i < 3; i += 1) {
      const gen = await normalClient.post('/api/generate-brief', {
        projectId: normalProj.id,
        project: normalProj,
        expectedVersion: normalProj.version,
      });
      assert.equal(gen.status, 200);
      normalProj = gen.data.project;
    }
  } finally {
    await harness.close();
  }
});

test('Demo mode: transactional reset requires confirmation, restores pristine UrbanCart data, bumps version, and never touches normal users', async () => {
  const harness = await createTestHarness();
  try {
    // Create an ordinary user + project first
    const normalClient = createClient(harness.baseUrl);
    await registerAndLogin(normalClient, {
      email: 'safe-owner@studio.example',
      password: 'ValidPassword123!',
    });
    const normalCreated = await normalClient.post('/api/projects', {
      name: 'Untouchable Client Work',
      category: 'SaaS',
      text: 'Deliver multi-tenant portal with audit logs within 45 days for $12000.',
    });
    assert.equal(normalCreated.status, 201);
    const normalProjId = normalCreated.data.project.id;

    // Demo session modifies UrbanCart
    const demoClient = createClient(harness.baseUrl);
    await demoClient.post('/api/auth/demo', {});
    const initialProj = (await demoClient.get('/api/projects')).data.projects[0];

    const edited = await demoClient.patch(`/api/projects/${DEMO_PROJECT_ID}`, {
      briefOverrides: { overview: 'Temporary demo edit before reset' },
      expectedVersion: initialProj.version,
    });
    assert.equal(edited.status, 200);
    const editedProj = edited.data.project;

    const addedReq = await demoClient.post(`/api/projects/${DEMO_PROJECT_ID}/requirements`, {
      name: 'Temp Extra Clause',
      value: 'Will be wiped by reset',
      status: 'confirmed',
      scope: 'excluded',
      expectedVersion: editedProj.version,
    });
    assert.equal(addedReq.status, 201);
    const versionBeforeReset = addedReq.data.project.version;

    // Normal user CANNOT reset demo project (403) nor reset their own via demo reset endpoint (403)
    const normalResetDemo = await normalClient.post(`/api/projects/${DEMO_PROJECT_ID}/reset`, { confirm: true });
    assert.equal(normalResetDemo.status, 403);
    const normalResetOwn = await normalClient.post(`/api/projects/${normalProjId}/reset`, { confirm: true });
    assert.equal(normalResetOwn.status, 403);

    // Demo user CANNOT reset normal user's project (403)
    const demoResetOther = await demoClient.post(`/api/projects/${normalProjId}/reset`, { confirm: true });
    assert.equal(demoResetOther.status, 403);

    // Reset without explicit confirm=true is rejected (400)
    const missingConfirm = await demoClient.post(`/api/projects/${DEMO_PROJECT_ID}/reset`, {});
    assert.equal(missingConfirm.status, 400);
    assert.equal(missingConfirm.data.code, 'CONFIRMATION_REQUIRED');

    // Confirmed reset succeeds, restores pristine data, and increments project.version
    const resetRes = await demoClient.post(`/api/projects/${DEMO_PROJECT_ID}/reset`, { confirm: true });
    assert.equal(resetRes.status, 200);
    assert.equal(resetRes.data.ok, true);
    const restored = resetRes.data.project;
    assert.equal(restored.version, versionBeforeReset + 1);
    assert.deepEqual(restored.briefOverrides, {});
    assert.equal(restored.requirements.length, 17);
    assert.equal(restored.messages.length, 2);
    assert.equal(restored.proposals.length, 3);
    assert.equal(restored.scopeCheck?.ok, true);
    assert.ok(Array.isArray(restored.scopeCheck?.issues));
    assert.ok(!restored.requirements.some((r) => r.name === 'Temp Extra Clause'));

    // Stale client holding versionBeforeReset gets 409 VERSION_CONFLICT
    const staleAfterReset = await demoClient.patch(`/api/projects/${DEMO_PROJECT_ID}`, {
      briefOverrides: { overview: 'Late autosave from pre-reset tab' },
      expectedVersion: versionBeforeReset,
    });
    assert.equal(staleAfterReset.status, 409);
    assert.equal(staleAfterReset.data.code, 'VERSION_CONFLICT');

    // Ordinary user project remains 100% untouched
    const normalCheck = await normalClient.get(`/api/projects/${normalProjId}`);
    assert.equal(normalCheck.status, 200);
    assert.equal(normalCheck.data.project.name, 'Untouchable Client Work');
  } finally {
    await harness.close();
  }
});

test('Demo mode: strict isolation between demo workspace and normal user accounts', async () => {
  const harness = await createTestHarness();
  try {
    // 1. Register & log in normal user and create a private project
    const normalClient = createClient(harness.baseUrl);
    const regRes = await registerAndLogin(normalClient, {
      name: 'Alice Founder',
      email: 'alice@studio.example',
      password: 'AliceStrongPassword9!',
    });
    assert.equal(regRes.status, 201);
    assert.equal(regRes.data.user.isDemo, false);

    const createProj = await normalClient.post('/api/projects', {
      name: 'Alice Secret Project',
      category: 'FinTech',
      text: 'Private enterprise banking portal.',
    });
    assert.equal(createProj.status, 201);
    const privateProjId = createProj.data.project.id;

    // 2. Activate demo session
    const demoClient = createClient(harness.baseUrl);
    const demoRes = await demoClient.post('/api/auth/demo', {});
    assert.equal(demoRes.status, 200);

    // Demo user CANNOT list, inspect, or spoof ownership of normal user's project
    const demoList = await demoClient.get('/api/projects');
    assert.equal(demoList.data.projects.length, 1);
    assert.equal(demoList.data.projects[0].id, DEMO_PROJECT_ID);

    const crossGet = await demoClient.get(`/api/projects/${privateProjId}`);
    assert.equal(crossGet.status, 403);
    const crossHist = await demoClient.get(`/api/projects/${privateProjId}/history`);
    assert.equal(crossHist.status, 403);
    const crossPatch = await demoClient.patch(`/api/projects/${privateProjId}`, {
      briefOverrides: { overview: 'Spoofed' },
      isDemo: true,
      currentUserRole: 'owner',
      expectedVersion: createProj.data.project.version,
    });
    assert.equal(crossPatch.status, 403);

    // 3. Normal user CANNOT list or tamper with demo project
    const normalList = await normalClient.get('/api/projects');
    assert.equal(normalList.data.projects.length, 1);
    assert.equal(normalList.data.projects[0].id, privateProjId);

    const normalGetDemo = await normalClient.get(`/api/projects/${DEMO_PROJECT_ID}`);
    assert.equal(normalGetDemo.status, 403);

    // 4. Normal registration and login remain unaffected, and password login to demo accounts is rejected
    const badDemoLogin1 = await normalClient.post('/api/auth/login', {
      email: DEMO_USER_EMAIL,
      password: 'any-password-guess',
    });
    assert.equal(badDemoLogin1.status, 401);

    const badDemoLogin2 = await normalClient.post('/api/auth/login', {
      email: DEMO_OWNER_EMAIL,
      password: 'any-password-guess',
    });
    assert.equal(badDemoLogin2.status, 401);

    const freshClient = createClient(harness.baseUrl);
    const normalLogin = await freshClient.post('/api/auth/login', {
      email: 'alice@studio.example',
      password: 'AliceStrongPassword9!',
    });
    assert.equal(normalLogin.status, 200);
    assert.equal(normalLogin.data.user.isDemo, false);
    assert.equal(normalLogin.data.user.email, 'alice@studio.example');
  } finally {
    await harness.close();
  }
});

test('Demo seed script is strictly idempotent across repeated runs', async () => {
  const harness = await createTestHarness();
  try {
    const first = await seedDemoProject(harness.db);
    assert.equal(first.seeded, true);

    const second = await seedDemoProject(harness.db);
    assert.equal(second.seeded, false);

    const third = await seedDemoProject(harness.db);
    assert.equal(third.seeded, false);

    const counts = await harness.db.query(
      `SELECT
         (SELECT COUNT(*)::int FROM users WHERE id IN ($1, $2)) AS user_count,
         (SELECT COUNT(*)::int FROM projects WHERE id = $3) AS project_count,
         (SELECT COUNT(*)::int FROM project_members WHERE project_id = $3) AS member_count,
         (SELECT COUNT(*)::int FROM project_messages WHERE project_id = $3) AS msg_count,
         (SELECT COUNT(*)::int FROM requirements WHERE project_id = $3) AS req_count,
         (SELECT COUNT(*)::int FROM proposed_updates WHERE project_id = $3) AS prop_count,
         (SELECT COUNT(*)::int FROM change_history WHERE project_id = $3) AS hist_count`,
      [DEMO_OWNER_ID, DEMO_USER_ID, DEMO_PROJECT_ID]
    );
    const c = counts.rows[0];
    assert.equal(Number(c.user_count), 2);
    assert.equal(Number(c.project_count), 1);
    assert.equal(Number(c.member_count), 2);
    assert.equal(Number(c.msg_count), 2);
    assert.equal(Number(c.req_count), 17);
    assert.equal(Number(c.prop_count), 3);
    assert.equal(Number(c.hist_count), 4);

    // Ensure demo user membership role is owner on the dedicated demo project (and idempotent on re-run)
    const roleCheck = await harness.db.query(
      'SELECT role FROM project_members WHERE project_id = $1 AND user_id = $2',
      [DEMO_PROJECT_ID, DEMO_USER_ID]
    );
    assert.equal(roleCheck.rows[0].role, 'owner');
  } finally {
    await harness.close();
  }
});

test('Security fix 1: reserved internal demo emails are rejected on fresh unseeded database without breaking demo seed', async () => {
  const harness = await createTestHarness();
  try {
    const preSeedCount = await harness.db.query('SELECT COUNT(*)::int AS cnt FROM users');
    assert.equal(Number(preSeedCount.rows[0].cnt), 0);

    const client = createClient(harness.baseUrl);
    for (const email of [`  ${DEMO_USER_EMAIL.toUpperCase()}  `, DEMO_OWNER_EMAIL]) {
      const res = await client.post('/api/auth/register', {
        name: 'Squatter',
        role: 'Attacker',
        email,
        password: 'StrongPassword123!',
      });
      assert.equal(res.status, 409);
      assert.equal(res.data.code, 'RESERVED_EMAIL');
    }

    const postRejectCount = await harness.db.query('SELECT COUNT(*)::int AS cnt FROM users');
    assert.equal(Number(postRejectCount.rows[0].cnt), 0);

    // Normal registration remains unaffected
    const normalClient = createClient(harness.baseUrl);
    const normalRes = await registerAndLogin(normalClient, {
      email: 'legit@studio.example',
      password: 'ValidPassword123!',
    });
    assert.equal(normalRes.status, 201);

    // Demo endpoint still seeds cleanly afterwards
    const demoClient = createClient(harness.baseUrl);
    const demoRes = await demoClient.post('/api/auth/demo', {});
    assert.equal(demoRes.status, 200);
    assert.equal(demoRes.data.user.isDemo, true);
  } finally {
    await harness.close();
  }
});

test('Security fix 2: POST /api/auth/demo enforces CSRF for authenticated sessions while permitting first-time unauthenticated access', async () => {
  const harness = await createTestHarness();
  try {
    // 1. First-time unauthenticated visitor has no session cookie and needs no CSRF token
    const anonClient = createClient(harness.baseUrl);
    const anonDemo = await anonClient.post('/api/auth/demo', {});
    assert.equal(anonDemo.status, 200);
    assert.equal(anonDemo.data.user.isDemo, true);

    // 2. Logged-in normal user cannot have session overwritten via cross-origin POST missing CSRF
    const normalClient = createClient(harness.baseUrl);
    await registerAndLogin(normalClient, {
      name: 'Bob Owner',
      email: 'bob@studio.example',
      password: 'BobPassword123!',
    });

    const csrfBlocked = await normalClient.post('/api/auth/demo', {}, { omitCsrf: true });
    assert.equal(csrfBlocked.status, 403);
    assert.equal(csrfBlocked.data.code, 'CSRF_INVALID');

    // Bob's original session remains intact
    const meStillBob = await normalClient.get('/api/auth/me');
    assert.equal(meStillBob.status, 200);
    assert.equal(meStillBob.data.user.email, 'bob@studio.example');
    assert.equal(meStillBob.data.user.isDemo, false);

    // Intentional frontend switch sending valid X-CSRF-Token succeeds cleanly
    const intentionalDemo = await normalClient.post('/api/auth/demo', {});
    assert.equal(intentionalDemo.status, 200);
    assert.equal(intentionalDemo.data.user.isDemo, true);
  } finally {
    await harness.close();
  }
});

test('Security fix 3: bounded expired-session cleanup removes stale rows without deleting active sessions', async () => {
  const harness = await createTestHarness();
  try {
    const authRepo = createAuthRepo(harness.db, getConfig());

    // Create normal active user session + seed demo user with multiple expired & active sessions
    const normalClient = createClient(harness.baseUrl);
    const bob = await registerAndLogin(normalClient, {
      email: 'active-bob@studio.example',
      password: 'BobPassword123!',
    });
    assert.equal(bob.status, 201);

    await seedDemoProject(harness.db);

    for (let i = 0; i < 5; i += 1) {
      await harness.db.query(
        'INSERT INTO sessions (id, user_id, csrf_token, expires_at) VALUES ($1, $2, $3, $4)',
        [`expired_sess_${i}`, DEMO_USER_ID, `csrf_${i}`, new Date(Date.now() - (i + 1) * 60_000)]
      );
    }

    // Bounded cleanup(limit=3) deletes strictly 3 oldest expired sessions and keeps remaining 2 + active Bob session
    const deleted = await authRepo.cleanupExpiredSessions({ limit: 3 });
    assert.equal(deleted, 3);

    const remainingExpired = await harness.db.query(
      'SELECT COUNT(*)::int AS cnt FROM sessions WHERE expires_at <= $1',
      [new Date()]
    );
    assert.equal(Number(remainingExpired.rows[0].cnt), 2);

    const bobSessionCheck = await normalClient.get('/api/auth/me');
    assert.equal(bobSessionCheck.status, 200);
    assert.equal(bobSessionCheck.data.user.email, 'active-bob@studio.example');

    // Subsequent POST /api/auth/demo cleans up the remaining 2 expired rows while preserving active Bob
    const demoClient = createClient(harness.baseUrl);
    const demoRes = await demoClient.post('/api/auth/demo', {});
    assert.equal(demoRes.status, 200);

    const zeroExpired = await harness.db.query(
      'SELECT COUNT(*)::int AS cnt FROM sessions WHERE expires_at <= $1',
      [new Date()]
    );
    assert.equal(Number(zeroExpired.rows[0].cnt), 0);

    const bobStillActive = await normalClient.get('/api/auth/me');
    assert.equal(bobStillActive.status, 200);
    assert.equal(bobStillActive.data.user.email, 'active-bob@studio.example');
  } finally {
    await harness.close();
  }
});

test('Security fix 5: seed CLI production guard blocks production/remote targets unless --confirm-production is passed', () => {
  const noDb = evaluateDemoSeedGuard({
    config: getConfig({ DATABASE_URL: '', NODE_ENV: 'development' }),
    confirmProd: false,
  });
  assert.equal(noDb.allowed, false);

  const localDev = evaluateDemoSeedGuard({
    config: getConfig({ DATABASE_URL: 'postgresql://postgres:pw@localhost:5432/briefready', NODE_ENV: 'development' }),
    confirmProd: false,
  });
  assert.equal(localDev.allowed, true);

  const prodBlocked = evaluateDemoSeedGuard({
    config: getConfig({ DATABASE_URL: 'postgresql://postgres:pw@localhost:5432/briefready', NODE_ENV: 'production' }),
    confirmProd: false,
  });
  assert.equal(prodBlocked.allowed, false);
  assert.match(prodBlocked.reason, /--confirm-production/);

  const remoteSupabaseBlocked = evaluateDemoSeedGuard({
    config: getConfig({ DATABASE_URL: 'postgresql://postgres:pw@aws-0-ap-south-1.pooler.supabase.com:5432/postgres', NODE_ENV: 'development' }),
    confirmProd: false,
  });
  assert.equal(remoteSupabaseBlocked.allowed, false);
  assert.match(remoteSupabaseBlocked.reason, /--confirm-production/);

  const prodConfirmed = evaluateDemoSeedGuard({
    config: getConfig({ DATABASE_URL: 'postgresql://postgres:pw@aws-0-ap-south-1.pooler.supabase.com:5432/postgres', NODE_ENV: 'production' }),
    confirmProd: true,
  });
  assert.equal(prodConfirmed.allowed, true);
});
