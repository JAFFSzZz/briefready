import test from 'node:test';
import assert from 'node:assert/strict';
import { createClient, createTestHarness, registerAndLogin } from './testHelper.js';

const MOCK_ANALYSIS = async () =>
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
        explanation: 'Explicitly requested.',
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
        explanation: 'No date specified.',
        question: 'When should we launch?',
        evidence: [],
      },
    ],
  });

const MOCK_REPLY = async () =>
  JSON.stringify({
    proposals: [
      {
        id: 'P1',
        type: 'Resolve',
        reqId: 'R2',
        reqName: 'Deadline',
        proposedValue: 'August 1, 2026',
        proposedStatus: 'confirmed',
        proposedScope: 'included',
        quote: 'August 1, 2026',
        start: 10,
        end: 24,
        explanation: 'Client specified target launch date.',
      },
    ],
    unmatched: [],
  });

async function setupCollabScenario({ llmCall = MOCK_ANALYSIS } = {}) {
  const srv = await createTestHarness({
    configOverrides: { MOCK_MODE: 'true', GROQ_API_KEY: '' },
    llmCall,
  });

  try {
    const owner = createClient(srv.baseUrl);
    const regOwner = await registerAndLogin(owner, { name: 'Alice Owner', email: 'alice.owner@example.com' });

    const editor = createClient(srv.baseUrl);
    const regEditor = await registerAndLogin(editor, { name: 'Bob Editor', email: 'bob.editor@example.com' });

    const viewer = createClient(srv.baseUrl);
    const regViewer = await registerAndLogin(viewer, { name: 'Cara Viewer', email: 'cara.viewer@example.com' });

    const outsider = createClient(srv.baseUrl);
    const regOutsider = await registerAndLogin(outsider, { name: 'Dan Outsider', email: 'dan.outsider@example.com' });

    const created = await owner.post('/api/analyze', {
      text: 'Build a website for UrbanCart storefront.',
      name: 'Collab Project',
      category: 'E-commerce',
      messageId: 'msg_1',
      persist: true,
    });
    assert.equal(created.status, 201);
    const project = created.data.project;
    assert.equal(project.version, 1);
    assert.equal(project.currentUserRole, 'owner');

    // Seed editor and viewer memberships directly in DB (Step 3 will expose invite/member APIs)
    await srv.db.query(
      `INSERT INTO project_members (project_id, user_id, role, added_by)
       VALUES ($1, $2, 'editor', $3), ($1, $4, 'viewer', $3)`,
      [project.id, regEditor.data.user.id, regOwner.data.user.id, regViewer.data.user.id]
    );

    return {
      srv,
      project,
      owner: { client: owner, user: regOwner.data.user },
      editor: { client: editor, user: regEditor.data.user },
      viewer: { client: viewer, user: regViewer.data.user },
      outsider: { client: outsider, user: regOutsider.data.user },
    };
  } catch (err) {
    await srv.close();
    throw err;
  }
}

test('RBAC: Owner, Editor, Viewer permissions and cross-user isolation are enforced strictly on all endpoints', async () => {
  const ctx = await setupCollabScenario();
  const { srv, owner, editor, viewer, outsider } = ctx;
  const pid = ctx.project.id;

  try {
    // 1. Listing shows shared project with respective role; outsider sees nothing
    const ownerList = await owner.client.get('/api/projects');
    assert.equal(ownerList.data.projects.length, 1);
    assert.equal(ownerList.data.projects[0].currentUserRole, 'owner');

    const editorList = await editor.client.get('/api/projects');
    assert.equal(editorList.data.projects.length, 1);
    assert.equal(editorList.data.projects[0].currentUserRole, 'editor');

    const viewerList = await viewer.client.get('/api/projects');
    assert.equal(viewerList.data.projects.length, 1);
    assert.equal(viewerList.data.projects[0].currentUserRole, 'viewer');

    const outsiderList = await outsider.client.get('/api/projects');
    assert.equal(outsiderList.data.projects.length, 0);

    // 2. Viewer has read access (GET project, GET history)
    const viewerGet = await viewer.client.get(`/api/projects/${pid}`);
    assert.equal(viewerGet.status, 200);
    assert.equal(viewerGet.data.project.currentUserRole, 'viewer');
    assert.equal((await viewer.client.get(`/api/projects/${pid}/history`)).status, 200);

    // 3. Viewer is blocked (403) from ALL persisted mutations
    const viewerProj = viewerGet.data.project;
    assert.equal(
      (await viewer.client.patch(`/api/projects/${pid}`, { name: 'Renamed by Viewer', expectedVersion: viewerProj.version })).status,
      403
    );
    assert.equal(
      (await viewer.client.post(`/api/projects/${pid}/requirements`, { name: 'Extra', expectedVersion: viewerProj.version })).status,
      403
    );
    assert.equal(
      (await viewer.client.patch(`/api/projects/${pid}/requirements/R1`, { value: 'Hacked', expectedVersion: viewerProj.version })).status,
      403
    );
    assert.equal(
      (await viewer.client.post('/api/validate-scope', { project: viewerProj, expectedVersion: viewerProj.version })).status,
      403
    );
    assert.equal(
      (await viewer.client.post('/api/generate-brief', { project: viewerProj, expectedVersion: viewerProj.version })).status,
      403
    );
    assert.equal(
      (await viewer.client.post('/api/process-reply', { project: viewerProj, text: 'Launch by June 1, 2026.', expectedVersion: viewerProj.version })).status,
      403
    );
    assert.equal(
      (await viewer.client.del(`/api/projects/${pid}?version=${viewerProj.version}`)).status,
      403
    );

    // 4. Outsider is blocked (403) on reads and writes; nonexistent project returns 404
    assert.equal((await outsider.client.get(`/api/projects/${pid}`)).status, 403);
    assert.equal((await outsider.client.patch(`/api/projects/${pid}`, { name: 'Hack' })).status, 403);
    assert.equal((await outsider.client.get('/api/projects/proj_does_not_exist')).status, 404);

    // 5. Editor CAN edit metadata, add/edit requirements, validate-scope, generate-brief, and process-reply
    let curProj = (await editor.client.get(`/api/projects/${pid}`)).data.project;
    const edMeta = await editor.client.patch(`/api/projects/${pid}`, {
      name: 'Collab Project v2',
      expectedVersion: curProj.version,
    });
    assert.equal(edMeta.status, 200);
    assert.equal(edMeta.data.project.version, 2);
    assert.equal(edMeta.data.project.name, 'Collab Project v2');

    const edReq = await editor.client.patch(`/api/projects/${pid}/requirements/R1`, {
      value: 'B2C e-commerce website',
      expectedVersion: edMeta.data.project.version,
    });
    assert.equal(edReq.status, 200);
    assert.equal(edReq.data.project.version, 3);

    const edAdd = await editor.client.post(`/api/projects/${pid}/requirements`, {
      name: 'No mobile app',
      value: 'Excluded',
      status: 'confirmed',
      scope: 'excluded',
      category: 'Scope Exclusions',
      expectedVersion: edReq.data.project.version,
    });
    assert.equal(edAdd.status, 201);
    assert.equal(edAdd.data.project.version, 4);

    const edVal = await editor.client.post('/api/validate-scope', {
      project: edAdd.data.project,
      expectedVersion: edAdd.data.project.version,
    });
    assert.equal(edVal.status, 200);
    assert.equal(edVal.data.project.version, 5);

    const edBrief = await editor.client.post('/api/generate-brief', {
      project: edVal.data.project,
      expectedVersion: edVal.data.project.version,
    });
    assert.equal(edBrief.status, 200);
    assert.equal(edBrief.data.project.version, 6);

    const edReply = await editor.client.post('/api/process-reply', {
      project: edBrief.data.project,
      text: 'Launch by October 20, 2026.',
      expectedVersion: edBrief.data.project.version,
    });
    assert.equal(edReply.status, 200);
    assert.equal(edReply.data.project.version, 7);
    assert.ok(edReply.data.project.proposals.length >= 1);
    const prop = edReply.data.project.proposals[0];

    // 6. Editor CANNOT approve or reject proposals (403 FORBIDDEN), and CANNOT delete project (403)
    const edApprove = await editor.client.post('/api/apply-updates', {
      project: edReply.data.project,
      proposal: { ...prop, decision: 'accepted' },
      approved: true,
      expectedVersion: edReply.data.project.version,
    });
    assert.equal(edApprove.status, 403);
    assert.equal(edApprove.data.code, 'FORBIDDEN');

    const edReject = await editor.client.post(`/api/projects/${pid}/proposals/${prop.id}/reject`, {
      expectedVersion: edReply.data.project.version,
    });
    assert.equal(edReject.status, 403);
    assert.equal(edReject.data.code, 'FORBIDDEN');

    const edDelete = await editor.client.del(`/api/projects/${pid}?version=${edReply.data.project.version}`);
    assert.equal(edDelete.status, 403);

    // 7. Owner CAN approve proposal, reject another proposal, and delete project
    const ownerApprove = await owner.client.post('/api/apply-updates', {
      project: edReply.data.project,
      proposal: { ...prop, decision: 'accepted' },
      approved: true,
      expectedVersion: edReply.data.project.version,
    });
    assert.equal(ownerApprove.status, 200);
    assert.equal(ownerApprove.data.project.version, 8);

    // Second reply so owner can test proposal rejection
    const rep2 = await owner.client.post('/api/process-reply', {
      project: ownerApprove.data.project,
      text: 'Launch by November 15, 2026 instead.',
      expectedVersion: ownerApprove.data.project.version,
    });
    assert.equal(rep2.status, 200);
    const prop2 = rep2.data.project.proposals.find((p) => p.decision === 'pending');
    assert.ok(prop2);

    const ownerReject = await owner.client.post(`/api/projects/${pid}/proposals/${prop2.id}/reject`, {
      expectedVersion: rep2.data.project.version,
    });
    assert.equal(ownerReject.status, 200);
    assert.equal(ownerReject.data.project.version, 10);

    // 8. Verify full audit actor attribution in DB & history endpoint
    const histRes = await owner.client.get(`/api/projects/${pid}/history`);
    assert.equal(histRes.status, 200);
    const editHist = histRes.data.history.find((h) => h.event === 'manual_edit');
    assert.equal(editHist.actor, 'user');
    assert.equal(editHist.actorUserId, editor.user.id);
    assert.equal(editHist.actorName, 'Bob Editor');
    assert.equal(editHist.actorEmail, 'bob.editor@example.com');

    const rejectHist = histRes.data.history.find((h) => h.event === 'proposal_rejected');
    assert.equal(rejectHist.actorUserId, owner.user.id);
    assert.equal(rejectHist.actorName, 'Alice Owner');
    assert.equal(rejectHist.actorEmail, 'alice.owner@example.com');

    const dbReplies = await srv.db.query('SELECT submitted_by FROM client_replies WHERE project_id = $1 ORDER BY created_at ASC', [pid]);
    assert.equal(dbReplies.rows[0].submitted_by, editor.user.id);
    assert.equal(dbReplies.rows[1].submitted_by, owner.user.id);

    const dbProps = await srv.db.query('SELECT id, reviewed_by FROM proposed_updates WHERE project_id = $1', [pid]);
    assert.equal(dbProps.rows.every((r) => r.reviewed_by === owner.user.id), true);

    // 9. Owner deletes project cleanly with matching expectedVersion
    const ownerDel = await owner.client.del(`/api/projects/${pid}?version=${ownerReject.data.project.version}`);
    assert.equal(ownerDel.status, 200);
    assert.equal((await owner.client.get(`/api/projects/${pid}`)).status, 404);
  } finally {
    await srv.close();
  }
});

test('RBAC: legacy project without project_members row retains owner access and never defaults missing membership to owner', async () => {
  const srv = await createTestHarness({ configOverrides: { MOCK_MODE: 'true', GROQ_API_KEY: '' } });
  try {
    const owner = createClient(srv.baseUrl);
    const regOwner = await registerAndLogin(owner, { name: 'Legacy Owner', email: 'legacy.owner@example.com' });

    const stranger = createClient(srv.baseUrl);
    await registerAndLogin(stranger, { name: 'Stranger', email: 'stranger@example.com' });

    // Simulate legacy project row created without a corresponding project_members entry
    await srv.db.query(
      `INSERT INTO projects (id, owner_id, name, category, original_request, version)
       VALUES ('proj_legacy_1', $1, 'Legacy Project', 'Website', 'Build legacy website', 1)`,
      [regOwner.data.user.id]
    );
    await srv.db.query(
      `INSERT INTO project_messages (project_id, id, message_type, text)
       VALUES ('proj_legacy_1', 'msg_1', 'original', 'Build legacy website')`
    );

    const ownerGet = await owner.get('/api/projects/proj_legacy_1');
    assert.equal(ownerGet.status, 200);
    assert.equal(ownerGet.data.project.currentUserRole, 'owner');

    const ownerPatch = await owner.patch('/api/projects/proj_legacy_1', {
      name: 'Updated Legacy',
      expectedVersion: 1,
    });
    assert.equal(ownerPatch.status, 200);
    assert.equal(ownerPatch.data.project.version, 2);

    // Stranger has no row in project_members and is NOT owner_id -> must get 403
    const strangerGet = await stranger.get('/api/projects/proj_legacy_1');
    assert.equal(strangerGet.status, 403);
    const strangerPatch = await stranger.patch('/api/projects/proj_legacy_1', {
      name: 'Hijack',
      expectedVersion: 2,
    });
    assert.equal(strangerPatch.status, 403);
  } finally {
    await srv.close();
  }
});

test('OCC: missing expectedVersion is rejected (400 VERSION_REQUIRED) and stale expectedVersion returns 409 VERSION_CONFLICT', async () => {
  const ctx = await setupCollabScenario();
  const { srv, owner, editor } = ctx;
  const pid = ctx.project.id;

  try {
    // 1. Missing expectedVersion rejected on every persisted mutation endpoint
    const missingPatch = await editor.client.patch(`/api/projects/${pid}`, { name: 'No Version' });
    assert.equal(missingPatch.status, 400);
    assert.equal(missingPatch.data.code, 'VERSION_REQUIRED');

    const missingReqPatch = await editor.client.patch(`/api/projects/${pid}/requirements/R1`, { value: 'No Version' });
    assert.equal(missingReqPatch.status, 400);
    assert.equal(missingReqPatch.data.code, 'VERSION_REQUIRED');

    const missingReqAdd = await editor.client.post(`/api/projects/${pid}/requirements`, { name: 'Clause' });
    assert.equal(missingReqAdd.status, 400);
    assert.equal(missingReqAdd.data.code, 'VERSION_REQUIRED');

    const missingDel = await owner.client.del(`/api/projects/${pid}`);
    assert.equal(missingDel.status, 400);
    assert.equal(missingDel.data.code, 'VERSION_REQUIRED');

    const fresh = (await owner.client.get(`/api/projects/${pid}`)).data.project;
    // Strip version from project payload to confirm stateless bypass is blocked for persisted projects
    const { version: _omitted, ...projNoVersion } = fresh;
    const missingScope = await editor.client.post('/api/validate-scope', { project: projNoVersion });
    assert.equal(missingScope.status, 400);
    assert.equal(missingScope.data.code, 'VERSION_REQUIRED');

    const missingBrief = await editor.client.post('/api/generate-brief', { project: projNoVersion });
    assert.equal(missingBrief.status, 400);
    assert.equal(missingBrief.data.code, 'VERSION_REQUIRED');

    const missingReply = await editor.client.post('/api/process-reply', {
      project: projNoVersion,
      text: 'Launch by October 20, 2026.',
    });
    assert.equal(missingReply.status, 400);
    assert.equal(missingReply.data.code, 'VERSION_REQUIRED');

    // 2. Two users submit concurrent edits with the same expectedVersion = 1; only one succeeds
    const edit1 = editor.client.patch(`/api/projects/${pid}/requirements/R1`, {
      value: 'Edit by Bob',
      expectedVersion: 1,
    });
    const edit2 = owner.client.patch(`/api/projects/${pid}/requirements/R1`, {
      value: 'Edit by Alice',
      expectedVersion: 1,
    });
    const [res1, res2] = await Promise.all([edit1, edit2]);
    const statuses = [res1.status, res2.status].sort();
    assert.deepEqual(statuses, [200, 409]);

    const winner = res1.status === 200 ? res1 : res2;
    const loser = res1.status === 409 ? res1 : res2;
    assert.equal(winner.data.project.version, 2);
    assert.equal(loser.data.code, 'VERSION_CONFLICT');

    const latest = (await owner.client.get(`/api/projects/${pid}`)).data.project;
    assert.equal(latest.version, 2);
    const r1 = latest.requirements.find((r) => r.id === 'R1');
    assert.equal(r1.value, res1.status === 200 ? 'Edit by Bob' : 'Edit by Alice');

    // 3. Authoritative server-side state check on apply-updates (forged client requirements ignored)
    const reply = await editor.client.post('/api/process-reply', {
      project: latest,
      text: 'Launch by October 20, 2026.',
      expectedVersion: latest.version,
    });
    assert.equal(reply.status, 200);
    const deadlineProp = reply.data.project.proposals[0];
    assert.ok(deadlineProp);

    const applyStale = await owner.client.post('/api/apply-updates', {
      project: { ...reply.data.project, version: 1 },
      proposal: { ...deadlineProp, decision: 'accepted' },
      approved: true,
      expectedVersion: 1,
    });
    assert.equal(applyStale.status, 409);
    assert.equal(applyStale.data.code, 'VERSION_CONFLICT');

    // Forge client-sent requirements with deleted items and tampered values -> server ignores them and uses DB state
    const applyAuth = await owner.client.post('/api/apply-updates', {
      project: { id: pid, requirements: [], version: reply.data.project.version },
      proposal: { ...deadlineProp, proposedValue: 'FORGED 2099', decision: 'accepted' },
      approved: true,
      expectedVersion: reply.data.project.version,
    });
    assert.equal(applyAuth.status, 200);
    const updatedR1 = applyAuth.data.project.requirements.find((r) => r.id === 'R1');
    assert.ok(updatedR1, 'Authoritative R1 must be preserved regardless of empty client array');
    const forgedMatch = applyAuth.data.project.requirements.some((r) => r.value === 'FORGED 2099');
    assert.equal(forgedMatch, false, 'Tampered client proposal value must never overwrite DB proposal');
  } finally {
    await srv.close();
  }
});

test('Deleted persisted project returns 404 PROJECT_NOT_FOUND (no stateless 200 fallback) while explicit stateless requests succeed', async () => {
  const ctx = await setupCollabScenario();
  const { srv, owner, editor } = ctx;
  const pid = ctx.project.id;

  try {
    // Editor loads project and processes a reply so there is a proposal in memory
    const rep = await editor.client.post('/api/process-reply', {
      projectId: pid,
      project: ctx.project,
      text: 'Launch by October 20, 2026.',
      expectedVersion: ctx.project.version,
    });
    assert.equal(rep.status, 200);
    const snapshot = rep.data.project;
    const prop = snapshot.proposals[0];
    assert.ok(prop);

    // Owner deletes the project
    const del = await owner.client.del(`/api/projects/${pid}?version=${snapshot.version}`);
    assert.equal(del.status, 200);

    // Previously authorized Editor attempts persisted operations -> all MUST return 404 PROJECT_NOT_FOUND
    for (const [label, fn] of [
      [
        'generate-brief (explicit projectId)',
        () => editor.client.post('/api/generate-brief', { projectId: pid, project: snapshot, expectedVersion: snapshot.version }),
      ],
      [
        'generate-brief (project.id + version only)',
        () => editor.client.post('/api/generate-brief', { project: snapshot }),
      ],
      [
        'validate-scope',
        () => editor.client.post('/api/validate-scope', { projectId: pid, project: snapshot, expectedVersion: snapshot.version }),
      ],
      [
        'process-reply',
        () => editor.client.post('/api/process-reply', { projectId: pid, project: snapshot, text: 'Another update', expectedVersion: snapshot.version }),
      ],
      [
        'apply-updates',
        () => editor.client.post('/api/apply-updates', { projectId: pid, project: snapshot, proposal: { ...prop, decision: 'accepted' }, approved: true, expectedVersion: snapshot.version }),
      ],
      [
        'apply-updates (project.id only, without top-level projectId)',
        () => owner.client.post('/api/apply-updates', { project: snapshot, proposal: { ...prop, decision: 'accepted' }, approved: true }),
      ],
    ]) {
      const r = await fn();
      assert.equal(r.status, 404, `${label} expected 404, got ${r.status}`);
      assert.equal(r.data.code, 'PROJECT_NOT_FOUND', `${label} expected PROJECT_NOT_FOUND`);
    }

    // DB must remain completely empty after rejected calls
    assert.equal((await srv.db.query('SELECT id FROM projects')).rows.length, 0);
    assert.equal((await srv.db.query('SELECT id FROM requirements')).rows.length, 0);

    // Explicit stateless requests (no UUID project id, no version, no projectId) still work cleanly
    const statelessProj = {
      id: 'proj_stateless_demo',
      name: 'Stateless Demo',
      messages: [{ id: 'msg_1', text: 'Build a website for our shop.' }],
      requirements: [
        {
          id: 'R1',
          key: 'deliverable',
          name: 'Deliverable type',
          value: 'website',
          status: 'confirmed',
          scope: 'included',
          category: 'Deliverables',
          evidence: [{ messageId: 'msg_1', quote: 'website', start: 8, end: 15 }],
          history: [],
        },
        {
          id: 'R2',
          key: 'deadline',
          name: 'Deadline',
          value: '',
          status: 'missing',
          scope: 'pending',
          category: 'Deadline',
          evidence: [],
          history: [],
        },
      ],
    };

    const stScope = await editor.client.post('/api/validate-scope', { project: statelessProj });
    assert.equal(stScope.status, 200);
    assert.equal(stScope.data.project, undefined);

    const stBrief = await editor.client.post('/api/generate-brief', { project: statelessProj });
    assert.equal(stBrief.status, 200);
    assert.equal(stBrief.data.project, undefined);

    const stReply = await editor.client.post('/api/process-reply', {
      project: statelessProj,
      text: 'Launch by October 20, 2026.',
      messageId: 'msg_2',
    });
    assert.equal(stReply.status, 200);
    assert.ok(stReply.data.proposals.length >= 1);

    const stApply = await editor.client.post('/api/apply-updates', {
      project: {
        ...statelessProj,
        messages: [...statelessProj.messages, { id: 'msg_2', text: 'Launch by October 20, 2026.' }],
      },
      proposal: { ...stReply.data.proposals[0], decision: 'accepted' },
      approved: true,
    });
    assert.equal(stApply.status, 200);
  } finally {
    await srv.close();
  }
});
