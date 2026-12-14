import crypto from 'node:crypto';
import { AppError } from '../utils/errors.js';
import { DEMO_PROJECT_ID, DEMO_USER_ID } from '../db/seedDemo.js';
import { validateAndApplyApprovedUpdate } from '../validation/schemas.js';

export const ROLE_RANK = Object.freeze({
  viewer: 1,
  editor: 2,
  owner: 3,
});

function extractUserId(actorOrId) {
  return typeof actorOrId === 'string' ? actorOrId : actorOrId?.id || '';
}

function extractActorMeta(actorOrId) {
  if (!actorOrId || typeof actorOrId === 'string') {
    return { id: extractUserId(actorOrId) || null, name: null, email: null };
  }
  return {
    id: actorOrId.id || null,
    name: actorOrId.name || null,
    email: actorOrId.email || null,
  };
}

export function parseExpectedVersion(rawVersion) {
  if (rawVersion === undefined || rawVersion === null || rawVersion === '') {
    throw new AppError(400, 'VERSION_REQUIRED', 'expectedVersion is required for persisted project updates.');
  }
  const normalized =
    typeof rawVersion === 'string'
      ? rawVersion.trim().replace(/^W\//i, '').replace(/^"(.*)"$/, '$1')
      : rawVersion;
  const num = Number(normalized);
  if (!Number.isInteger(num) || num < 1) {
    throw new AppError(400, 'INVALID_VERSION', 'expectedVersion must be a positive integer.');
  }
  return num;
}

function assertVersionMatches(row, expectedVersion) {
  const expected = parseExpectedVersion(expectedVersion);
  if (Number(row.version) !== expected) {
    throw new AppError(
      409,
      'VERSION_CONFLICT',
      `Project was modified concurrently (expected version ${expected}, current version ${row.version}). Reload the latest project state and retry.`
    );
  }
  return expected;
}

function computeProjectStatus(requirements, proposals) {
  const hasConflict = requirements.some((r) => r.status === 'conflict');
  if (hasConflict) return 'Conflict to resolve';
  const hasPendingProp = proposals.some((p) => p.decision === 'pending');
  if (hasPendingProp) return 'Reply review pending';
  const hasOpen = requirements.some((r) => ['missing', 'unclear', 'proposed', 'deferred'].includes(r.status));
  if (hasOpen) return 'Needs clarification';
  return 'Brief ready';
}

function parseJsonCol(val, fallback) {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'string') {
    try {
      return JSON.parse(val);
    } catch {
      return fallback;
    }
  }
  return val;
}

function hydrateProject(row, messages, requirements, proposals, historyRows) {
  const historyByReq = new Map();
  for (const h of historyRows) {
    const list = historyByReq.get(h.req_id) || [];
    list.push({
      id: h.id,
      event: h.event,
      oldValue: h.old_value,
      newValue: h.new_value,
      sourceMessageId: h.source_message_id,
      quote: h.quote,
      actor: h.actor,
      actorUserId: h.actor_user_id || null,
      actorName: h.actor_name || null,
      actorEmail: h.actor_email || null,
      proposedBy: h.proposed_by,
      superseded: Boolean(h.superseded),
      statusFrom: h.status_from,
      statusTo: h.status_to,
      timestamp: new Date(h.created_at).toISOString(),
    });
    historyByReq.set(h.req_id, list);
  }

  return {
    id: row.id,
    ownerId: row.owner_id,
    version: Number(row.version ?? 1),
    currentUserRole: row.current_user_role || row.member_role || 'owner',
    name: row.name,
    category: row.category,
    source: row.source,
    fallbackReason: row.fallback_reason || null,
    analysisDuration: row.analysis_duration || null,
    briefBase: parseJsonCol(row.generated_brief, null),
    briefOverrides: parseJsonCol(row.brief_overrides, {}),
    scopeCheck: parseJsonCol(row.scope_check, null),
    status: row.status,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
    messages: messages.map((m) => ({
      id: m.id,
      type: m.message_type,
      text: m.text,
      unmatched: parseJsonCol(m.unmatched, []),
      source: m.source || undefined,
      fallbackReason: m.fallback_reason || null,
      createdAt: new Date(m.created_at).toISOString(),
    })),
    requirements: requirements.map((r) => ({
      id: r.id,
      key: r.req_key,
      name: r.name,
      value: r.value || '',
      status: r.status,
      scope: r.scope,
      lifecycleStatus: r.lifecycle_status || r.status,
      category: r.category,
      priority: r.priority || 'medium',
      confidence: r.confidence ?? null,
      notes: r.notes || r.explanation || '',
      explanation: r.explanation || '',
      question: r.question || null,
      evidence: parseJsonCol(r.evidence, []),
      history: historyByReq.get(r.id) || [],
    })),
    proposals: proposals.map((p) => ({
      id: p.id,
      messageId: p.message_id,
      type: p.proposal_type,
      reqId: p.req_id || null,
      key: p.req_key,
      reqName: p.req_name,
      category: p.category,
      previousValue: p.previous_value,
      previousStatus: p.previous_status,
      previousQuote: p.previous_quote,
      proposedValue: p.proposed_value,
      proposedStatus: p.proposed_status,
      proposedScope: p.proposed_scope,
      quote: p.quote,
      start: p.source_start ?? 0,
      end: p.source_end ?? 0,
      explanation: p.explanation,
      action: p.action,
      question: p.question || null,
      decision: p.decision,
      reviewedBy: p.reviewed_by || null,
      source: p.source,
      createdAt: new Date(p.created_at).toISOString(),
      decidedAt: p.reviewed_at ? new Date(p.reviewed_at).toISOString() : undefined,
    })),
  };
}

export function createProjectRepo(db) {
  /**
   * Centralized authorization check for all persisted project operations.
   * Queries `project_members` while preserving backwards compatibility with `projects.owner_id`.
   * Missing membership NEVER defaults to owner; non-members receive 403 FORBIDDEN.
   */
  async function assertProjectRole(projectId, userId, minRole = 'viewer', tx = db, { lock = false } = {}) {
    if (!ROLE_RANK[minRole]) {
      throw new AppError(500, 'INTERNAL_ERROR', `Invalid required role "${minRole}".`);
    }
    const uid = extractUserId(userId);
    const res = await tx.query(
      `SELECT * FROM projects WHERE id = $1${lock ? ' FOR UPDATE' : ''}`,
      [projectId]
    );
    const row = res.rows[0];
    if (!row) {
      throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
    }

    const memRes = await tx.query(
      'SELECT role FROM project_members WHERE project_id = $1 AND user_id = $2',
      [projectId, uid]
    );
    const memberRole = memRes.rows[0]?.role || null;
    const effectiveRole = row.owner_id === uid ? 'owner' : memberRole;

    if (!effectiveRole || ROLE_RANK[effectiveRole] < ROLE_RANK[minRole]) {
      throw new AppError(403, 'FORBIDDEN', 'You do not have permission to perform this action on this project.');
    }

    return { row: { ...row, current_user_role: effectiveRole }, role: effectiveRole };
  }

  async function assertOwnedProject(projectId, userId, tx = db) {
    const { row } = await assertProjectRole(projectId, userId, 'owner', tx);
    return row;
  }

  async function hydrateOne(projectRow, tx = db, role = null) {
    const pid = projectRow.id;
    const [msgs, reqs, props, hist] = await Promise.all([
      tx.query('SELECT * FROM project_messages WHERE project_id = $1 ORDER BY created_at ASC, id ASC', [pid]),
      tx.query('SELECT * FROM requirements WHERE project_id = $1 ORDER BY sort_order ASC, id ASC', [pid]),
      tx.query('SELECT * FROM proposed_updates WHERE project_id = $1 ORDER BY created_at ASC, id ASC', [pid]),
      tx.query('SELECT * FROM change_history WHERE project_id = $1 ORDER BY created_at ASC, id ASC', [pid]),
    ]);
    const rowWithRole = role ? { ...projectRow, current_user_role: role } : projectRow;
    return hydrateProject(rowWithRole, msgs.rows, reqs.rows, props.rows, hist.rows);
  }

  async function listForUser(userId) {
    const uid = extractUserId(userId);
    const memRes = await db.query(
      'SELECT project_id, role FROM project_members WHERE user_id = $1',
      [uid]
    );
    const roleByProject = new Map(memRes.rows.map((m) => [m.project_id, m.role]));
    const memberIds = [...roleByProject.keys()];

    const projRes = memberIds.length
      ? await db.query(
          `SELECT * FROM projects
           WHERE owner_id = $1 OR id IN (${memberIds.map((_, idx) => `$${idx + 2}`).join(', ')})
           ORDER BY updated_at DESC, created_at DESC`,
          [uid, ...memberIds]
        )
      : await db.query(
          'SELECT * FROM projects WHERE owner_id = $1 ORDER BY updated_at DESC, created_at DESC',
          [uid]
        );

    const out = [];
    for (const row of projRes.rows) {
      const role = row.owner_id === uid ? 'owner' : roleByProject.get(row.id) || 'viewer';
      out.push(await hydrateOne(row, db, role));
    }
    return out;
  }

  async function getByIdForUser(projectId, userId, minRole = 'viewer') {
    const { row, role } = await assertProjectRole(projectId, userId, minRole);
    return hydrateOne(row, db, role);
  }

  async function listByOwner(userId) {
    return listForUser(userId);
  }

  async function getByIdForOwner(projectId, userId) {
    return getByIdForUser(projectId, userId, 'viewer');
  }

  async function insertRequirementRow(tx, projectId, r, sortOrder, defaultActor = null) {
    const ev = Array.isArray(r.evidence) ? r.evidence : [];
    const first = ev[0] || null;
    await tx.query(
      `INSERT INTO requirements (
         project_id, id, req_key, name, value, status, scope, lifecycle_status,
         category, priority, confidence, notes, explanation, question,
         source_excerpt, source_start, source_end, evidence, sort_order
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)`,
      [
        projectId,
        r.id,
        r.key || r.id,
        r.name,
        r.value || '',
        r.status,
        r.scope || (r.status === 'confirmed' ? 'included' : 'pending'),
        r.lifecycleStatus || r.status,
        r.category || 'Scope',
        r.priority || 'medium',
        typeof r.confidence === 'number' ? r.confidence : null,
        r.notes || r.explanation || '',
        r.explanation || '',
        r.question || null,
        first?.quote || null,
        Number.isInteger(first?.start) ? first.start : null,
        Number.isInteger(first?.end) ? first.end : null,
        JSON.stringify(ev),
        sortOrder,
      ]
    );

    const fallbackMeta = extractActorMeta(defaultActor);
    for (const h of r.history || []) {
      const histActor = h.actor || 'system';
      const isUserEvent = histActor === 'user';
      await tx.query(
        `INSERT INTO change_history (
           id, project_id, req_id, event, old_value, new_value, source_message_id,
           quote, actor, actor_user_id, actor_name, actor_email, proposed_by, superseded, status_from, status_to, created_at
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
        [
          `hist_${crypto.randomUUID()}`,
          projectId,
          r.id,
          h.event || 'extracted',
          h.oldValue ?? null,
          h.newValue ?? null,
          h.sourceMessageId ?? null,
          h.quote ?? null,
          histActor,
          h.actorUserId ?? (isUserEvent ? fallbackMeta.id : null),
          h.actorName ?? (isUserEvent ? fallbackMeta.name : null),
          h.actorEmail ?? (isUserEvent ? fallbackMeta.email : null),
          h.proposedBy ?? null,
          Boolean(h.superseded),
          h.statusFrom ?? null,
          h.statusTo ?? null,
          h.timestamp ? new Date(h.timestamp) : new Date(),
        ]
      );
    }
  }

  async function createForOwner(userOrId, payload) {
    const userId = extractUserId(userOrId);
    const projectId =
      typeof payload.id === 'string' && payload.id.trim()
        ? payload.id.trim()
        : `proj_${crypto.randomUUID()}`;
    const messages = Array.isArray(payload.messages) && payload.messages.length
      ? payload.messages
      : [{ id: 'msg_1', type: 'original', text: payload.text || payload.originalRequest || '' }];
    const originalText = messages[0]?.text || '';
    const requirements = Array.isArray(payload.requirements) ? payload.requirements : [];
    const proposals = Array.isArray(payload.proposals) ? payload.proposals : [];
    const status = computeProjectStatus(requirements, proposals);

    return db.withTransaction(async (tx) => {
      // Prevent hijacking an existing project ID owned by someone else
      const existing = await tx.query('SELECT id, owner_id FROM projects WHERE id = $1', [projectId]);
      const finalId = existing.rows.length > 0 ? `proj_${crypto.randomUUID()}` : projectId;

      const projRes = await tx.query(
        `INSERT INTO projects (
           id, owner_id, name, category, original_request, source, fallback_reason,
           analysis_duration, generated_brief, brief_overrides, scope_check, status, version
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,1)
         RETURNING *`,
        [
          finalId,
          userId,
          String(payload.name || 'Untitled Project').trim().slice(0, 140),
          String(payload.category || 'General').trim().slice(0, 80),
          originalText,
          payload.source === 'mock' ? 'mock' : 'ai',
          payload.fallbackReason || null,
          payload.analysisDuration || null,
          payload.briefBase ? JSON.stringify(payload.briefBase) : null,
          JSON.stringify(payload.briefOverrides || {}),
          payload.scopeCheck ? JSON.stringify(payload.scopeCheck) : null,
          status,
        ]
      );

      await tx.query(
        `INSERT INTO project_members (project_id, user_id, role, added_by)
         VALUES ($1, $2, 'owner', $2)
         ON CONFLICT (project_id, user_id) DO NOTHING`,
        [finalId, userId]
      );

      for (const m of messages) {
        await tx.query(
          `INSERT INTO project_messages (project_id, id, message_type, text, unmatched, source, fallback_reason, created_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [
            finalId,
            m.id,
            m.type || 'original',
            m.text || '',
            JSON.stringify(m.unmatched || []),
            m.source || null,
            m.fallbackReason || null,
            m.createdAt ? new Date(m.createdAt) : new Date(),
          ]
        );
      }

      for (let i = 0; i < requirements.length; i += 1) {
        await insertRequirementRow(tx, finalId, requirements[i], i, userOrId);
      }

      for (const p of proposals) {
        await tx.query(
          `INSERT INTO proposed_updates (
             project_id, id, message_id, req_id, proposal_type, req_key, req_name, category,
             previous_value, previous_status, previous_quote, proposed_value, proposed_status,
             proposed_scope, quote, source_start, source_end, explanation, action, question,
             decision, source
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)`,
          [
            finalId,
            p.id,
            p.messageId || 'msg_2',
            p.reqId || null,
            p.type,
            p.key || null,
            p.reqName || 'Requirement',
            p.category || 'Scope',
            p.previousValue ?? null,
            p.previousStatus ?? null,
            p.previousQuote ?? null,
            p.proposedValue ?? '',
            p.proposedStatus || 'confirmed',
            p.proposedScope || 'included',
            p.quote || '',
            p.start ?? 0,
            p.end ?? 0,
            p.explanation || '',
            p.action || '',
            p.question || null,
            p.decision || 'pending',
            p.source || 'ai',
          ]
        );
      }

      return hydrateOne(projRes.rows[0], tx);
    });
  }

  async function bumpProjectVersion(tx, projectId, expectedVersion, setClause = '', setParams = []) {
    const idx1 = setParams.length + 1;
    const idx2 = setParams.length + 2;
    const prefix = setClause ? `${setClause}, ` : '';
    const res = await tx.query(
      `UPDATE projects
       SET ${prefix}version = version + 1, updated_at = NOW()
       WHERE id = $${idx1} AND version = $${idx2}
       RETURNING *`,
      [...setParams, projectId, expectedVersion]
    );
    if (res.rows.length === 0) {
      throw new AppError(
        409,
        'VERSION_CONFLICT',
        'Project was modified concurrently. Reload the latest project state and retry.'
      );
    }
    return res.rows[0];
  }

  async function updateMetadataForUser(projectId, userOrId, patch) {
    return db.withTransaction(async (tx) => {
      const { row: existing, role } = await assertProjectRole(projectId, userOrId, 'editor', tx, { lock: true });
      const expected = assertVersionMatches(existing, patch.expectedVersion);

      const nextName = patch.name !== undefined ? String(patch.name).trim() || existing.name : existing.name;
      const nextBriefBase =
        patch.briefBase !== undefined ? (patch.briefBase ? JSON.stringify(patch.briefBase) : null) : existing.generated_brief;
      const nextOverrides =
        patch.briefOverrides !== undefined
          ? JSON.stringify(patch.briefOverrides || {})
          : existing.brief_overrides;
      const nextScopeCheck =
        patch.scopeCheck !== undefined ? (patch.scopeCheck ? JSON.stringify(patch.scopeCheck) : null) : existing.scope_check;

      const updatedRow = await bumpProjectVersion(
        tx,
        projectId,
        expected,
        'name = $1, generated_brief = $2, brief_overrides = $3, scope_check = $4',
        [
          nextName,
          typeof nextBriefBase === 'string' ? nextBriefBase : nextBriefBase ? JSON.stringify(nextBriefBase) : null,
          typeof nextOverrides === 'string' ? nextOverrides : JSON.stringify(nextOverrides || {}),
          typeof nextScopeCheck === 'string' ? nextScopeCheck : nextScopeCheck ? JSON.stringify(nextScopeCheck) : null,
        ]
      );
      return hydrateOne(updatedRow, tx, role);
    });
  }

  async function saveScopeCheckForUser(projectId, userOrId, { expectedVersion, compute }) {
    return db.withTransaction(async (tx) => {
      const { row: existing, role } = await assertProjectRole(projectId, userOrId, 'editor', tx, { lock: true });
      const expected = assertVersionMatches(existing, expectedVersion);
      const authoritative = await hydrateOne(existing, tx, role);
      const result = compute(authoritative);
      const scopeCheckPayload = { ...result, source: result.source };
      const updatedRow = await bumpProjectVersion(
        tx,
        projectId,
        expected,
        'scope_check = $1',
        [JSON.stringify(scopeCheckPayload)]
      );
      const hydrated = await hydrateOne(updatedRow, tx, role);
      return { result, project: hydrated };
    });
  }

  async function deleteForUser(projectId, userOrId, expectedVersion) {
    const uid = extractUserId(userOrId);
    if (projectId === DEMO_PROJECT_ID || uid === DEMO_USER_ID) {
      throw new AppError(
        403,
        'DEMO_DELETE_FORBIDDEN',
        'The shared demo project cannot be deleted. Use Reset Demo Data to restore its canonical state.'
      );
    }
    return db.withTransaction(async (tx) => {
      const { row: existing } = await assertProjectRole(projectId, userOrId, 'owner', tx, { lock: true });
      const expected = assertVersionMatches(existing, expectedVersion);
      const delRes = await tx.query('DELETE FROM projects WHERE id = $1 AND version = $2 RETURNING id', [projectId, expected]);
      if (delRes.rows.length === 0) {
        throw new AppError(409, 'VERSION_CONFLICT', 'Project was modified concurrently.');
      }
    });
  }

  async function addRequirementForUser(projectId, userOrId, reqData, expectedVersion) {
    const actorMeta = extractActorMeta(userOrId);
    return db.withTransaction(async (tx) => {
      const { row: existing, role } = await assertProjectRole(projectId, userOrId, 'editor', tx, { lock: true });
      const expected = assertVersionMatches(existing, expectedVersion);

      const existingReqs = await tx.query('SELECT id FROM requirements WHERE project_id = $1', [projectId]);
      const maxNum = Math.max(0, ...existingReqs.rows.map((r) => Number(String(r.id).replace(/\D/g, '')) || 0));
      const newReq = {
        ...reqData,
        id: reqData.id && !existingReqs.rows.some((r) => r.id === reqData.id) ? reqData.id : `R${maxNum + 1}`,
      };

      // Claim CAS version first before touching child rows so concurrent losers fail cleanly
      const updatedRow = await bumpProjectVersion(tx, projectId, expected, 'generated_brief = NULL', []);
      await insertRequirementRow(tx, projectId, newReq, existingReqs.rows.length, actorMeta);
      return hydrateOne(updatedRow, tx, role);
    });
  }

  async function updateRequirementManualForUser(projectId, userOrId, reqId, changes, expectedVersion) {
    const actorMeta = extractActorMeta(userOrId);
    return db.withTransaction(async (tx) => {
      const { row: existing, role } = await assertProjectRole(projectId, userOrId, 'editor', tx, { lock: true });
      const expected = assertVersionMatches(existing, expectedVersion);

      const [reqRes, allReqs, allProps] = await Promise.all([
        tx.query('SELECT * FROM requirements WHERE project_id = $1 AND id = $2', [projectId, reqId]),
        tx.query('SELECT id, status FROM requirements WHERE project_id = $1', [projectId]),
        tx.query('SELECT decision FROM proposed_updates WHERE project_id = $1', [projectId]),
      ]);
      const r = reqRes.rows[0];
      if (!r) throw new AppError(404, 'REQUIREMENT_NOT_FOUND', `Requirement "${reqId}" not found.`);

      const nextName = changes.name !== undefined ? String(changes.name).trim() || r.name : r.name;
      const nextValue = changes.value !== undefined ? String(changes.value) : r.value;
      const nextStatus = changes.status ?? r.status;
      const nextScope = nextStatus === 'confirmed' ? (r.scope === 'excluded' ? 'excluded' : 'included') : 'pending';
      const nextProjStatus = computeProjectStatus(
        allReqs.rows.map((row) => (row.id === reqId ? { ...row, status: nextStatus } : row)),
        allProps.rows
      );

      // Claim CAS version first before mutating requirement or change_history
      const updatedRow = await bumpProjectVersion(
        tx,
        projectId,
        expected,
        'generated_brief = NULL, status = $1',
        [nextProjStatus]
      );

      await tx.query(
        `UPDATE requirements
         SET name = $1, value = $2, status = $3, scope = $4, lifecycle_status = $5, updated_at = NOW()
         WHERE project_id = $6 AND id = $7`,
        [nextName, nextValue, nextStatus, nextScope, nextStatus, projectId, reqId]
      );

      await tx.query(
        `INSERT INTO change_history (
           id, project_id, req_id, event, old_value, new_value, actor, actor_user_id, actor_name, actor_email, status_from, status_to
         ) VALUES ($1,$2,$3,'manual_edit',$4,$5,'user',$6,$7,$8,$9,$10)`,
        [
          `hist_${crypto.randomUUID()}`,
          projectId,
          reqId,
          r.value,
          nextValue,
          actorMeta.id,
          actorMeta.name,
          actorMeta.email,
          r.status,
          nextStatus,
        ]
      );

      return hydrateOne(updatedRow, tx, role);
    });
  }

  async function saveReplyAndProposalsForUser(
    projectId,
    userOrId,
    { text, proposals, unmatched, source, expectedVersion }
  ) {
    const actorMeta = extractActorMeta(userOrId);
    return db.withTransaction(async (tx) => {
      const { row: existing, role } = await assertProjectRole(projectId, userOrId, 'editor', tx, { lock: true });
      const expected = assertVersionMatches(existing, expectedVersion);

      const [msgCountRes, allReqs, allProps] = await Promise.all([
        tx.query('SELECT COUNT(*)::int AS cnt FROM project_messages WHERE project_id = $1', [projectId]),
        tx.query('SELECT status FROM requirements WHERE project_id = $1', [projectId]),
        tx.query('SELECT decision FROM proposed_updates WHERE project_id = $1', [projectId]),
      ]);
      const nextMsgNum = Number(msgCountRes.rows[0]?.cnt || 0) + 1;
      const messageId = `msg_${nextMsgNum}`;
      const replyId = `rep_${crypto.randomUUID()}`;
      const simulatedProps = [
        ...allProps.rows,
        ...proposals.map(() => ({ decision: 'pending' })),
      ];
      const nextProjStatus = computeProjectStatus(allReqs.rows, simulatedProps);

      const updatedRow = await bumpProjectVersion(
        tx,
        projectId,
        expected,
        'status = $1',
        [nextProjStatus]
      );

      await tx.query(
        `INSERT INTO project_messages (project_id, id, message_type, text, unmatched, source)
         VALUES ($1,$2,'reply',$3,$4,$5)`,
        [projectId, messageId, text, JSON.stringify(unmatched || []), source || 'ai']
      );

      await tx.query(
        `INSERT INTO client_replies (id, project_id, message_id, reply_text, analysis_result, source, submitted_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [replyId, projectId, messageId, text, JSON.stringify({ proposals, unmatched }), source || 'ai', actorMeta.id]
      );

      for (const p of proposals) {
        const finalId = p.id || `P_${messageId}_${crypto.randomUUID().slice(0, 6)}`;
        await tx.query(
          `INSERT INTO proposed_updates (
             project_id, id, reply_id, message_id, req_id, proposal_type, req_key, req_name, category,
             previous_value, previous_status, previous_quote, proposed_value, proposed_status,
             proposed_scope, quote, source_start, source_end, explanation, action, question,
             decision, source
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,'pending',$22)`,
          [
            projectId,
            finalId,
            replyId,
            messageId,
            p.reqId || null,
            p.type,
            p.key || null,
            p.reqName,
            p.category,
            p.previousValue ?? null,
            p.previousStatus ?? null,
            p.previousQuote ?? null,
            p.proposedValue ?? '',
            p.proposedStatus,
            p.proposedScope,
            p.quote,
            p.start ?? 0,
            p.end ?? 0,
            p.explanation || '',
            p.action || '',
            p.question || null,
            source || 'ai',
          ]
        );
      }

      const hydrated = await hydrateOne(updatedRow, tx, role);
      return { project: hydrated, messageId };
    });
  }

  /**
   * Owner-only approval of a persisted proposal using authoritative database state inside the transaction.
   * Rejects stale versions with 409 VERSION_CONFLICT and never trusts client-supplied requirement arrays.
   */
  async function applyApprovedProposalForUser(
    projectId,
    userOrId,
    proposalId,
    { approved, clientDecision, expectedVersion }
  ) {
    const actorMeta = extractActorMeta(userOrId);
    return db.withTransaction(async (tx) => {
      const { row: existing, role } = await assertProjectRole(projectId, userOrId, 'owner', tx, { lock: true });
      const expected = assertVersionMatches(existing, expectedVersion);

      const propRes = await tx.query(
        'SELECT * FROM proposed_updates WHERE project_id = $1 AND id = $2',
        [projectId, proposalId]
      );
      const prop = propRes.rows[0];
      if (!prop) {
        throw new AppError(404, 'PROPOSAL_NOT_FOUND', `Proposal "${proposalId}" not found.`);
      }
      if (prop.decision !== 'pending') {
        throw new AppError(400, 'PROPOSAL_ALREADY_REVIEWED', `Proposal "${proposalId}" was already ${prop.decision}.`);
      }

      const authoritativeProject = await hydrateOne(existing, tx, role);
      const authoritativeProposal = {
        id: prop.id,
        messageId: prop.message_id,
        type: prop.proposal_type,
        reqId: prop.req_id || null,
        key: prop.req_key,
        reqName: prop.req_name,
        category: prop.category,
        previousValue: prop.previous_value,
        previousStatus: prop.previous_status,
        previousQuote: prop.previous_quote,
        proposedValue: prop.proposed_value,
        proposedStatus: prop.proposed_status,
        proposedScope: prop.proposed_scope,
        quote: prop.quote,
        start: prop.source_start ?? 0,
        end: prop.source_end ?? 0,
        explanation: prop.explanation,
        action: prop.action,
        question: prop.question || null,
        decision: clientDecision === 'rejected' ? 'rejected' : prop.decision,
        source: prop.source,
      };

      const { requirements: nextRequirements } = validateAndApplyApprovedUpdate(
        authoritativeProject,
        authoritativeProposal,
        approved,
        prop.source || 'ai'
      );

      const prevReq = authoritativeProposal.reqId
        ? authoritativeProject.requirements.find((r) => r.id === authoritativeProposal.reqId)
        : null;
      const nextReq =
        (authoritativeProposal.reqId
          ? nextRequirements.find((r) => r.id === authoritativeProposal.reqId)
          : null) || nextRequirements[nextRequirements.length - 1];
      const latestHistory = nextReq?.history?.[nextReq.history.length - 1];

      const allProps = await tx.query('SELECT id, decision FROM proposed_updates WHERE project_id = $1', [projectId]);
      const nextStatus = computeProjectStatus(
        nextRequirements,
        allProps.rows.map((p) => (p.id === proposalId ? { ...p, decision: 'accepted' } : p))
      );

      // Claim CAS version atomically first before writing requirements, history, or proposal decision
      const updatedRow = await bumpProjectVersion(
        tx,
        projectId,
        expected,
        'generated_brief = NULL, status = $1',
        [nextStatus]
      );

      for (let i = 0; i < nextRequirements.length; i += 1) {
        const r = nextRequirements[i];
        const exists = await tx.query('SELECT id FROM requirements WHERE project_id = $1 AND id = $2', [projectId, r.id]);
        const ev = Array.isArray(r.evidence) ? r.evidence : [];
        const first = ev[0] || null;
        if (exists.rows.length > 0) {
          await tx.query(
            `UPDATE requirements
             SET value = $1, status = $2, scope = $3, lifecycle_status = $4, question = $5,
                 priority = $6, evidence = $7, source_excerpt = $8, source_start = $9, source_end = $10, updated_at = NOW()
             WHERE project_id = $11 AND id = $12`,
            [
              r.value || '',
              r.status,
              r.scope,
              r.lifecycleStatus || r.status,
              r.question || null,
              r.priority || 'medium',
              JSON.stringify(ev),
              first?.quote || null,
              Number.isInteger(first?.start) ? first.start : null,
              Number.isInteger(first?.end) ? first.end : null,
              projectId,
              r.id,
            ]
          );
        } else {
          await insertRequirementRow(tx, projectId, { ...r, history: [] }, i, actorMeta);
        }
      }

      if (latestHistory && nextReq) {
        await tx.query(
          `INSERT INTO change_history (
             id, project_id, req_id, event, old_value, new_value, source_message_id,
             quote, actor, actor_user_id, actor_name, actor_email, proposed_by, superseded, status_from, status_to
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'user',$9,$10,$11,$12,$13,$14,$15)`,
          [
            `hist_${crypto.randomUUID()}`,
            projectId,
            nextReq.id,
            latestHistory.event,
            prevReq ? prevReq.value : null,
            latestHistory.newValue ?? null,
            latestHistory.sourceMessageId ?? null,
            latestHistory.quote ?? null,
            actorMeta.id,
            actorMeta.name,
            actorMeta.email,
            latestHistory.proposedBy ?? prop.source ?? 'ai',
            Boolean(latestHistory.superseded),
            prevReq ? prevReq.status : null,
            nextReq.status,
          ]
        );
      }

      await tx.query(
        `UPDATE proposed_updates
         SET decision = 'accepted', reviewed_at = NOW(), reviewed_by = $1
         WHERE project_id = $2 AND id = $3`,
        [actorMeta.id, projectId, proposalId]
      );

      return {
        requirements: nextRequirements,
        project: await hydrateOne(updatedRow, tx, role),
      };
    });
  }

  async function rejectProposalForUser(projectId, userOrId, proposalId, expectedVersion) {
    const actorMeta = extractActorMeta(userOrId);
    return db.withTransaction(async (tx) => {
      const { row: existing, role } = await assertProjectRole(projectId, userOrId, 'owner', tx, { lock: true });
      const expected = assertVersionMatches(existing, expectedVersion);

      const propRes = await tx.query(
        'SELECT * FROM proposed_updates WHERE project_id = $1 AND id = $2',
        [projectId, proposalId]
      );
      const prop = propRes.rows[0];
      if (!prop) throw new AppError(404, 'PROPOSAL_NOT_FOUND', `Proposal "${proposalId}" not found.`);
      if (prop.decision !== 'pending') {
        throw new AppError(400, 'PROPOSAL_ALREADY_REVIEWED', `Proposal "${proposalId}" was already ${prop.decision}.`);
      }

      const [allReqs, allProps] = await Promise.all([
        tx.query('SELECT status FROM requirements WHERE project_id = $1', [projectId]),
        tx.query('SELECT id, decision FROM proposed_updates WHERE project_id = $1', [projectId]),
      ]);
      const nextProjStatus = computeProjectStatus(
        allReqs.rows,
        allProps.rows.map((p) => (p.id === proposalId ? { ...p, decision: 'rejected' } : p))
      );

      // Claim CAS version first
      const updatedRow = await bumpProjectVersion(
        tx,
        projectId,
        expected,
        'status = $1',
        [nextProjStatus]
      );

      await tx.query(
        `UPDATE proposed_updates
         SET decision = 'rejected', reviewed_at = NOW(), reviewed_by = $1
         WHERE project_id = $2 AND id = $3`,
        [actorMeta.id, projectId, proposalId]
      );

      if (prop.req_id) {
        await tx.query(
          `INSERT INTO change_history (
             id, project_id, req_id, event, old_value, new_value, source_message_id, quote,
             actor, actor_user_id, actor_name, actor_email, status_from, status_to
           ) VALUES ($1,$2,$3,'proposal_rejected',$4,$4,$5,$6,'user',$7,$8,$9,$10,$10)`,
          [
            `hist_${crypto.randomUUID()}`,
            projectId,
            prop.req_id,
            prop.previous_value,
            prop.message_id,
            prop.quote,
            actorMeta.id,
            actorMeta.name,
            actorMeta.email,
            prop.previous_status ?? null,
          ]
        );
      }

      return hydrateOne(updatedRow, tx, role);
    });
  }

  async function getHistoryForUser(projectId, userOrId) {
    await assertProjectRole(projectId, userOrId, 'viewer');
    const res = await db.query(
      `SELECT h.*, r.name AS req_name
       FROM change_history h
       LEFT JOIN requirements r ON r.project_id = h.project_id AND r.id = h.req_id
       WHERE h.project_id = $1
       ORDER BY h.created_at DESC`,
      [projectId]
    );
    return res.rows.map((h) => ({
      id: h.id,
      reqId: h.req_id,
      reqName: h.req_name || h.req_id,
      event: h.event,
      oldValue: h.old_value,
      newValue: h.new_value,
      sourceMessageId: h.source_message_id,
      quote: h.quote,
      actor: h.actor,
      actorUserId: h.actor_user_id || null,
      actorName: h.actor_name || null,
      actorEmail: h.actor_email || null,
      proposedBy: h.proposed_by,
      superseded: Boolean(h.superseded),
      statusFrom: h.status_from || null,
      statusTo: h.status_to || null,
      timestamp: new Date(h.created_at).toISOString(),
    }));
  }

  return {
    assertProjectRole,
    assertOwnedProject,
    listForUser,
    listByOwner,
    getByIdForUser,
    getByIdForOwner,
    createForOwner,
    updateMetadataForUser,
    saveScopeCheckForUser,
    deleteForUser,
    addRequirementForUser,
    updateRequirementManualForUser,
    saveReplyAndProposalsForUser,
    applyApprovedProposalForUser,
    rejectProposalForUser,
    getHistoryForUser,
  };
}

