import { AppError } from '../utils/errors.js';
import { callLlmJson } from './llmClient.js';
import {
  ANALYZE_SYSTEM_PROMPT,
  BRIEF_SYSTEM_PROMPT,
  REPLY_SYSTEM_PROMPT,
  buildAnalyzeUserPrompt,
  buildBriefUserPrompt,
  buildReplyUserPrompt,
} from './prompts.js';
import { runMockAnalyze, runMockProcessReply } from './mockService.js';
import {
  parseJsonSafely,
  validateAndApplyApprovedUpdate,
  validateAndNormalizeAnalysis,
  validateAndNormalizeReplyProposals,
} from '../validation/schemas.js';

const TBC = 'To be confirmed';
const joinLines = (arr) => (arr.length ? arr.join('\n') : TBC);

function ensureAiOrExplicitMock(config) {
  if (config.mockMode) {
    return 'mock';
  }
  if (!config.hasApiKey) {
    throw new AppError(
      503,
      'MISSING_API_KEY',
      `AI provider "${config.provider}" is not configured (missing GROQ_API_KEY). Set GROQ_API_KEY on the backend, or enable MOCK_MODE=true for local development only.`
    );
  }
  return 'ai';
}

export async function analyzeRequestService(input, { config, llmCall = callLlmJson, clientFactory } = {}) {
  const mode = ensureAiOrExplicitMock(config);
  if (mode === 'mock') {
    return runMockAnalyze(input);
  }

  const rawText = await llmCall({
    systemPrompt: ANALYZE_SYSTEM_PROMPT,
    userPrompt: buildAnalyzeUserPrompt(input),
    config,
    clientFactory,
  });

  const parsed = parseJsonSafely(rawText);
  const normalized = validateAndNormalizeAnalysis(parsed, input.text, input.messageId);
  return {
    ...normalized,
    source: 'ai',
    provider: config.provider,
    model: config.model,
  };
}

export async function processReplyService(input, { config, llmCall = callLlmJson, clientFactory } = {}) {
  const mode = ensureAiOrExplicitMock(config);
  if (mode === 'mock') {
    return runMockProcessReply(input);
  }

  const rawText = await llmCall({
    systemPrompt: REPLY_SYSTEM_PROMPT,
    userPrompt: buildReplyUserPrompt(input),
    config,
    clientFactory,
  });

  const parsed = parseJsonSafely(rawText);
  const normalized = validateAndNormalizeReplyProposals(parsed, input.project, input.text, input.messageId);
  return {
    ...normalized,
    source: 'ai',
    provider: config.provider,
    model: config.model,
  };
}

/**
 * Deterministic ScopeGuard verification against project messages, evidence, and status rules.
 */
export function validateScopeService(project, { config } = {}) {
  const issues = [];
  const messageMap = new Map((project.messages || []).map((m) => [m.id, m.text || '']));

  for (const r of project.requirements || []) {
    const evidence = Array.isArray(r.evidence) ? r.evidence : [];
    const history = Array.isArray(r.history) ? r.history : [];
    const isManual = history.some((h) => h.event === 'manual_edit' || h.event === 'excluded');

    if (r.status === 'confirmed' && r.scope === 'included' && evidence.length === 0 && !isManual) {
      issues.push({
        reqId: r.id,
        message: `“${r.name}” is confirmed in scope without verbatim source evidence.`,
      });
    }

    if (r.scope === 'excluded' && evidence.length === 0 && !isManual) {
      issues.push({
        reqId: r.id,
        message: `“${r.name}” is marked excluded without a client rejection quote. Not requested is not rejected.`,
      });
    }

    if (r.status === 'proposed' && r.scope === 'included') {
      issues.push({
        reqId: r.id,
        message: `“${r.name}” is still proposed/inferred and must remain outside confirmed scope until approved.`,
      });
    }

    if (r.status === 'conflict') {
      issues.push({
        reqId: r.id,
        message: `“${r.name}” has conflicting client statements and needs clarification.`,
      });
    }

    for (const ev of evidence) {
      const msgText = messageMap.get(ev.messageId);
      if (typeof msgText === 'string' && ev.end > ev.start) {
        if (msgText.slice(ev.start, ev.end) !== ev.quote) {
          issues.push({
            reqId: r.id,
            message: `Evidence offsets for “${r.name}” do not match message ${ev.messageId}.`,
          });
        }
      }
    }
  }

  return {
    ok: issues.length === 0,
    issues,
    checkedAt: new Date().toISOString(),
    source: config?.mockMode ? 'mock' : 'ai',
  };
}

export function buildDeterministicBrief(project) {
  const reqs = project.requirements || [];
  const conf = reqs.filter((r) => r.status === 'confirmed' && r.scope === 'included');
  const open = reqs.filter((r) => ['missing', 'unclear', 'proposed', 'deferred', 'conflict'].includes(r.status));

  const byKey = (k) => conf.filter((r) => r.key === k);
  const byCat = (c) => conf.filter((r) => r.category === c);

  const deliverablesList = [...byCat('Deliverables'), ...byCat('Pages')];
  const deliverableSummary = deliverablesList[0];

  const pendingLines = [
    ...open.map((r) => {
      const tag =
        r.status === 'conflict'
          ? ' (conflict)'
          : r.status === 'deferred'
            ? ' (deferred)'
            : r.status === 'proposed'
              ? ' (proposed — needs approval)'
              : r.value && r.status === 'unclear'
                ? ` (“${r.value}” needs clarifying)`
                : '';
      return `- ${r.name}${tag}`;
    }),
    ...(project.proposals || [])
      .filter((p) => p.decision === 'pending')
      .map((p) => `- Proposed by client reply, awaiting review: ${p.reqName}`),
  ];

  const openQuestionsList = open.filter((r) => r.question).map((r) => `- ${r.question}`);

  return {
    name: project.name || 'Untitled Project',
    overview: deliverableSummary
      ? `${project.name || 'Project'}: ${deliverableSummary.value} based strictly on confirmed client requirements.`
      : TBC,
    deliverables: joinLines(deliverablesList.map((r) => `- ${r.value || r.name}`)),
    pages: joinLines(byCat('Pages').map((r) => `- ${r.value || r.name}`)),
    features: joinLines(byCat('Features').map((r) => `- ${r.name}${r.value && r.value !== r.name ? `: ${r.value}` : ''}`)),
    content: joinLines([...byCat('Content'), ...byCat('Assets')].map((r) => `- ${r.name}: ${r.value || 'Confirmed'}`)),
    constraints: joinLines([
      ...[...byCat('Constraints'), ...byCat('Dependencies')].map((r) => `- ${r.name}: ${r.value}`),
      ...open
        .filter(
          (r) =>
            r.scope !== 'excluded' &&
            (r.category === 'Constraints' || r.category === 'Dependencies' || r.key === 'budget') &&
            String(r.value || '').trim()
        )
        .map((r) => {
          const tag = r.status === 'conflict' ? 'conflicting — needs clarification' : 'pending confirmation';
          return `- ${r.name}: ${String(r.value).trim()} (${tag})`;
        }),
    ]),
    deadline: byCat('Deadline')[0]?.value || byKey('deadline')[0]?.value || TBC,
    responsibilities: joinLines(
      [...byCat('Responsibilities'), ...byCat('Content'), ...byCat('Assets')].map(
        (r) => `- ${r.name}: ${r.value || 'Confirmed'}`
      )
    ),
    milestones: joinLines(byCat('Milestones').map((r) => `- ${r.value || r.name}`)),
    acceptance: joinLines(byCat('Acceptance criteria').map((r) => `- ${r.value || r.name}`)),
    pending: joinLines(pendingLines),
    excluded: joinLines(reqs.filter((r) => r.scope === 'excluded').map((r) => `- ${r.name}`)),
    openQuestions: joinLines(openQuestionsList),
  };
}

function pickValidatedField(aiValue, deterministicValue) {
  // Never allow AI to invent a field when deterministic confirmed-only data is "To be confirmed"
  if (deterministicValue === TBC) return TBC;
  const s = typeof aiValue === 'string' ? aiValue.trim() : '';
  return s || deterministicValue;
}

/**
 * Generates a structured project brief using Groq when configured,
 * or falls back to deterministic mock brief assembly when in mock mode.
 * Grounded strictly in confirmed & included requirements; unresolved fields remain "To be confirmed".
 */
export async function generateBriefService(project, { config, llmCall = callLlmJson, clientFactory } = {}) {
  const baseline = buildDeterministicBrief(project);
  const mode = ensureAiOrExplicitMock(config);

  if (mode === 'mock') {
    return {
      fields: baseline,
      source: 'mock',
    };
  }

  const rawText = await llmCall({
    systemPrompt: BRIEF_SYSTEM_PROMPT,
    userPrompt: buildBriefUserPrompt(project),
    config,
    clientFactory,
  });

  const parsed = parseJsonSafely(rawText);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new AppError(502, 'INVALID_LLM_OUTPUT', 'Groq brief output must be a JSON object.');
  }

  const fields = {
    name: baseline.name,
    overview: pickValidatedField(parsed.overview, baseline.overview),
    deliverables: pickValidatedField(parsed.deliverables, baseline.deliverables),
    pages: pickValidatedField(parsed.pages, baseline.pages),
    features: pickValidatedField(parsed.features, baseline.features),
    content: pickValidatedField(parsed.content, baseline.content),
    constraints: pickValidatedField(parsed.constraints, baseline.constraints),
    deadline: pickValidatedField(parsed.deadline, baseline.deadline),
    responsibilities: pickValidatedField(parsed.responsibilities, baseline.responsibilities),
    milestones: pickValidatedField(parsed.milestones, baseline.milestones),
    acceptance: pickValidatedField(parsed.acceptance, baseline.acceptance),
    pending: pickValidatedField(parsed.pending, baseline.pending),
    excluded: pickValidatedField(parsed.excluded, baseline.excluded),
    openQuestions: pickValidatedField(parsed.openQuestions, baseline.openQuestions),
  };

  return {
    fields,
    source: 'ai',
    provider: config.provider,
    model: config.model,
  };
}

export function applyUpdatesService({ project, proposal, approved }, { config } = {}) {
  const proposedBy = config?.mockMode ? 'mock-analyzer' : `${config?.provider || 'ai'}-agent`;
  const result = validateAndApplyApprovedUpdate(project, proposal, approved, proposedBy);
  return {
    ...result,
    source: config?.mockMode ? 'mock' : 'ai',
  };
}
