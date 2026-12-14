import { buildBrief, effectiveBrief } from './brief.js';

function draftsEqual(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (const k of keysA) {
    if (a[k] !== b[k]) return false;
  }
  return true;
}

export function buildBriefPatchPayload(draft, project) {
  const generated = project?.briefBase?.fields || buildBrief(project);
  const overrides = {};
  Object.keys(draft || {}).forEach((k) => {
    if (k !== 'name' && draft[k] !== generated[k]) {
      overrides[k] = draft[k];
    }
  });
  return {
    name: String(draft?.name || '').trim() || project?.name || 'Untitled Project',
    briefOverrides: overrides,
  };
}

/**
 * Serialized brief autosave & manual save coordinator.
 *
 * Guarantees:
 * - At most one persistence request is in-flight at a time.
 * - Latest draft and latest authoritative project/version are tracked in mutable state.
 * - Rapid keystrokes or edits typed during an in-flight save are coalesced and queued
 *   to run strictly sequentially using the updated `version` returned by the previous save.
 * - Older responses never overwrite newer typing, and saveState stays `'saving'`/`'dirty'`
 *   if the user kept typing after a snapshot was dispatched.
 * - Errors (403, 404, 409 VERSION_CONFLICT, 500) preserve the user's draft and stop retrying.
 */
export function createSerializedBriefSaver({
  initialProject,
  saveRemote,
  debounceMs = 650,
  onStateChange = () => {},
  onProjectSynced = () => {},
  onDraftReset = () => {},
  onSaveSuccess = () => {},
  onSaveError = () => {},
}) {
  let latestProject = initialProject;
  let latestDraft = effectiveBrief(initialProject);
  let lastSavedDraft = { ...latestDraft };
  let saveState = 'saved'; // 'saved' | 'saving' | 'dirty' | 'error'
  let error = '';
  let conflictError = false;

  let inFlight = false;
  let queuedSave = null; // null | { silent: boolean }
  let activePromise = null;
  let debounceTimer = null;
  let disposed = false;
  let flushOnDispose = false;

  function emitState() {
    if (disposed) return;
    onStateChange({
      saveState,
      error,
      conflictError,
      inFlight,
      version: latestProject?.version,
    });
  }

  function clearDebounce() {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
  }

  async function runSaveQueue(initialSilent) {
    inFlight = true;
    queuedSave = { silent: initialSilent };

    try {
      while (queuedSave && (!disposed || flushOnDispose)) {
        const { silent } = queuedSave;
        queuedSave = null;

        const draftSnapshot = { ...latestDraft };
        const projectAtDispatch = latestProject;
        const patch = buildBriefPatchPayload(draftSnapshot, projectAtDispatch);

        saveState = 'saving';
        error = '';
        conflictError = false;
        emitState();

        try {
          const res = await saveRemote(projectAtDispatch.id, {
            ...patch,
            expectedVersion: projectAtDispatch.version,
          });
          if (!res?.project?.id) {
            throw new Error('Server did not confirm persisted brief state.');
          }

          latestProject = res.project;
          lastSavedDraft = draftSnapshot;
          onProjectSynced(res.project);

          const userEditedDuringFlight = !draftsEqual(latestDraft, draftSnapshot);
          if (disposed && !flushOnDispose) return;

          // If user typed while save was in-flight, immediately queue/run next serialized save
          if (userEditedDuringFlight) {
            if (!queuedSave) {
              queuedSave = { silent: true };
            }
            saveState = 'saving';
            emitState();
            continue;
          }

          if (!queuedSave) {
            saveState = 'saved';
            error = '';
            conflictError = false;
            emitState();
            if (!silent && !disposed) {
              onSaveSuccess(res.project);
            }
          }
        } catch (e) {
          // Stop queued retries cleanly so we never loop endlessly on 403/404/409/500
          queuedSave = null;
          flushOnDispose = false;
          saveState = 'error';
          error = e?.message || 'Failed to save brief to server.';
          conflictError = e?.status === 409 || e?.code === 'VERSION_CONFLICT';
          if (disposed) return;
          emitState();
          onSaveError(e, { isConflict: conflictError, silent });
          return;
        }
      }
    } finally {
      inFlight = false;
      activePromise = null;
      flushOnDispose = false;
    }
  }

  function flush({ silent = false } = {}) {
    clearDebounce();
    if (disposed) return Promise.resolve();
    if (inFlight) {
      queuedSave = { silent: queuedSave ? queuedSave.silent && silent : silent };
      saveState = 'saving';
      emitState();
      return activePromise;
    }
    activePromise = runSaveQueue(silent);
    return activePromise;
  }

  function updateDraft(nextDraft, { autoSave = true } = {}) {
    if (disposed) return;
    latestDraft = { ...nextDraft };
    error = '';
    conflictError = false;

    if (autoSave) {
      saveState = 'saving';
      emitState();
      clearDebounce();
      if (!inFlight) {
        debounceTimer = setTimeout(() => {
          debounceTimer = null;
          flush({ silent: true });
        }, debounceMs);
      } else {
        // Keep coalescing in queue while current request runs; no overlapping timer race
        queuedSave = { silent: queuedSave ? queuedSave.silent : true };
      }
    } else {
      clearDebounce();
      saveState = draftsEqual(latestDraft, lastSavedDraft) ? 'saved' : 'dirty';
      emitState();
    }
  }

  function syncExternalProject(nextProject, { forceReset = false } = {}) {
    if (!nextProject || disposed) return;
    const prevVersion = latestProject?.version;
    const prevBase = latestProject?.briefBase;
    latestProject = nextProject;

    if (forceReset) {
      clearDebounce();
      queuedSave = null;
      latestDraft = effectiveBrief(nextProject);
      lastSavedDraft = { ...latestDraft };
      saveState = 'saved';
      error = '';
      conflictError = false;
      onDraftReset({ ...latestDraft });
      emitState();
      return;
    }

    // Never overwrite user's unsaved/in-flight/errored typing on external updates
    const isCleanAndIdle = !inFlight && !queuedSave && !debounceTimer && saveState === 'saved';
    if (isCleanAndIdle && (nextProject.version !== prevVersion || nextProject.briefBase !== prevBase)) {
      latestDraft = effectiveBrief(nextProject);
      lastSavedDraft = { ...latestDraft };
      onDraftReset({ ...latestDraft });
      emitState();
    }
  }

  function getSnapshot() {
    return {
      draft: { ...latestDraft },
      project: latestProject,
      saveState,
      error,
      conflictError,
      inFlight,
    };
  }

  function hasUnsavedChanges() {
    return !draftsEqual(latestDraft, lastSavedDraft);
  }

  function activate() {
    disposed = false;
    flushOnDispose = false;
  }

  function dispose({ flushPending = false } = {}) {
    clearDebounce();
    disposed = true;
    if (flushPending && hasUnsavedChanges()) {
      flushOnDispose = true;
      if (!inFlight) {
        activePromise = runSaveQueue(true);
        activePromise.catch(() => {});
      } else {
        queuedSave = { silent: queuedSave ? queuedSave.silent : true };
      }
    } else {
      flushOnDispose = false;
      queuedSave = null;
    }
  }

  return {
    updateDraft,
    flush,
    syncExternalProject,
    hasUnsavedChanges,
    activate,
    getSnapshot,
    dispose,
  };
}
