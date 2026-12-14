import { uid, nowISO } from './helpers.js';

export const OPEN = ['missing', 'unclear', 'proposed', 'deferred', 'conflict'];
const PRIORITY_ORDER = { high: 0, medium: 1, low: 2 };

export function createProject({ name, category, text, data, source, fallbackReason }) {
  const ts = nowISO();
  return {
    id: uid('proj'), name, category, createdAt: ts, updatedAt: ts, source, fallbackReason: fallbackReason || null,
    // Original request is stored verbatim and never edited.
    messages: [{ id: 'msg_1', type: 'original', text, createdAt: ts }],
    requirements: data.requirements,
    proposals: [],
    briefOverrides: {},
    briefBase: null,
  };
}

export function projectStats(p) {
  const count = (s) => p.requirements.filter((r) => r.status === s).length;
  const pendingProposals = (p.proposals || []).filter((x) => x.decision === 'pending').length;
  return {
    confirmed: count('confirmed'), unclear: count('unclear'), missing: count('missing'),
    proposed: count('proposed'), deferred: count('deferred'), conflict: count('conflict'), pendingProposals,
    potentialAdditions:
      p.requirements.filter((r) => (r.scope === 'pending' && r.category === 'Features') || r.status === 'proposed').length +
      (p.proposals || []).filter((x) => x.decision === 'pending' && x.type === 'Add').length,
  };
}

export function projectStatus(p) {
  const s = projectStats(p);
  if (s.conflict) return { label: 'Conflict to resolve', tone: 'red' };
  if (s.pendingProposals) return { label: 'Reply review pending', tone: 'amber' };
  if (s.missing + s.unclear + s.proposed + s.deferred) return { label: 'Needs clarification', tone: 'amber' };
  return { label: 'Brief ready', tone: 'green' };
}

/** Questions are derived from requirements that are still open, so they disappear once resolved. */
export function openQuestions(p) {
  return p.requirements
    .filter((r) => r.question && OPEN.includes(r.status))
    .map((r) => ({ id: `Q-${r.id}`, reqId: r.id, text: r.question, priority: r.priority || 'medium', name: r.name }))
    .sort((a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority]);
}

const logEntry = (o) => ({ sourceMessageId: null, quote: null, proposedBy: null, timestamp: nowISO(), ...o });

/** Manual edit by the user. Recorded in history as a user edit; old value is kept. */
export function updateRequirementManual(project, id, changes) {
  return {
    ...project,
    briefBase: null,
    requirements: project.requirements.map((r) => {
      if (r.id !== id) return r;
      const status = changes.status ?? r.status;
      const scope = status === 'confirmed' ? (r.scope === 'excluded' ? 'excluded' : 'included') : 'pending';
      return {
        ...r, name: changes.name ?? r.name, value: changes.value ?? r.value, status, scope,
        history: [...r.history, logEntry({ event: 'manual_edit', oldValue: r.value, newValue: changes.value ?? r.value, actor: 'user', statusFrom: r.status, statusTo: status })],
      };
    }),
  };
}

/** Apply ONE accepted proposal. Never overwrites silently: old values go to history. */
export function applyProposal(project, p, proposedBy = 'unknown') {
  const evidence = { messageId: p.messageId, quote: p.quote, start: p.start, end: p.end };
  const log = (event, oldValue, newValue, extra = {}) =>
    logEntry({ event, oldValue, newValue, sourceMessageId: p.messageId, quote: p.quote, actor: 'user', proposedBy, ...extra });
  let reqs = [...project.requirements];

  if (!p.reqId) {
    const n = Math.max(0, ...reqs.map((r) => Number(r.id.slice(1)) || 0)) + 1;
    reqs.push({
      id: `R${n}`, key: p.key, name: p.reqName, value: p.proposedValue || '', status: p.proposedStatus, scope: p.proposedScope,
      category: p.category, evidence: [evidence], explanation: p.explanation, question: p.question || null, priority: 'high',
      history: [log('added', null, p.proposedValue || null)],
    });
  } else {
    reqs = reqs.map((r) => {
      if (r.id !== p.reqId) return r;
      if (p.type === 'Conflict') {
        return { ...r, status: 'conflict', question: p.question, priority: 'high', evidence: [...r.evidence, { ...evidence, role: 'conflicting' }], history: [...r.history, log('conflict_flagged', r.value, p.proposedValue || null)] };
      }
      const event = { Resolve: 'resolved', Modify: 'modified', Defer: 'deferred', Exclude: 'excluded', Add: 'added' }[p.type];
      return {
        ...r, value: p.proposedValue ?? r.value, status: p.proposedStatus, scope: p.proposedScope, question: p.question || r.question,
        evidence: [...r.evidence, evidence],
        history: [...r.history, log(event, r.value, p.proposedValue ?? r.value, { superseded: p.type === 'Modify' })],
      };
    });
  }
  return { ...project, requirements: reqs };
}

export function rejectProposalLog(project, p) {
  if (!p.reqId) return project;
  return {
    ...project,
    requirements: project.requirements.map((r) =>
      r.id === p.reqId ? { ...r, history: [...r.history, logEntry({ event: 'proposal_rejected', oldValue: r.value, newValue: r.value, sourceMessageId: p.messageId, quote: p.quote, actor: 'user' })] } : r
    ),
  };
}

export const EVENT_LABELS = {
  extracted: 'Extracted from request', added: 'Added', resolved: 'Resolved', modified: 'Modified (old value superseded)', deferred: 'Deferred',
  excluded: 'Excluded', conflict_flagged: 'Conflict flagged', manual_edit: 'Edited by user', proposal_rejected: 'Proposal rejected',
};

export function allHistory(project) {
  return project.requirements
    .flatMap((r) => r.history.map((h) => ({ ...h, reqId: r.id, reqName: r.name })))
    .sort((a, b) => (a.timestamp < b.timestamp ? 1 : -1));
}

function isCriticalUnresolvedRequirement(r) {
  if (!r || r.scope === 'excluded') return false;
  if (!['missing', 'unclear', 'proposed', 'deferred', 'conflict'].includes(r.status)) return false;

  const key = String(r.key || '').toLowerCase();
  const cat = String(r.category || '').toLowerCase();
  const name = String(r.name || '').toLowerCase();

  return (
    cat === 'constraints' ||
    cat === 'deadline' ||
    key.includes('budget') ||
    key.includes('deadline') ||
    key.includes('payment') ||
    key.includes('shipping') ||
    name.includes('budget') ||
    name.includes('deadline') ||
    name.includes('payment') ||
    name.includes('shipping') ||
    r.priority === 'high'
  );
}

/**
 * Compute scope readiness (5–98) from confirmed coverage vs unresolved scope risk.
 *
 * Scoring model:
 * - Coverage ratio: compares confirmed-included requirements against weighted open/unresolved work
 *   (unclear=1.0, missing=1.2, proposed=0.9, deferred=0.5, conflict=1.6, pendingProposals=1.0),
 *   mapping 0..100% resolved coverage into 20..95 points so partial projects do not inflate linearly.
 * - Critical decision penalty: deducts 5 points (up to -25) for each unresolved critical item
 *   (budget/constraints, deadline/timeline, payment gateway, shipping, or other high-priority gaps).
 * - Conflicts: deducts 10 points per conflict and caps readiness at 47 (High Risk) until resolved.
 * - Unreviewed proposals or >=2 unresolved critical categories cap score at <=65 (never Low Risk).
 */
export function computeReadiness(project) {
  if (!project) return { score: 0, riskLabel: 'No Data', riskTone: 'red', summary: 'Run an analysis to calculate readiness.' };

  const reqs = Array.isArray(project.requirements) ? project.requirements : [];
  const confirmedIncluded = reqs.filter((r) => r.status === 'confirmed' && r.scope === 'included').length;
  const s = projectStats(project);
  const total = confirmedIncluded + s.unclear + s.missing + s.proposed + s.deferred + s.conflict + s.pendingProposals;

  if (!total) {
    return { score: 50, riskLabel: 'Medium Risk', riskTone: 'amber', summary: 'Not enough details yet.' };
  }

  const openWeighted =
    s.unclear * 1.0 +
    s.missing * 1.2 +
    s.proposed * 0.9 +
    s.deferred * 0.5 +
    s.conflict * 1.6 +
    s.pendingProposals * 1.0;

  const denominator = confirmedIncluded + openWeighted;
  const coverageScore = denominator > 0 ? Math.round((confirmedIncluded / denominator) * 75) + 20 : 40;

  const criticalGaps = reqs.filter(isCriticalUnresolvedRequirement).length;
  const criticalPenalty = Math.min(25, criticalGaps * 5);
  const conflictPenalty = s.conflict * 10;

  let score = coverageScore - criticalPenalty - conflictPenalty;

  if (s.conflict > 0) {
    score = Math.min(score, 47);
  } else if (criticalGaps >= 2 || s.pendingProposals > 0) {
    score = Math.min(score, 65);
  } else if (criticalGaps === 1 || s.deferred > 0) {
    score = Math.min(score, 76);
  }

  score = Math.max(5, Math.min(98, Math.round(score)));

  if (score >= 78 && s.conflict === 0 && s.pendingProposals === 0 && criticalGaps === 0) {
    return { score, riskLabel: 'Low Risk', riskTone: 'green', summary: 'Scope is well-defined and nearly ready.' };
  }
  if (score >= 48 && s.conflict === 0) {
    return {
      score,
      riskLabel: 'Medium Risk',
      riskTone: 'amber',
      summary: criticalGaps > 0
        ? 'Critical business or timeline decisions remain unresolved.'
        : 'Some scope details need clarification.',
    };
  }
  return {
    score,
    riskLabel: 'High Risk',
    riskTone: 'red',
    summary: s.conflict > 0
      ? 'Conflicting statements must be resolved before building.'
      : 'Major scope, budget, or delivery decisions must be confirmed.',
  };
}

export function extractCriticalRisks(project) {
  if (!project) return [];
  const risks = [];
  const reqs = project.requirements || [];

  const budgetUnclear = reqs.find((r) => r.key === 'vague:affordable' || (r.category === 'Constraints' && r.status !== 'confirmed'));
  if (budgetUnclear) {
    risks.push({
      id: budgetUnclear.id,
      type: 'budget',
      label: 'Budget',
      detail: budgetUnclear.value
        ? `"${budgetUnclear.value}" has no numeric range.`
        : 'No numeric budget range specified.',
      badge: 'To be confirmed',
    });
  }

  const timelineUnclear = reqs.find((r) => r.key === 'vague:fast' || (r.key === 'deadline' && r.status !== 'confirmed'));
  if (timelineUnclear) {
    risks.push({
      id: timelineUnclear.id,
      type: 'timeline',
      label: 'Timeline',
      detail: timelineUnclear.value
        ? `"${timelineUnclear.value}" has no target date.`
        : 'No launch deadline or target date stated.',
      badge: 'To be confirmed',
    });
  }

  if (risks.length < 2) {
    const scopeGap = reqs.find((r) => r.status === 'missing' && r.priority === 'high' && !risks.some((x) => x.id === r.id));
    if (scopeGap) {
      risks.push({
        id: scopeGap.id,
        type: 'scope',
        label: scopeGap.name,
        detail: scopeGap.explanation,
        badge: 'To be confirmed',
      });
    }
  }

  return risks.slice(0, 3);
}

const VAGUE_SIGNAL_WORDS = [
  'quickly',
  'fast',
  'asap',
  'soon',
  'modern',
  'professional',
  'complete',
  'reasonable',
  'affordable',
  'cheap',
  'simple',
  'clean',
  'nice',
  'good',
  'maybe',
  'probably',
  'flexible',
];

const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const PHONE_RE = /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4})/g;

/** Lightweight real-time subjective wording pre-scan shared by Intake Studio & Templates. */
export function detectVagueTerms(text, limit = 6) {
  if (!text) return [];
  const lower = String(text).toLowerCase();
  return VAGUE_SIGNAL_WORDS.filter((w) => new RegExp(`\\b${w}\\b`, 'i').test(lower)).slice(0, limit);
}

/** Count email and phone matches that redactPersonalData() will strip locally. */
export function countPiiMatches(text) {
  if (!text) return 0;
  const emails = (text.match(EMAIL_RE) || []).length;
  const phones = (text.match(PHONE_RE) || []).length;
  return emails + phones;
}

export function redactPersonalData(text) {
  if (!text) return '';
  return text
    .replace(EMAIL_RE, '[REDACTED EMAIL]')
    .replace(PHONE_RE, '[REDACTED PHONE]')
    .replace(/\b(?:Mr\.|Mrs\.|Ms\.|Dr\.)\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?/g, '[REDACTED NAME]');
}

/**
 * Shared read-only guard derived from server-returned membership role (`viewer`),
 * never from a client-supplied `isDemo` flag.
 */
export function isProjectReadOnly({ project = null } = {}) {
  return project?.currentUserRole === 'viewer';
}

/** Only non-demo workspaces with editable permissions may launch new project analysis creation. */
export function canRunDashboardDemoFallback({ isDemo = false, project = null } = {}) {
  return !isDemo && !isProjectReadOnly({ project });
}
