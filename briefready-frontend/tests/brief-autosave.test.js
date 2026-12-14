import test from 'node:test';
import assert from 'node:assert/strict';
import { effectiveBrief } from '../src/utils/brief.js';
import { createSerializedBriefSaver } from '../src/utils/briefAutosave.js';

function makeBaseProject(overrides = {}) {
  return {
    id: 'proj_brief_test',
    name: 'UrbanCart',
    version: 1,
    briefBase: {
      fields: {
        name: 'UrbanCart',
        overview: 'Initial overview',
        deliverables: '- Website',
        features: 'To be confirmed',
        constraints: 'To be confirmed',
        deadline: 'To be confirmed',
        responsibilities: 'To be confirmed',
        milestones: 'To be confirmed',
        acceptance: 'To be confirmed',
        pending: 'To be confirmed',
        excluded: 'To be confirmed',
      },
      source: 'mock',
    },
    briefOverrides: {},
    requirements: [
      { id: 'R1', key: 'deliverable', name: 'Deliverable', value: 'Website', status: 'confirmed', scope: 'included', category: 'Deliverables' },
    ],
    proposals: [],
    ...overrides,
  };
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

test('Brief autosave serializes saves, never races on same expectedVersion, and never overwrites newer typing', async () => {
  const initial = makeBaseProject();
  const calls = [];
  const gates = [];
  const stateLog = [];
  const syncedProjects = [];
  const draftResets = [];

  const saver = createSerializedBriefSaver({
    initialProject: initial,
    debounceMs: 20,
    saveRemote: async (id, patch) => {
      const gate = deferred();
      calls.push({ id, ...patch });
      gates.push(gate);
      return gate.promise;
    },
    onStateChange: (s) => stateLog.push(s.saveState),
    onProjectSynced: (p) => syncedProjects.push(p),
    onDraftReset: (d) => draftResets.push(d),
  });

  try {
    // 1. Rapid edits coalesce into a single first save (v1)
    saver.updateDraft({ ...saver.getSnapshot().draft, overview: 'Draft A1' });
    saver.updateDraft({ ...saver.getSnapshot().draft, overview: 'Draft A2' });
    saver.updateDraft({ ...saver.getSnapshot().draft, overview: 'Draft A3' });

    await new Promise((r) => setTimeout(r, 40));
    assert.equal(calls.length, 1, 'Rapid edits before debounce must coalesce into 1 request');
    assert.equal(calls[0].expectedVersion, 1);
    assert.equal(calls[0].briefOverrides.overview, 'Draft A3');

    // 2. User types during in-flight save -> must NOT dispatch parallel request or lose keystrokes
    saver.updateDraft({ ...saver.getSnapshot().draft, overview: 'Draft B1 (in-flight typing)' });
    assert.equal(calls.length, 1, 'Second request must wait while first save is in flight');

    // Also test manual flush/Save pressed during in-flight save -> queued sequentially, not parallel
    const flushPromise = saver.flush({ silent: false });
    assert.equal(calls.length, 1, 'Manual save during in-flight save must not double-send v1');

    // 3. First save completes returning v2 -> must stay 'saving', preserve Draft B1, and dispatch v2 immediately
    const projV2 = { ...initial, version: 2, briefOverrides: { overview: 'Draft A3' } };
    gates[0].resolve({ project: projV2 });
    await new Promise((r) => setTimeout(r, 10));

    assert.equal(calls.length, 2);
    assert.equal(calls[1].expectedVersion, 2, 'Queued save must increment to updated server version 2');
    assert.equal(calls[1].briefOverrides.overview, 'Draft B1 (in-flight typing)');
    assert.equal(saver.getSnapshot().draft.overview, 'Draft B1 (in-flight typing)', 'Server response v2 must NOT overwrite newer typing');
    assert.equal(draftResets.length, 0, 'Newer local draft must not be reset while typing/saving');

    // 4. Second save completes returning v3 -> state becomes 'saved'
    const projV3 = { ...initial, version: 3, briefOverrides: { overview: 'Draft B1 (in-flight typing)' } };
    gates[1].resolve({ project: projV3 });
    await flushPromise;

    assert.equal(saver.getSnapshot().saveState, 'saved');
    assert.equal(saver.getSnapshot().project.version, 3);
    assert.deepEqual(syncedProjects.map((p) => p.version), [2, 3]);
    assert.equal(stateLog.filter((s) => s === 'saved').length, 1, 'Must only enter saved state after latest draft settles');
  } finally {
    saver.dispose();
  }
});

test('Brief autosave preserves draft, disables retries, and surfaces 409/403/404/500 errors accurately', async () => {
  for (const errCase of [
    { status: 409, code: 'VERSION_CONFLICT', message: 'Project was modified concurrently.', expectConflict: true },
    { status: 403, code: 'FORBIDDEN', message: 'You do not have permission.', expectConflict: false },
    { status: 404, code: 'PROJECT_NOT_FOUND', message: 'Project not found.', expectConflict: false },
    { status: 500, code: 'INTERNAL_ERROR', message: 'Server error.', expectConflict: false },
  ]) {
    const initial = makeBaseProject({ version: 2 });
    const errors = [];
    let callCount = 0;

    const saver = createSerializedBriefSaver({
      initialProject: initial,
      debounceMs: 10,
      saveRemote: async () => {
        callCount += 1;
        const err = new Error(errCase.message);
        err.status = errCase.status;
        err.code = errCase.code;
        throw err;
      },
      onSaveError: (e, meta) => errors.push({ e, meta }),
    });

    try {
      saver.updateDraft({ ...saver.getSnapshot().draft, overview: 'Unsaved local edit' });
      await new Promise((r) => setTimeout(r, 35));

      const snap = saver.getSnapshot();
      assert.equal(callCount, 1, `Should not retry infinitely on ${errCase.status}`);
      assert.equal(snap.saveState, 'error');
      assert.equal(snap.error, errCase.message);
      assert.equal(snap.conflictError, errCase.expectConflict);
      assert.equal(snap.draft.overview, 'Unsaved local edit', 'User draft must be preserved after failure');
      assert.equal(errors.length, 1);

      // External project update arriving while user has errored draft must NOT wipe the user's draft
      saver.syncExternalProject({ ...initial, version: 4, briefOverrides: { overview: 'Other user edit' } });
      assert.equal(saver.getSnapshot().draft.overview, 'Unsaved local edit');

      // Explicit Reload latest resets draft cleanly to fresh server state
      saver.syncExternalProject({ ...initial, version: 4, briefOverrides: { overview: 'Other user edit' } }, { forceReset: true });
      assert.equal(saver.getSnapshot().saveState, 'saved');
      assert.equal(saver.getSnapshot().draft.overview, 'Other user edit');
      assert.equal(saver.getSnapshot().project.version, 4);
    } finally {
      saver.dispose();
    }
  }
});

test('React StrictMode remount (dispose + activate) does not disable autosave and persists edits for reload', async () => {
  const initial = makeBaseProject({ id: 'proj_strict_repro', version: 1 });
  const savedStore = new Map([[initial.id, initial]]);
  const calls = [];

  const saver = createSerializedBriefSaver({
    initialProject: initial,
    debounceMs: 15,
    saveRemote: async (id, payload) => {
      calls.push({ id, ...payload });
      const cur = savedStore.get(id);
      const updated = {
        ...cur,
        name: payload.name,
        briefOverrides: payload.briefOverrides,
        version: cur.version + 1,
      };
      savedStore.set(id, updated);
      return { project: updated };
    },
  });

  // Simulate React 18 StrictMode double-invoke: mount -> cleanup dispose -> remount activate
  saver.activate();
  saver.dispose({ flushPending: true });
  assert.equal(calls.length, 0, 'Simulated StrictMode cleanup on clean draft must not send PATCH');
  saver.activate();

  try {
    saver.updateDraft({ ...saver.getSnapshot().draft, overview: 'Persisted across StrictMode & reload' });
    assert.equal(saver.getSnapshot().saveState, 'saving', 'Must never display saved while debounce is pending');

    await new Promise((r) => setTimeout(r, 45));
    assert.equal(calls.length, 1);
    assert.equal(calls[0].id, 'proj_strict_repro');
    assert.equal(calls[0].expectedVersion, 1);
    assert.equal(saver.getSnapshot().saveState, 'saved');
    assert.equal(saver.getSnapshot().project.version, 2);

    // Simulate full page reload hydrating from backend store into effectiveBrief()
    const reloaded = savedStore.get('proj_strict_repro');
    assert.equal(effectiveBrief(reloaded).overview, 'Persisted across StrictMode & reload');
  } finally {
    saver.dispose();
  }
});

test('Autosave refuses to mark saved when response lacks confirmed project object, and flushes dirty draft on unmount', async () => {
  // 1. Missing project object in response must surface error, never fake saved
  const badResSaver = createSerializedBriefSaver({
    initialProject: makeBaseProject({ version: 1 }),
    debounceMs: 10,
    saveRemote: async () => ({ ok: true }),
  });

  badResSaver.updateDraft({ ...badResSaver.getSnapshot().draft, overview: 'Draft kept on invalid response' });
  await new Promise((r) => setTimeout(r, 35));
  assert.equal(badResSaver.getSnapshot().saveState, 'error');
  assert.equal(badResSaver.getSnapshot().draft.overview, 'Draft kept on invalid response');
  badResSaver.dispose();

  // 2. Navigating away before debounce fires flushes dirty edit and updates synced project callback
  const initial = makeBaseProject({ id: 'proj_unmount_flush', version: 1 });
  const synced = [];
  const stateAfterDispose = [];
  let mounted = true;
  const unmountSaver = createSerializedBriefSaver({
    initialProject: initial,
    debounceMs: 200,
    saveRemote: async (id, payload) => ({
      project: { ...initial, id, name: payload.name, briefOverrides: payload.briefOverrides, version: 2 },
    }),
    onProjectSynced: (p) => synced.push(p),
    onStateChange: (s) => {
      if (!mounted) stateAfterDispose.push(s);
    },
  });

  unmountSaver.updateDraft({ ...unmountSaver.getSnapshot().draft, overview: 'Flushed on route change' });
  mounted = false;
  unmountSaver.dispose({ flushPending: true });
  await new Promise((r) => setTimeout(r, 25));

  assert.equal(synced.length, 1);
  assert.equal(synced[0].version, 2);
  assert.equal(synced[0].briefOverrides.overview, 'Flushed on route change');
  assert.equal(stateAfterDispose.length, 0, 'Must not emit local state changes after unmount');
});
