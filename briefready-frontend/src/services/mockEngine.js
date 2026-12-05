/**
 * MOCK ENGINE — NOT AI.
 *
 * Deterministic, rule-based stand-in used ONLY when the Express backend is unreachable.
 * It exists so the UI can be demonstrated end-to-end. Everything it returns is tagged
 * source:"mock" by the API layer and labelled as mock data in the UI.
 * It never invents requirements: every confirmed/unclear item points at an exact
 * phrase and character offsets in the message it came from.
 */
import { uid, nowISO } from '../utils/helpers';
import { applyProposal } from '../utils/project';

const NUMBER_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12 };
const toNum = (s) => (/^\d+$/.test(s) ? Number(s) : NUMBER_WORDS[s.toLowerCase()]);
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const APOS = "['’]";

const EXCLUDE = new RegExp(
  `\\b(don${APOS}?t|do not|doesn${APOS}?t|does not|no need|not need|need no|without|not required|won${APOS}?t|no longer|remove|drop|skip|not want|not include|isn${APOS}?t needed|not necessary|not interested)\\b`,
  'i'
);
const DEFER = /\b(later|next phase|phase (?:2|two)|not now|afterwards|down the line|in the future)\b/i;
const PENDING = /\b(maybe|perhaps|possibly|might|could|would be nice|if possible|not sure|thinking (?:about|of)|optional|nice to have|consider)\b/i;
const REVISION = /\b(actually|instead|change[ds]?|revis(?:e|ed)|updated?|rather|make it|moved?|now|correction)\b/i;
const AMBIGUOUS = /\b(maybe|not sure|depends|i think|whatever|something|anything|you decide|up to you|surprise me|somewhere)\b/i;

const MONTHS = 'jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec';
const NUM = '\\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve';
const PAGE_NAMES = ['home', 'about us', 'about', 'menu', 'gallery', 'contact us', 'contact', 'services', 'pricing', 'blog', 'portfolio', 'faq', 'shop', 'products', 'booking', 'testimonials', 'team'];
const ALT = PAGE_NAMES.join('|');

const DELIVERABLE = /\b(e-?commerce (?:store|site|website)|online store|web ?site|web app(?:lication)?|mobile app|landing page|logo|brand(?:ing)? identity|portfolio site|poster|brochure|dashboard|app)\b/i;
const PAGE_COUNT = new RegExp(`\\b(${NUM})[- ]pages?\\b`, 'i');
const PAGE_LIST = new RegExp(`\\b(?:${ALT})(?:\\s*(?:,|and|&)\\s*(?:and\\s+)?(?:${ALT}))+\\b`, 'i');
const PAGE_NAME_ITEM = new RegExp(`\\b(?:${ALT})\\b`, 'gi');
const DEADLINE_BY = new RegExp(
  `\\b(?:launch(?:ed|ing)?\\s+(?:by|on)|deliver(?:ed)?\\s+(?:by|on)|by|before|until|no later than|deadline(?: is)?)\\s+((?:next|this)\\s+(?:week|month)|end of (?:the )?(?:week|month|year)|tomorrow|(?:${MONTHS})[a-z]*\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?|\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?(?:${MONTHS})[a-z]*(?:,?\\s+\\d{4})?)`,
  'i'
);
const DEADLINE_WITHIN = new RegExp(`\\bwithin\\s+((?:${NUM}|a)\\s+(?:days?|weeks?|months?))`, 'i');
const PROVIDE = new RegExp(`\\b(?:we|i)(?:${APOS}ll|\\s+will|\\s+can|\\s+shall)\\s+(?:provide|supply|send|write|give|share)\\s+[^.;\\n]+|\\bwe already have (?:a )?logo(?: and [^.!?\\n]+)?\\.?`, 'i');
const BUDGET = /(?:₹|rs\.?\s?|inr\s?|\$|usd\s?)\s?\d[\d,]*(?:\.\d+)?\s?(?:k|lakhs?|lacs?)?|\b\d[\d,]*\s?(?:rupees|dollars|usd|inr)\b/i;

const FEATURES = [
  ['Product pages', /\bproduct pages?\b/i],
  ['Contact form', /\bcontact (?:form|page form)\b/i],
  ['Online ordering', /\b(?:online|web) ordering\b|\border(?:ing)? online\b/i],
  ['User login', /\b(?:user )?(?:login|log-in|sign[- ]?in|sign[- ]?up|registration|authentication)\b/i],
  ['Secure payments', /\b(?:secure )?payments?(?: gateway)?\b|\bcheckout\b|\bpay online\b/i],
  ['Booking system', /\b(?:booking|reservation|appointment)s?(?: system| form)?\b/i],
  ['Blog', /\bblog\b/i],
  ['Newsletter signup', /\bnewsletter\b/i],
  ['Search', /\bsearch (?:bar|function|feature|functionality)\b/i],
  ['Admin dashboard', /\badmin(?: panel| dashboard| area)\b/i],
  ['Live chat', /\b(?:live )?chat(?:bot)?\b/i],
  ['Social media links', /\bsocial media\b/i],
  ['Multilingual support', /\bmulti-?lingual\b|\bmultiple languages\b/i],
  ['SEO', /\bSEO\b/],
  ['Mobile responsive', /\bmobile[- ](?:friendly|responsive)\b|\bresponsive\b/i],
];

const VAGUE = [
  { key: 'modern', re: /\bmodern\b/i, name: 'Design style', category: 'Design & style', priority: 'medium',
    decision: 'Leaves open which visual style, references or competitor sites the client has in mind.',
    question: 'Can you share 2–3 websites or designs you like, so we know what “modern” means to you?' },
  { key: 'professional', re: /\bprofessional\b/i, name: 'Quality & tone', category: 'Design & style', priority: 'medium',
    decision: 'Leaves open the brand tone, colours, logo and quality bar.',
    question: 'What should “professional” look and feel like for your brand (colours, logo, tone)?' },
  { key: 'style', re: /\b(clean|beautiful|attractive|nice[- ]looking|user-friendly|creative|premium|unique|stylish|elegant)\b/i, name: 'Design adjective', category: 'Design & style', priority: 'medium',
    decision: 'Subjective wording that different people will interpret differently.',
    question: 'What does this wording mean to you in practice? An example would help.' },
  { key: 'simple', re: /\bsimple\b/i, name: 'Complexity level', category: 'Scope', priority: 'medium',
    decision: 'Leaves open whether “simple” means the look, the number of pages, or the features.',
    question: 'When you say “simple”, do you mean the design, the number of pages, or the features?' },
  { key: 'fast', re: /\b(quickly|fast|asap|soon|urgent(?:ly)?|right away)\b/i, name: 'Timeline', category: 'Deadline', priority: 'high',
    decision: 'No target date, so the deadline and delivery pace are still undecided.',
    question: 'What is the exact target date by which this needs to be launched?' },
  { key: 'affordable', re: /\b(affordable|cheap|low[- ]cost|budget[- ]friendly|reasonable(?: price| cost)?)\b/i, name: 'Budget', category: 'Constraints', priority: 'high',
    decision: 'No numeric range, so price and scope trade-offs cannot be decided.',
    question: 'What exact budget range do you have in mind for this project?' },
  { key: 'complete', re: /\b(complete|full(?:y)?[- ]featured|everything|all[- ]in[- ]one|comprehensive)\b/i, name: 'Definition of “complete”', category: 'Scope', priority: 'high',
    decision: 'Leaves open what must be included for the work to count as finished.',
    question: 'What exactly must be included for you to consider the project complete?' },
];

function clauseAround(text, i, j) {
  const sep = /[,;.!?\n]|\band\b|\bbut\b/gi;
  const before = text.slice(0, i);
  let s = 0;
  let m;
  while ((m = sep.exec(before))) s = m.index + m[0].length;
  const n = text.slice(j).search(/[,;.!?\n]|\band\b|\bbut\b/i);
  return text.slice(s, n === -1 ? text.length : j + n);
}

function sentenceAround(text, i, j) {
  const s = Math.max(text.lastIndexOf('.', i - 1), text.lastIndexOf('!', i - 1), text.lastIndexOf('?', i - 1), text.lastIndexOf('\n', i - 1)) + 1;
  const n = text.slice(j).search(/[.!?\n]/);
  return text.slice(s, n === -1 ? text.length : j + n);
}

const polarity = (clause) => (EXCLUDE.test(clause) ? 'exclude' : DEFER.test(clause) ? 'defer' : PENDING.test(clause) ? 'pending' : 'include');

/** Extract facts that are literally present in `text`, with exact offsets. */
export function extractFacts(text) {
  const facts = [];
  const at = (m, extra) => facts.push({ quote: m[0], start: m.index, end: m.index + m[0].length, polarity: 'include', ...extra });

  let m = text.match(DELIVERABLE);
  if (m) {
    const raw = m[0].toLowerCase();
    const v = /e-?commerce/i.test(raw) ? 'E-commerce website' : /web ?site/i.test(raw) ? 'Website' : cap(raw);
    at(m, { key: 'deliverable', category: 'Deliverables', name: 'Type', value: v });
  }

  const cm = text.match(PAGE_COUNT);
  const lm = text.match(PAGE_LIST);
  if (cm || lm) {
    let start = Infinity, end = -1, count = null, names = [];
    const useBoth = cm && lm && Math.max(cm.index + cm[0].length, lm.index + lm[0].length) - Math.min(cm.index, lm.index) <= 160;
    if (cm) { start = cm.index; end = cm.index + cm[0].length; count = toNum(cm[1]); }
    if (lm && (!cm || useBoth)) {
      start = Math.min(start, lm.index); end = Math.max(end, lm.index + lm[0].length);
      names = [...lm[0].matchAll(PAGE_NAME_ITEM)].map((x) => cap(x[0].toLowerCase()));
    }
    const value = [count ? `${count} pages` : '', names.length ? names.join(', ') : ''].filter(Boolean).join(': ');
    facts.push({ key: 'pages', category: 'Pages', name: 'Pages', value, quote: text.slice(start, end), start, end, polarity: 'include' });
  }

  m = text.match(DEADLINE_BY);
  if (m) at(m, { key: 'deadline', category: 'Deadline', name: 'Deadline', value: cap(m[1]) });
  else if ((m = text.match(DEADLINE_WITHIN))) at(m, { key: 'deadline', category: 'Deadline', name: 'Deadline', value: `Within ${m[1]}` });

  m = text.match(PROVIDE);
  if (m) {
    const isLogoOnly = /^we already have (?:a )?logo\.?$/i.test(m[0].trim());
    at(m, {
      key: isLogoOnly ? 'brand_logo' : 'content',
      category: 'Content',
      name: isLogoOnly ? 'Logo' : 'Content & assets',
      value: isLogoOnly ? 'Already available' : m[0],
    });
  }

  m = text.match(BUDGET);
  if (m) at(m, { key: 'budget', category: 'Constraints', name: 'Budget', value: m[0] });

  FEATURES.forEach(([name, re]) => {
    const x = text.match(re);
    if (!x) return;
    const end = x.index + x[0].length;
    at(x, { key: `feature:${name}`, category: 'Features', name, value: cap(x[0]), polarity: polarity(clauseAround(text, x.index, end)) });
  });
  return facts;
}

const hist = (value, messageId) => [{ event: 'extracted', oldValue: null, newValue: value || null, sourceMessageId: messageId, actor: 'mock-analyzer', timestamp: nowISO() }];

export function mockAnalyze({ text, messageId = 'msg_1' }) {
  const facts = extractFacts(text);
  const requirements = [];
  const add = (o) => requirements.push({ id: `R${requirements.length + 1}`, value: '', evidence: [], question: null, priority: 'medium', ...o, history: hist(o.value, messageId) });
  const ev = (f) => [{ messageId, quote: f.quote, start: f.start, end: f.end }];

  facts.forEach((f) => {
    const isFeature = f.key.startsWith('feature:');
    const base = { key: f.key, name: f.name, category: f.category, evidence: ev(f) };
    const lc = f.name.toLowerCase();
    if (!isFeature || f.polarity === 'include') {
      add({ ...base, value: f.value, status: 'confirmed', scope: 'included', explanation: 'Stated directly by the client, so it is recorded as confirmed.', priority: 'high' });
    } else if (f.polarity === 'exclude') {
      add({ ...base, value: 'Explicitly excluded by client', status: 'confirmed', scope: 'excluded', explanation: 'The client clearly rejected this, so it is recorded as explicitly excluded.' });
    } else if (f.polarity === 'defer') {
      add({ ...base, value: 'Deferred', status: 'deferred', scope: 'pending', priority: 'high', explanation: 'Postponed by the client. It stays pending and is not treated as included.', question: `Should ${lc} be part of this project now, or a later phase?` });
    } else {
      add({ ...base, value: 'Mentioned as a possibility', status: 'unclear', scope: 'pending', priority: 'high', explanation: 'Only mentioned tentatively (e.g. “maybe”), so it is not treated as agreed scope.', question: `Do you want ${lc} included in this project? If yes, what should it do?` });
    }
  });

  VAGUE.forEach((v) => {
    const x = text.match(v.re);
    if (!x) return;
    add({ key: `vague:${v.key}`, name: v.name, category: v.category, value: x[0], status: 'unclear', scope: 'pending', priority: v.priority, evidence: [{ messageId, quote: x[0], start: x.index, end: x.index + x[0].length }], explanation: `“${x[0]}” is subjective. ${v.decision}`, question: v.question });
  });

  const has = (k) => facts.some((f) => f.key === k);
  const isWeb = /web ?site|web app|landing page|portfolio site|online store|e-?commerce/i.test(text);
  const isEcommerce = /e-?commerce|online store|product pages|checkout/i.test(text);
  const isSmall = /\b(logo|poster|brochure)\b/i.test(text) && !isWeb;
  const missing = (key, name, category, priority, explanation, question) =>
    add({ key, name, category, status: 'missing', scope: 'pending', priority, explanation, question });

  if (!has('deliverable')) missing('deliverable', 'Deliverable type', 'Deliverables', 'high', 'The request does not say what should be produced.', 'What exactly should we deliver (website, app, design, content…)?');
  if (isWeb && !has('pages')) missing('pages', 'Number of pages', 'Pages', 'high', 'No page count or page names were given, and pages drive effort and price.', 'How many pages do you need, and what should each one be called?');
  if (!facts.some((f) => f.key.startsWith('feature:'))) missing('features', 'Required features', 'Features', 'high', 'No specific features were mentioned.', 'Which features must be included from day one?');
  if (isEcommerce && !/\b(stripe|razorpay|paypal|square|adyen|paystack)\b/i.test(text)) {
    missing('payment_gateway', 'Payment gateway', 'Features', 'high', 'Secure payments were requested, but no payment processor (e.g. Stripe, Razorpay, PayPal) was specified.', 'Which payment gateway(s) should we integrate (e.g., Stripe, Razorpay, PayPal)?');
  }
  if (isWeb && !/\b(vercel|netlify|aws|hostinger|shopify|hosting|domain)\b/i.test(text)) {
    missing('hosting', 'Hosting preference', 'Responsibilities', 'medium', 'No hosting platform or domain ownership preference was stated.', 'Do you already have a domain and hosting provider, or should we recommend one?');
  }
  if (isEcommerce && !/\bmobile app\b/i.test(text)) {
    missing('mobile_app', 'Mobile app?', 'Deliverables', 'medium', 'It is unclear whether mobile web responsiveness is enough or if a native mobile app is also expected.', 'Is a mobile-responsive website sufficient, or do you also need a native iOS/Android app?');
  }
  if (isWeb && !has('feature:SEO')) {
    missing('seo', 'SEO requirements', 'Features', 'medium', 'No search engine optimization or analytics requirements were specified.', 'Do you need technical SEO setup, metadata templates, or analytics tracking?');
  }
  if (!has('content')) missing('content', 'Content provider', 'Content', 'medium', 'It is not stated who provides product copy, images, or written page content.', 'Who will provide the text copy, product descriptions, and photography?');
  if (isEcommerce || isWeb) {
    missing('support', 'Post-launch support', 'Acceptance criteria', 'low', 'No maintenance, SLA, or post-launch support window was discussed.', 'Do you need ongoing post-launch maintenance, updates, or training?');
  }
  if (!has('deadline') && !VAGUE.some((v) => v.key === 'fast' && v.re.test(text))) {
    missing('deadline', 'Deadline', 'Deadline', 'high', 'No date or time frame was stated.', 'By what date does this need to be delivered?');
  }
  if (!isSmall && !isEcommerce) {
    missing('milestones', 'Milestones', 'Milestones', 'low', 'No checkpoints or stages were mentioned.', 'Would you like the work delivered in stages? What should be ready at each checkpoint?');
    missing('acceptance', 'Acceptance criteria', 'Acceptance criteria', 'low', 'There is no definition of done yet.', 'How will you decide the work is finished and approved?');
  }

  return { requirements };
}

export function mockProcessReply({ project, text, messageId }) {
  const reqs = project.requirements;
  const facts = extractFacts(text);
  const proposals = [];
  const unmatched = [];

  facts.forEach((f) => {
    const r = reqs.find((x) => x.key === f.key);
    const sentence = sentenceAround(text, f.start, f.end);
    const revision = REVISION.test(sentence);
    const P = (type, extra) =>
      proposals.push({
        id: uid('P'), messageId, type, reqId: r ? r.id : null, reqName: r ? r.name : f.name, category: r ? r.category : f.category, key: f.key,
        previousValue: r ? r.value || '(not specified)' : '—', previousStatus: r ? r.status : null,
        quote: f.quote, start: f.start, end: f.end, decision: 'pending', createdAt: nowISO(), ...extra,
      });
    const prevQuote = r && r.evidence[0] ? r.evidence[0].quote : null;
    const conflict = (why) => P('Conflict', {
      proposedValue: f.value, proposedStatus: 'conflict', proposedScope: r ? r.scope : 'pending', previousQuote: prevQuote,
      explanation: why, action: 'Flag as a conflict and ask the client to confirm. Nothing is overwritten.',
      question: `Earlier: ${prevQuote ? `“${prevQuote}”` : `“${r.value}”`}. Now: “${f.quote}”. Which one should we use for ${r.name.toLowerCase()}?`,
    });

    if (!f.key.startsWith('feature:')) {
      if (!r) return P('Add', { proposedValue: f.value, proposedStatus: 'confirmed', proposedScope: 'included', explanation: 'A detail the original request did not contain.', action: `Add “${f.name}” as a confirmed requirement.` });
      if (['missing', 'unclear', 'deferred'].includes(r.status)) return P('Resolve', { proposedValue: f.value, proposedStatus: 'confirmed', proposedScope: 'included', explanation: 'The client gave a clear answer to a pending item.', action: `Resolve “${r.name}” with the proposed value.` });
      if (r.status === 'conflict') return conflict('This item is already in conflict and the reply gives another value.');
      if (norm(r.value) === norm(f.value)) return;
      if (revision) return P('Modify', { proposedValue: f.value, proposedStatus: 'confirmed', proposedScope: 'included', explanation: 'The wording signals a deliberate change. The old value is kept in history as superseded.', action: `Replace the value of “${r.name}” and keep the old value in history.` });
      return conflict('The reply differs from the confirmed value and does not say it is a change.');
    }

    const confirmedIn = r && r.status === 'confirmed' && r.scope === 'included';
    const excluded = r && r.scope === 'excluded';
    if (f.polarity === 'defer') {
      if (r && r.status === 'deferred') return;
      return P('Defer', { proposedValue: 'Deferred', proposedStatus: 'deferred', proposedScope: 'pending', explanation: 'The client postponed the decision. It stays pending and is not treated as included.', action: `Keep “${f.name}” pending and mark it deferred.`, question: `Should ${f.name.toLowerCase()} be part of this project now, or a later phase?` });
    }
    if (f.polarity === 'exclude') {
      if (excluded) return;
      if (confirmedIn && !revision) return conflict('The feature was previously included and is now rejected without saying it is a change.');
      return P('Exclude', { proposedValue: 'Explicitly excluded by client', proposedStatus: 'confirmed', proposedScope: 'excluded', explanation: 'The client clearly rejected this feature.', action: `Mark “${f.name}” as explicitly excluded.` });
    }
    if (f.polarity === 'include') {
      if (confirmedIn) return;
      if (excluded) return conflict('The client previously rejected this feature and is now asking for it.');
      if (r) return P('Resolve', { proposedValue: f.value, proposedStatus: 'confirmed', proposedScope: 'included', explanation: 'The client now clearly asks for this feature.', action: `Confirm “${f.name}” as included work.` });
      return P('Add', { proposedValue: f.value, proposedStatus: 'confirmed', proposedScope: 'included', explanation: 'A new request that was not in the original scope. Review the effort and price impact before accepting.', action: `Add “${f.name}” as a new requirement.` });
    }
    if (r) return unmatched.push({ quote: f.quote, start: f.start, end: f.end, message: 'Tentative wording (“maybe”, “if possible”) is not enough to change anything. Ask a focused question.' });
    P('Add', { proposedValue: 'Mentioned as a possibility', proposedStatus: 'unclear', proposedScope: 'pending', explanation: 'A tentative new idea. It stays outside confirmed scope until the client decides.', action: `Track “${f.name}” as a pending possibility.`, question: `Do you want ${f.name.toLowerCase()} included in this project?` });
  });

  for (const s of text.matchAll(/[^.!?\n]+[.!?]?/g)) {
    const q = s[0].trim();
    if (!q || !AMBIGUOUS.test(q)) continue;
    const start = s.index + (s[0].length - s[0].trimStart().length);
    const covered = facts.some((f) => f.start >= start && f.start < start + q.length);
    if (!covered) unmatched.push({ quote: q, start, end: start + q.length, message: 'Ambiguous. It could not be matched to a specific requirement, so nothing was guessed. Ask a focused question.' });
  }
  return { proposals, unmatched };
}

export function mockValidateScope({ project }) {
  const issues = [];
  project.requirements.forEach((r) => {
    const manual = r.history.some((h) => h.event === 'manual_edit');
    if (r.status === 'confirmed' && r.scope === 'included' && !r.evidence.length && !manual) issues.push({ reqId: r.id, message: `“${r.name}” is confirmed but has no source evidence.` });
    if (r.scope === 'excluded' && !r.evidence.length) issues.push({ reqId: r.id, message: `“${r.name}” is excluded without a client quote. Not requested is not the same as rejected.` });
    if (r.status === 'conflict') issues.push({ reqId: r.id, message: `“${r.name}” is in conflict and needs a client answer.` });
  });
  return { ok: issues.length === 0, issues, checkedAt: nowISO() };
}

export function mockApplyUpdate({ project, proposal }) {
  const next = applyProposal(project, proposal, 'mock-analyzer');
  return { requirements: next.requirements };
}
