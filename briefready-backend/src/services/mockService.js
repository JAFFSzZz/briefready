import {
  validateAndNormalizeAnalysis,
  validateAndNormalizeReplyProposals,
} from '../validation/schemas.js';

const VAGUE_RULES = [
  { key: 'modern', re: /\bmodern\b/i, name: 'Design style', category: 'Design & style', priority: 'medium', question: 'Can you share 2–3 websites or designs you like, so we know what “modern” means to you?' },
  { key: 'professional', re: /\bprofessional\b/i, name: 'Quality & tone', category: 'Design & style', priority: 'medium', question: 'What should “professional” look and feel like for your brand?' },
  { key: 'simple', re: /\bsimple\b/i, name: 'Complexity level', category: 'Scope', priority: 'medium', question: 'When you say “simple”, do you mean the design, number of pages, or features?' },
  { key: 'fast', re: /\b(quickly|fast|asap|soon|urgent(?:ly)?)\b/i, name: 'Timeline', category: 'Deadline', priority: 'high', question: 'What is the exact target date by which this needs to be launched?' },
  { key: 'affordable', re: /\b(affordable|cheap|low[- ]cost|budget[- ]friendly|reasonable)\b/i, name: 'Budget', category: 'Constraints', priority: 'high', question: 'What exact budget range do you have in mind for this project?' },
  { key: 'complete', re: /\b(complete|all[- ]in[- ]one|comprehensive)\b/i, name: 'Definition of “complete”', category: 'Scope', priority: 'high', question: 'What must be included for you to consider the project complete?' },
];

const FEATURE_RULES = [
  ['Product pages', /\bproduct pages?\b/i],
  ['Contact form', /\bcontact (?:form|page form)\b/i],
  ['Online ordering', /\b(?:online|web) ordering\b|\border(?:ing)? online\b/i],
  ['User login', /\b(?:user )?(?:login|sign[- ]?in|authentication)\b/i],
  ['Secure payments', /\b(?:secure )?payments?\b|\bcheckout\b/i],
  ['Admin dashboard', /\badmin(?: panel| dashboard)\b/i],
  ['Blog', /\bblog\b/i],
];

const EXCLUDE_RE = /\b(don['’]?t|do not|no need|not need|without|not required|drop|skip|not include)\b/i;
const DEFER_RE = /\b(later|next phase|phase (?:2|two)|not now|discussed later)\b/i;
const TENTATIVE_RE = /\b(maybe|perhaps|possibly|might|if possible|not sure|optional)\b/i;

function matchSpan(text, re) {
  const m = text.match(re);
  if (!m) return null;
  return { quote: m[0], start: m.index, end: m.index + m[0].length };
}

/**
 * Explicit development/demo mock analyzer.
 * Only used when MOCK_MODE=true in non-production environments.
 */
export function runMockAnalyze({ text, messageId = 'msg_1' }) {
  const requirements = [];
  const deliv = matchSpan(text, /\b(e-?commerce (?:store|site|website)|website|web app|mobile app|landing page)\b/i);
  if (deliv) {
    requirements.push({
      key: 'deliverable',
      name: 'Deliverable type',
      value: deliv.quote,
      status: 'confirmed',
      scope: 'included',
      category: 'Deliverables',
      priority: 'high',
      explanation: 'Stated directly in the client message.',
      evidence: [{ messageId, ...deliv }],
    });
  } else {
    requirements.push({
      key: 'deliverable',
      name: 'Deliverable type',
      value: '',
      status: 'missing',
      scope: 'pending',
      category: 'Deliverables',
      priority: 'high',
      explanation: 'No deliverable type was stated.',
      question: 'What exact deliverable do you need (website, web app, mobile app, design)?',
      evidence: [],
    });
  }

  for (const [name, re] of FEATURE_RULES) {
    const span = matchSpan(text, re);
    if (!span) continue;
    const around = text.slice(Math.max(0, span.start - 35), Math.min(text.length, span.end + 35));
    const isExcluded = EXCLUDE_RE.test(around);
    const isDeferred = DEFER_RE.test(around);
    const isTentative = TENTATIVE_RE.test(around);

    requirements.push({
      key: `feature:${name}`,
      name,
      value: isExcluded ? 'Explicitly excluded by client' : isDeferred ? 'Deferred' : span.quote,
      status: isExcluded ? 'confirmed' : isDeferred ? 'deferred' : isTentative ? 'proposed' : 'confirmed',
      scope: isExcluded ? 'excluded' : isDeferred || isTentative ? 'pending' : 'included',
      category: 'Features',
      priority: 'high',
      explanation: isExcluded
        ? 'Explicitly rejected by the client.'
        : isTentative
          ? 'Mentioned tentatively; kept outside confirmed scope.'
          : 'Mentioned in the client message.',
      question: isTentative ? `Should ${name.toLowerCase()} be included in Phase 1?` : null,
      evidence: [{ messageId, ...span }],
    });
  }

  for (const rule of VAGUE_RULES) {
    const span = matchSpan(text, rule.re);
    if (!span) continue;
    requirements.push({
      key: `vague:${rule.key}`,
      name: rule.name,
      value: span.quote,
      status: 'unclear',
      scope: 'pending',
      category: rule.category,
      priority: rule.priority,
      explanation: `“${span.quote}” is subjective wording that leaves key scope details open.`,
      question: rule.question,
      evidence: [{ messageId, ...span }],
    });
  }

  if (!/\b(by|before|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|\d{4})\b/i.test(text)) {
    requirements.push({
      key: 'deadline',
      name: 'Deadline',
      value: '',
      status: 'missing',
      scope: 'pending',
      category: 'Deadline',
      priority: 'high',
      explanation: 'No specific target launch date was stated.',
      question: 'What is your target launch date?',
      evidence: [],
    });
  }

  return {
    ...validateAndNormalizeAnalysis({ requirements }, text, messageId),
    source: 'mock',
  };
}

export function runMockProcessReply({ project, text, messageId }) {
  const proposals = [];
  const unmatched = [];
  const reqs = project.requirements || [];

  const deadlineMatch = matchSpan(text, /\b(?:by|launch(?:ed)? by)\s+([A-Za-z]+\s+\d{1,2}(?:,\s*\d{4})?)/i);
  if (deadlineMatch) {
    const target = reqs.find((r) => r.key === 'deadline' || r.category === 'Deadline');
    if (target) {
      proposals.push({
        type: target.status === 'confirmed' ? 'Conflict' : 'Resolve',
        reqId: target.id,
        reqName: target.name,
        proposedValue: deadlineMatch.quote,
        proposedStatus: target.status === 'confirmed' ? 'conflict' : 'confirmed',
        proposedScope: target.status === 'confirmed' ? target.scope : 'included',
        quote: deadlineMatch.quote,
        start: deadlineMatch.start,
        end: deadlineMatch.end,
        explanation: 'Client provided a target date in reply.',
        action: target.status === 'confirmed' ? 'Flag conflict for review.' : 'Resolve deadline requirement.',
      });
    }
  }

  if (/\b(maybe|not sure|you decide)\b/i.test(text)) {
    unmatched.push({
      quote: text.slice(0, Math.min(text.length, 120)),
      start: 0,
      end: Math.min(text.length, 120),
      message: 'Ambiguous wording detected in reply; ask a focused follow-up question.',
    });
  }

  return {
    ...validateAndNormalizeReplyProposals({ proposals, unmatched }, project, text, messageId),
    source: 'mock',
  };
}

