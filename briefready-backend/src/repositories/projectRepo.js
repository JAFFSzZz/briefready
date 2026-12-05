import crypto from 'node:crypto';
import { AppError } from '../utils/errors.js';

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
      source: p.source,
      createdAt: new Date(p.created_at).toISOString(),
      decidedAt: p.reviewed_at ? new Date(p.reviewed_at).toISOString() : undefined,
    })),
  };
}

export function createProjectRepo(db) {
  async function assertOwnedProject(projectId, userId, tx = db) {
    const res = await tx.query('SELECT * FROM projects WHERE id = $1', [projectId]);
    const row = res.rows[0];
    if (!row) {
      throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
    }
    if (row.owner_id !== userId) {
      throw new AppError(403, 'FORBIDDEN', 'You do not have permission to access this project.');
    }
    return row;
  }

  async function hydrateOne(projectRow, tx = db) {
    const pid = projectRow.id;
    const [msgs, reqs, props, hist] = await Promise.all([
      tx.query('SELECT * FROM project_messages WHERE project_id = $1 ORDER BY created_at ASC, id ASC', [pid]),
      tx.query('SELECT * FROM requirements WHERE project_id = $1 ORDER BY sort_order ASC, id ASC', [pid]),
      tx.query('SELECT * FROM proposed_updates WHERE project_id = $1 ORDER BY created_at ASC, id ASC', [pid]),
      tx.query('SELECT * FROM change_history WHERE project_id = $1 ORDER BY created_at ASC, id ASC', [pid]),
    ]);
    return hydrateProject(projectRow, msgs.rows, reqs.rows, props.rows, hist.rows);
  }

  async function listByOwner(userId) {
    const projRes = await db.query(
      'SELECT * FROM projects WHERE owner_id = $1 ORDER BY updated_at DESC, created_at DESC',
      [userId]
    );
    const out = [];
    for (const row of projRes.rows) {
      out.push(await hydrateOne(row));
    }
    return out;
  }

  async function getByIdForOwner(projectId, userId) {
    const row = await assertOwnedProject(projectId, userId);
    return hydrateOne(row);
  }

  async function insertRequirementRow(tx, projectId, r, sortOrder) {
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

    for (const h of r.history || []) {
      await tx.query(
        `INSERT INTO change_history (
           id, project_id, req_id, event, old_value, new_value, source_message_id,
           quote, actor, proposed_by, superseded, status_from, status_to, created_at
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
        [
          `hist_${crypto.randomUUID()}`,
          projectId,
          r.id,
          h.event || 'extracted',
          h.oldValue ?? null,
          h.newValue ?? null,
          h.sourceMessageId ?? null,
          h.quote ?? null,
          h.actor || 'system',
          h.proposedBy ?? null,
          Boolean(h.superseded),
          h.statusFrom ?? null,
          h.statusTo ?? null,
          h.timestamp ? new Date(h.timestamp) : new Date(),
        ]
      );
    }
  }

  async function createForOwner(userId, payload) {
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
           analysis_duration, generated_brief, brief_overrides, scope_check, status
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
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
        await insertRequirementRow(tx, finalId, requirements[i], i);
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

  async function updateMetadataForOwner(projectId, userId, patch) {
    return db.withTransaction(async (tx) => {
      const existing = await assertOwnedProject(projectId, userId, tx);
      const nextName = patch.name !== undefined ? String(patch.name).trim() || existing.name : existing.name;
      const nextBriefBase =
        patch.briefBase !== undefined ? (patch.briefBase ? JSON.stringify(patch.briefBase) : null) : existing.generated_brief;
      const nextOverrides =
        patch.briefOverrides !== undefined
          ? JSON.stringify(patch.briefOverrides || {})
          : existing.brief_overrides;
      const nextScopeCheck =
        patch.scopeCheck !== undefined ? (patch.scopeCheck ? JSON.stringify(patch.scopeCheck) : null) : existing.scope_check;

      const res = await tx.query(
        `UPDATE projects
         SET name = $1, generated_brief = $2, brief_overrides = $3, scope_check = $4, updated_at = NOW()
         WHERE id = $5 AND owner_id = $6
         RETURNING *`,
        [
          nextName,
          typeof nextBriefBase === 'string' ? nextBriefBase : nextBriefBase ? JSON.stringify(nextBriefBase) : null,
          typeof nextOverrides === 'string' ? nextOverrides : JSON.stringify(nextOverrides || {}),
          typeof nextScopeCheck === 'string' ? nextScopeCheck : nextScopeCheck ? JSON.stringify(nextScopeCheck) : null,
          projectId,
          userId,
        ]
      );
      return hydrateOne(res.rows[0], tx);
    });
  }

  async function deleteForOwner(projectId, userId) {
    await assertOwnedProject(projectId, userId);
    await db.query('DELETE FROM projects WHERE id = $1 AND owner_id = $2', [projectId, userId]);
  }

  async function addRequirementForOwner(projectId, userId, reqData) {
    return db.withTransaction(async (tx) => {
      await assertOwnedProject(projectId, userId, tx);
      const existingReqs = await tx.query('SELECT id FROM requirements WHERE project_id = $1', [projectId]);
      const maxNum = Math.max(0, ...existingReqs.rows.map((r) => Number(String(r.id).replace(/\D/g, '')) || 0));
      const newReq = {
        ...reqData,
        id: reqData.id && !existingReqs.rows.some((r) => r.id === reqData.id) ? reqData.id : `R${maxNum + 1}`,
      };
      await insertRequirementRow(tx, projectId, newReq, existingReqs.rows.length);
      await tx.query('UPDATE projects SET generated_brief = NULL, updated_at = NOW() WHERE id = $1', [projectId]);
      const proj = await assertOwnedProject(projectId, userId, tx);
      return hydrateOne(proj, tx);
    });
  }

  async function updateRequirementManualForOwner(projectId, userId, reqId, changes) {
    return db.withTransaction(async (tx) => {
      await assertOwnedProject(projectId, userId, tx);
      const reqRes = await tx.query('SELECT * FROM requirements WHERE project_id = $1 AND id = $2', [projectId, reqId]);
      const r = reqRes.rows[0];
      if (!r) throw new AppError(404, 'REQUIREMENT_NOT_FOUND', `Requirement "${reqId}" not found.`);

      const nextName = changes.name !== undefined ? String(changes.name).trim() || r.name : r.name;
      const nextValue = changes.value !== undefined ? String(changes.value) : r.value;
      const nextStatus = changes.status ?? r.status;
      const nextScope = nextStatus === 'confirmed' ? (r.scope === 'excluded' ? 'excluded' : 'included') : 'pending';

      await tx.query(
        `UPDATE requirements
         SET name = $1, value = $2, status = $3, scope = $4, lifecycle_status = $5, updated_at = NOW()
         WHERE project_id = $6 AND id = $7`,
        [nextName, nextValue, nextStatus, nextScope, nextStatus, projectId, reqId]
      );

      await tx.query(
        `INSERT INTO change_history (
           id, project_id, req_id, event, old_value, new_value, actor, status_from, status_to
         ) VALUES ($1,$2,$3,'manual_edit',$4,$5,'user',$6,$7)`,
        [`hist_${crypto.randomUUID()}`, projectId, reqId, r.value, nextValue, r.status, nextStatus]
      );

      await tx.query('UPDATE projects SET generated_brief = NULL, updated_at = NOW() WHERE id = $1', [projectId]);
      const proj = await assertOwnedProject(projectId, userId, tx);
      return hydrateOne(proj, tx);
    });
  }

  async function saveReplyAndProposalsForOwner(projectId, userId, { messageId, text, proposals, unmatched, source }) {
    return db.withTransaction(async (tx) => {
      await assertOwnedProject(projectId, userId, tx);
      const replyId = `rep_${crypto.randomUUID()}`;

      await tx.query(
        `INSERT INTO project_messages (project_id, id, message_type, text, unmatched, source)
         VALUES ($1,$2,'reply',$3,$4,$5)`,
        [projectId, messageId, text, JSON.stringify(unmatched || []), source || 'ai']
      );

      await tx.query(
        `INSERT INTO client_replies (id, project_id, message_id, reply_text, analysis_result, source)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [replyId, projectId, messageId, text, JSON.stringify({ proposals, unmatched }), source || 'ai']
      );

      for (const p of proposals) {
        await tx.query(
          `INSERT INTO proposed_updates (
             project_id, id, reply_id, message_id, req_id, proposal_type, req_key, req_name, category,
             previous_value, previous_status, previous_quote, proposed_value, proposed_status,
             proposed_scope, quote, source_start, source_end, explanation, action, question,
             decision, source
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,'pending',$22)`,
          [
            projectId,
            p.id,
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

      await tx.query('UPDATE projects SET status = $1, updated_at = NOW() WHERE id = $2', [
        proposals.length > 0 ? 'Reply review pending' : 'Needs clarification',
        projectId,
      ]);

      const proj = await assertOwnedProject(projectId, userId, tx);
      return hydrateOne(proj, tx);
    });
  }

  async function applyApprovedProposalInTx(projectId, userId, proposalId, updatedRequirements, historyEvent) {
    return db.withTransaction(async (tx) => {
      await assertOwnedProject(projectId, userId, tx);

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

      // Replace/upsert requirement rows atomically within the transaction
      for (let i = 0; i < updatedRequirements.length; i += 1) {
        const r = updatedRequirements[i];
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
          await insertRequirementRow(tx, projectId, { ...r, history: [] }, i);
        }
      }

      if (historyEvent) {
        await tx.query(
          `INSERT INTO change_history (
             id, project_id, req_id, event, old_value, new_value, source_message_id,
             quote, actor, proposed_by, superseded
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
          [
            `hist_${crypto.randomUUID()}`,
            projectId,
            historyEvent.reqId,
            historyEvent.event,
            historyEvent.oldValue ?? null,
            historyEvent.newValue ?? null,
            historyEvent.sourceMessageId ?? null,
            historyEvent.quote ?? null,
            'user',
            historyEvent.proposedBy ?? null,
            Boolean(historyEvent.superseded),
          ]
        );
      }

      await tx.query(
        `UPDATE proposed_updates SET decision = 'accepted', reviewed_at = NOW()
         WHERE project_id = $1 AND id = $2`,
        [projectId, proposalId]
      );

      const allProps = await tx.query('SELECT decision FROM proposed_updates WHERE project_id = $1', [projectId]);
      const nextStatus = computeProjectStatus(updatedRequirements, allProps.rows);
      await tx.query(
        'UPDATE projects SET generated_brief = NULL, status = $1, updated_at = NOW() WHERE id = $2',
        [nextStatus, projectId]
      );

      const proj = await assertOwnedProject(projectId, userId, tx);
      return hydrateOne(proj, tx);
    });
  }

  async function rejectProposalForOwner(projectId, userId, proposalId) {
    return db.withTransaction(async (tx) => {
      await assertOwnedProject(projectId, userId, tx);
      const propRes = await tx.query(
        'SELECT * FROM proposed_updates WHERE project_id = $1 AND id = $2',
        [projectId, proposalId]
      );
      const prop = propRes.rows[0];
      if (!prop) throw new AppError(404, 'PROPOSAL_NOT_FOUND', `Proposal "${proposalId}" not found.`);
      if (prop.decision !== 'pending') {
        throw new AppError(400, 'PROPOSAL_ALREADY_REVIEWED', `Proposal "${proposalId}" was already ${prop.decision}.`);
      }

      await tx.query(
        "UPDATE proposed_updates SET decision = 'rejected', reviewed_at = NOW() WHERE project_id = $1 AND id = $2",
        [projectId, proposalId]
      );

      if (prop.req_id) {
        await tx.query(
          `INSERT INTO change_history (
             id, project_id, req_id, event, old_value, new_value, source_message_id, quote, actor
           ) VALUES ($1,$2,$3,'proposal_rejected',$4,$4,$5,$6,'user')`,
          [`hist_${crypto.randomUUID()}`, projectId, prop.req_id, prop.previous_value, prop.message_id, prop.quote]
        );
      }

      const proj = await assertOwnedProject(projectId, userId, tx);
      return hydrateOne(proj, tx);
    });
  }

  async function getHistoryForOwner(projectId, userId) {
    await assertOwnedProject(projectId, userId);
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
      proposedBy: h.proposed_by,
      superseded: Boolean(h.superseded),
      timestamp: new Date(h.created_at).toISOString(),
    }));
  }

  return {
    assertOwnedProject,
    listByOwner,
    getByIdForOwner,
    createForOwner,
    updateMetadataForOwner,
    deleteForOwner,
    addRequirementForOwner,
    updateRequirementManualForOwner,
    saveReplyAndProposalsForOwner,
    applyApprovedProposalInTx,
    rejectProposalForOwner,
    getHistoryForOwner,
  };
}

