import { AppError } from '../utils/errors.js';

export const VALID_STATUSES = new Set(['confirmed', 'unclear', 'missing', 'proposed', 'deferred', 'conflict']);
export const VALID_SCOPES = new Set(['included', 'pending', 'excluded']);
export const VALID_PRIORITIES = new Set(['high', 'medium', 'low']);
export const VALID_PROPOSAL_TYPES = new Set(['Resolve', 'Modify', 'Add', 'Defer', 'Exclude', 'Conflict']);

const VALID_CATEGORIES = new Set([
  'Deliverables',
  'Pages',
  'Features',
  'Content',
  'Assets',
  'Deadline',
  'Responsibilities',
  'Milestones',
  'Acceptance criteria',
  'Constraints',
  'Dependencies',
  'Design & style',
  'Scope',
  'Scope Exclusions',
]);

const CATEGORY_ALIASES = {
  deliverable: 'Deliverables',
  deliverables: 'Deliverables',
  page: 'Pages',
  pages: 'Pages',
  feature: 'Features',
  features: 'Features',
  content: 'Content',
  asset: 'Assets',
  assets: 'Assets',
  deadline: 'Deadline',
  deadlines: 'Deadline',
  timeline: 'Deadline',
  responsibility: 'Responsibilities',
  responsibilities: 'Responsibilities',
  'client responsibilities': 'Responsibilities',
  'team responsibilities': 'Responsibilities',
  milestone: 'Milestones',
  milestones: 'Milestones',
  'acceptance criteria': 'Acceptance criteria',
  acceptance: 'Acceptance criteria',
  constraint: 'Constraints',
  constraints: 'Constraints',
  budget: 'Constraints',
  dependency: 'Dependencies',
  dependencies: 'Dependencies',
  'design & style': 'Design & style',
  design: 'Design & style',
  scope: 'Scope',
  'scope exclusions': 'Scope Exclusions',
  exclusions: 'Scope Exclusions',
};

const OPEN_FOR_RESOLVE = new Set(['missing', 'unclear', 'proposed', 'deferred', 'conflict']);

function nowISO() {
  return new Date().toISOString();
}

export function normalizeCategory(raw) {
  const s = String(raw || '').trim();
  if (VALID_CATEGORIES.has(s)) return s;
  return CATEGORY_ALIASES[s.toLowerCase()] || 'Scope';
}

/**
 * Parse raw LLM text into JSON, stripping optional markdown code fences safely.
 */
export function parseJsonSafely(rawText) {
  if (typeof rawText === 'object' && rawText !== null) return rawText;
  const text = String(rawText || '').trim();
  if (!text) {
    throw new AppError(502, 'INVALID_LLM_JSON', 'AI provider returned an empty response.');
  }
  const unfenced = text
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(unfenced);
  } catch {
    const start = unfenced.indexOf('{');
    const end = unfenced.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(unfenced.slice(start, end + 1));
      } catch {
        // fall through to structured error
      }
    }
    throw new AppError(502, 'INVALID_LLM_JSON', 'AI provider returned malformed JSON that failed schema validation.');
  }
}

/**
 * Validate and align evidence quotes and character offsets strictly against `sourceText`.
 * Never invents quotes or keeps quotes that do not exist verbatim in `sourceText`.
 */
export function resolveVerbatimEvidence(sourceText, rawEvidence, messageId) {
  if (!Array.isArray(rawEvidence) || !sourceText) return [];
  const verified = [];

  for (const item of rawEvidence) {
    if (!item || typeof item !== 'object') continue;
    const rawQuote = typeof item.quote === 'string' ? item.quote : '';
    if (!rawQuote.trim()) continue;

    const s = Number(item.start);
    const e = Number(item.end);

    if (Number.isInteger(s) && Number.isInteger(e) && s >= 0 && e > s && e <= sourceText.length) {
      if (sourceText.slice(s, e) === rawQuote) {
        verified.push({
          messageId: item.messageId || messageId,
          quote: rawQuote,
          start: s,
          end: e,
          ...(item.role ? { role: item.role } : {}),
        });
        continue;
      }
    }

    // Attempt exact substring lookup in sourceText if LLM offsets drifted
    const exactIdx = sourceText.indexOf(rawQuote);
    if (exactIdx !== -1) {
      verified.push({
        messageId: item.messageId || messageId,
        quote: rawQuote,
        start: exactIdx,
        end: exactIdx + rawQuote.length,
        ...(item.role ? { role: item.role } : {}),
      });
      continue;
    }

    // Case-insensitive lookup, returning the exact verbatim slice from sourceText
    const lowerIdx = sourceText.toLowerCase().indexOf(rawQuote.trim().toLowerCase());
    if (lowerIdx !== -1) {
      const verbatim = sourceText.slice(lowerIdx, lowerIdx + rawQuote.trim().length);
      verified.push({
        messageId: item.messageId || messageId,
        quote: verbatim,
        start: lowerIdx,
        end: lowerIdx + verbatim.length,
        ...(item.role ? { role: item.role } : {}),
      });
    }
  }

  return verified;
}

export function validateAnalyzeRequest(body) {
  if (!body || typeof body !== 'object') {
    throw new AppError(400, 'INVALID_REQUEST', 'Request body must be a JSON object.');
  }
  const text = typeof body.text === 'string' ? body.text.trim() : '';
  if (text.length < 10) {
    throw new AppError(400, 'INVALID_REQUEST', 'Client request text is required (at least 10 characters).');
  }
  if (text.length > 25000) {
    throw new AppError(400, 'INVALID_REQUEST', 'Client request text exceeds the 25,000 character limit.');
  }
  return {
    text: body.text,
    name: typeof body.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 140) : 'Untitled Project',
    category: typeof body.category === 'string' ? body.category.trim().slice(0, 80) : 'General',
    messageId: typeof body.messageId === 'string' && body.messageId.trim() ? body.messageId.trim() : 'msg_1',
  };
}

export function validateProjectPayload(body) {
  if (!body || typeof body !== 'object' || !body.project || typeof body.project !== 'object') {
    throw new AppError(400, 'INVALID_REQUEST', 'A valid project object is required.');
  }
  const { project } = body;
  if (!Array.isArray(project.requirements)) {
    throw new AppError(400, 'INVALID_REQUEST', 'project.requirements must be an array.');
  }
  return project;
}

export function validateProcessReplyRequest(body) {
  const project = validateProjectPayload(body);
  const text = typeof body.text === 'string' ? body.text.trim() : '';
  if (!text) {
    throw new AppError(400, 'INVALID_REQUEST', 'Client reply text is required.');
  }
  if (text.length > 25000) {
    throw new AppError(400, 'INVALID_REQUEST', 'Client reply text exceeds the 25,000 character limit.');
  }
  const messageId =
    typeof body.messageId === 'string' && body.messageId.trim()
      ? body.messageId.trim()
      : `msg_${(project.messages?.length || 1) + 1}`;
  return { project, text: body.text, messageId };
}

export function validateApplyUpdatesRequest(body) {
  const project = validateProjectPayload(body);
  if (!body.proposal || typeof body.proposal !== 'object') {
    throw new AppError(400, 'INVALID_REQUEST', 'A proposal object is required.');
  }
  const approved = body.approved === true || body.proposal.decision === 'accepted';
  if (!approved || body.proposal.decision === 'rejected') {
    throw new AppError(
      400,
      'UPDATE_NOT_APPROVED',
      'Updates require explicit user approval before they can be applied.'
    );
  }
  return { project, proposal: body.proposal, approved: true };
}

function normalizeStatusAndScope(rawStatus, rawScope) {
  const statusStr = String(rawStatus || '').trim().toLowerCase();
  const scopeStr = String(rawScope || '').trim().toLowerCase();

  if (statusStr === 'rejected' || statusStr === 'excluded') {
    return { status: 'confirmed', scope: 'excluded', lifecycleStatus: 'rejected' };
  }
  if (!VALID_STATUSES.has(statusStr)) {
    throw new AppError(502, 'INVALID_LLM_OUTPUT', `AI output contained invalid requirement status "${rawStatus}".`);
  }
  let scope = VALID_SCOPES.has(scopeStr) ? scopeStr : null;
  if (!scope) {
    scope = statusStr === 'confirmed' ? 'included' : 'pending';
  }
  const lifecycleStatus =
    statusStr === 'confirmed' && scope === 'excluded'
      ? 'rejected'
      : statusStr === 'confirmed'
        ? 'confirmed_applied'
        : statusStr;

  return { status: statusStr, scope, lifecycleStatus };
}

/**
 * Validate and sanitize raw LLM requirement extraction output.
 * Enforces ScopeGuard and verbatim evidence rules.
 */
export function validateAndNormalizeAnalysis(raw, sourceText, messageId = 'msg_1') {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.requirements) || raw.requirements.length === 0) {
    throw new AppError(502, 'INVALID_LLM_OUTPUT', 'AI output must contain a non-empty requirements array.');
  }

  const usedIds = new Set();
  const requirements = raw.requirements.map((item, idx) => {
    if (!item || typeof item !== 'object') {
      throw new AppError(502, 'INVALID_LLM_OUTPUT', `Requirement at index ${idx} is not an object.`);
    }
    const name = String(item.name || item.title || '').trim();
    if (!name) {
      throw new AppError(502, 'INVALID_LLM_OUTPUT', `Requirement at index ${idx} is missing a name.`);
    }

    let id = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `R${idx + 1}`;
    if (usedIds.has(id)) {
      let n = idx + 1;
      while (usedIds.has(`R${n}`)) n += 1;
      id = `R${n}`;
    }
    usedIds.add(id);

    let { status, scope, lifecycleStatus } = normalizeStatusAndScope(item.status, item.scope);
    const category = normalizeCategory(item.category);
    const priority = VALID_PRIORITIES.has(String(item.priority || '').toLowerCase())
      ? String(item.priority).toLowerCase()
      : status === 'missing' || status === 'conflict'
        ? 'high'
        : 'medium';

    const rawEv = Array.isArray(item.evidence)
      ? item.evidence
      : item.quote
        ? [{ messageId, quote: item.quote, start: item.start, end: item.end }]
        : [];
    const evidence = resolveVerbatimEvidence(sourceText, rawEv, messageId);

    let explanation = String(item.explanation || item.notes || '').trim();
    let question = item.question ? String(item.question).trim() : null;

    // Strict ScopeGuard & anti-hallucination rule:
    // Confirmed/excluded claims MUST have verified verbatim evidence in the client text.
    if (status === 'confirmed' && scope === 'included' && evidence.length === 0) {
      status = 'proposed';
      scope = 'pending';
      lifecycleStatus = 'proposed';
      explanation = `${explanation ? `${explanation} ` : ''}Marked as proposed (outside confirmed scope) because no verbatim source quote was found in the client message.`;
      if (!question) {
        question = `Please confirm whether "${name}" should be included in the project scope.`;
      }
    } else if (scope === 'excluded' && evidence.length === 0) {
      status = 'proposed';
      scope = 'pending';
      lifecycleStatus = 'proposed';
      explanation = `${explanation ? `${explanation} ` : ''}Not requested is not rejected; kept pending because no explicit exclusion quote was found.`;
    }

    const rawConfidence = Number(item.confidence);
    const confidence = Number.isFinite(rawConfidence)
      ? Math.max(0, Math.min(1, rawConfidence))
      : evidence.length > 0
        ? 0.9
        : 0.7;

    const value = typeof item.value === 'string' ? item.value.trim() : String(item.value ?? '');
    const key =
      typeof item.key === 'string' && item.key.trim()
        ? item.key.trim()
        : `${category.toLowerCase().replace(/[^a-z0-9]+/g, '_')}:${name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;

    return {
      id,
      key,
      name,
      value,
      status,
      scope,
      lifecycleStatus,
      category,
      priority,
      confidence,
      notes: typeof item.notes === 'string' ? item.notes.trim() : explanation,
      evidence,
      explanation: explanation || 'Extracted from client message.',
      question,
      history: [
        {
          event: 'extracted',
          oldValue: null,
          newValue: value || null,
          sourceMessageId: messageId,
          quote: evidence[0]?.quote || null,
          actor: 'ai',
          timestamp: nowISO(),
        },
      ],
    };
  });

  return { requirements };
}

/**
 * Validate and sanitize raw LLM reply-processing output against existing project requirements.
 */
export function validateAndNormalizeReplyProposals(raw, project, replyText, messageId) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.proposals)) {
    throw new AppError(502, 'INVALID_LLM_OUTPUT', 'AI reply analysis must return a proposals array.');
  }

  const reqById = new Map((project.requirements || []).map((r) => [r.id, r]));
  const proposals = [];
  const unmatched = Array.isArray(raw.unmatched)
    ? raw.unmatched
        .filter((u) => u && typeof u === 'object' && typeof u.quote === 'string' && u.quote.trim())
        .map((u) => {
          const [ev] = resolveVerbatimEvidence(replyText, [{ quote: u.quote, start: u.start, end: u.end }], messageId);
          return {
            quote: ev?.quote || u.quote.trim(),
            start: ev?.start ?? 0,
            end: ev?.end ?? u.quote.trim().length,
            message: String(u.message || 'Ambiguous or incomplete answer. Ask a focused follow-up question.').trim(),
          };
        })
    : [];

  raw.proposals.forEach((p, idx) => {
    if (!p || typeof p !== 'object') {
      throw new AppError(502, 'INVALID_LLM_OUTPUT', `Proposal at index ${idx} is not an object.`);
    }
    const type = String(p.type || '').trim();
    if (!VALID_PROPOSAL_TYPES.has(type)) {
      throw new AppError(502, 'INVALID_LLM_OUTPUT', `Invalid proposal type "${p.type}".`);
    }

    const reqId = p.reqId ? String(p.reqId).trim() : null;
    const target = reqId ? reqById.get(reqId) : null;

    if (type !== 'Add' && !target) {
      throw new AppError(502, 'INVALID_LLM_OUTPUT', `Proposal references unknown requirement ID "${reqId}".`);
    }

    const [ev] = resolveVerbatimEvidence(
      replyText,
      [{ quote: p.quote, start: p.start, end: p.end, messageId }],
      messageId
    );
    if (!ev) {
      unmatched.push({
        quote: String(p.quote || '').trim() || '(no verbatim quote)',
        start: 0,
        end: 0,
        message: 'AI proposed an update without a verbatim quote from the client reply; flagged for manual review.',
      });
      return;
    }

    const { status: proposedStatus, scope: proposedScope } = normalizeStatusAndScope(
      p.proposedStatus || (type === 'Conflict' ? 'conflict' : type === 'Defer' ? 'deferred' : 'confirmed'),
      p.proposedScope || (type === 'Exclude' ? 'excluded' : type === 'Defer' || type === 'Conflict' ? 'pending' : 'included')
    );

    // Prevent silent overwrite: resolving an already confirmed+included item must be Conflict or Modify
    let finalType = type;
    let finalStatus = proposedStatus;
    let finalScope = proposedScope;
    if (
      target &&
      target.status === 'confirmed' &&
      target.scope === 'included' &&
      finalType === 'Resolve'
    ) {
      finalType = 'Conflict';
      finalStatus = 'conflict';
      finalScope = target.scope;
    }

    // ScopeGuard rule: new tentative/unapproved features stay outside confirmed scope
    if (finalType === 'Add' && finalStatus === 'proposed') {
      finalScope = 'pending';
    }

    proposals.push({
      id: typeof p.id === 'string' && p.id.trim() ? p.id.trim() : `P_${messageId}_${idx + 1}`,
      messageId,
      type: finalType,
      reqId: target ? target.id : null,
      key: p.key || target?.key || `reply:${idx + 1}`,
      reqName: p.reqName || target?.name || 'New requirement',
      category: normalizeCategory(p.category || target?.category),
      previousValue: target ? target.value || '(not specified)' : '—',
      previousStatus: target ? target.status : null,
      previousQuote: target?.evidence?.[0]?.quote || p.previousQuote || null,
      proposedValue: String(p.proposedValue ?? ev.quote).trim(),
      proposedStatus: finalStatus,
      proposedScope: finalScope,
      quote: ev.quote,
      start: ev.start,
      end: ev.end,
      explanation: String(p.explanation || 'Extracted from client reply.').trim(),
      action: String(p.action || `${finalType} requirement based on client reply.`).trim(),
      question: p.question ? String(p.question).trim() : null,
      decision: 'pending',
      createdAt: nowISO(),
    });
  });

  return { proposals, unmatched };
}

/**
 * Apply one explicitly user-approved proposal to a project's requirements.
 * Enforces valid update references, allowed status transitions, and append-only history.
 */
export function validateAndApplyApprovedUpdate(project, proposal, approved, proposedBy = 'ai') {
  if (!approved || proposal.decision === 'rejected') {
    throw new AppError(400, 'UPDATE_NOT_APPROVED', 'Only explicitly user-approved updates can be applied.');
  }
  if (!VALID_PROPOSAL_TYPES.has(proposal.type)) {
    throw new AppError(400, 'INVALID_PROPOSAL', `Unsupported proposal type "${proposal.type}".`);
  }

  const evidence = {
    messageId: proposal.messageId || 'reply',
    quote: String(proposal.quote || ''),
    start: Number.isInteger(proposal.start) ? proposal.start : 0,
    end: Number.isInteger(proposal.end) ? proposal.end : String(proposal.quote || '').length,
  };

  const makeLog = (event, oldValue, newValue, extra = {}) => ({
    event,
    oldValue,
    newValue,
    sourceMessageId: proposal.messageId || null,
    quote: proposal.quote || null,
    actor: 'user',
    proposedBy,
    timestamp: nowISO(),
    ...extra,
  });

  const reqs = [...project.requirements];

  if (!proposal.reqId) {
    if (proposal.type !== 'Add') {
      throw new AppError(400, 'INVALID_UPDATE_REFERENCE', `Proposal type "${proposal.type}" requires a valid reqId.`);
    }
    const maxNum = Math.max(0, ...reqs.map((r) => Number(String(r.id).replace(/\D/g, '')) || 0));
    const { status, scope, lifecycleStatus } = normalizeStatusAndScope(
      proposal.proposedStatus || 'confirmed',
      proposal.proposedScope || 'included'
    );
    reqs.push({
      id: `R${maxNum + 1}`,
      key: proposal.key || `added:${maxNum + 1}`,
      name: proposal.reqName || 'Added requirement',
      value: proposal.proposedValue || '',
      status,
      scope,
      lifecycleStatus,
      category: normalizeCategory(proposal.category),
      priority: 'high',
      evidence: evidence.quote ? [evidence] : [],
      explanation: proposal.explanation || 'Added from approved client reply.',
      question: proposal.question || null,
      history: [makeLog('added', null, proposal.proposedValue || null)],
    });
    return { requirements: reqs };
  }

  const target = reqs.find((r) => r.id === proposal.reqId);
  if (!target) {
    throw new AppError(400, 'INVALID_UPDATE_REFERENCE', `Requirement "${proposal.reqId}" does not exist in project.`);
  }

  if (proposal.type === 'Resolve' && !OPEN_FOR_RESOLVE.has(target.status)) {
    throw new AppError(
      400,
      'INVALID_STATUS_TRANSITION',
      `Cannot Resolve requirement "${target.id}" from status "${target.status}". Use Modify or Conflict instead.`
    );
  }

  const updated = reqs.map((r) => {
    if (r.id !== proposal.reqId) return r;
    const prevEvidence = Array.isArray(r.evidence) ? r.evidence : [];
    const prevHistory = Array.isArray(r.history) ? r.history : [];

    if (proposal.type === 'Conflict') {
      return {
        ...r,
        status: 'conflict',
        lifecycleStatus: 'conflict',
        question: proposal.question || r.question,
        priority: 'high',
        evidence: evidence.quote ? [...prevEvidence, { ...evidence, role: 'conflicting' }] : prevEvidence,
        history: [...prevHistory, makeLog('conflict_flagged', r.value, proposal.proposedValue || null)],
      };
    }

    const { status, scope, lifecycleStatus } = normalizeStatusAndScope(
      proposal.proposedStatus,
      proposal.proposedScope
    );
    const eventMap = {
      Resolve: 'resolved',
      Modify: 'modified',
      Defer: 'deferred',
      Exclude: 'excluded',
      Add: 'added',
    };
    const nextValue = proposal.proposedValue ?? r.value;

    return {
      ...r,
      value: nextValue,
      status,
      scope,
      lifecycleStatus,
      question: proposal.question ?? r.question,
      evidence: evidence.quote ? [...prevEvidence, evidence] : prevEvidence,
      history: [
        ...prevHistory,
        makeLog(eventMap[proposal.type], r.value, nextValue, {
          superseded: proposal.type === 'Modify',
        }),
      ],
    };
  });

  return { requirements: updated };
}

