import {
  validateAndNormalizeAnalysis,
  validateAndNormalizeReplyProposals,
} from '../validation/schemas.js';

const VAGUE_RULES = [
  {
    key: 'vague:modern',
    re: /\bmodern\b/i,
    name: 'Design style',
    category: 'Design & style',
    priority: 'medium',
    question: 'Can you share 2-3 websites or designs you like so we know what "modern" means to you?',
  },
  {
    key: 'vague:professional',
    re: /\bprofessional\b/i,
    name: 'Quality & tone',
    category: 'Design & style',
    priority: 'medium',
    question: 'What should "professional" look and feel like for your brand (colors, typography, tone)?',
  },
  {
    key: 'vague:simple',
    re: /\bsimple\b/i,
    name: 'Complexity level',
    category: 'Scope',
    priority: 'medium',
    question: 'When you say "simple", do you mean visual design, page count, or feature set?',
  },
  {
    key: 'vague:fast',
    re: /\b(quickly|fast|asap|soon|urgent(?:ly)?)\b/i,
    name: 'Timeline',
    category: 'Deadline',
    priority: 'high',
    question: 'What is the exact target date or day count by which this needs to be launched?',
  },
  {
    key: 'vague:affordable',
    re: /\b(affordable|cheap|low[- ]cost|budget[- ]friendly|reasonable(?:\s+(?:price|budget|cost))?)\b/i,
    name: 'Budget constraint',
    category: 'Constraints',
    priority: 'high',
    question: 'What exact budget range or ceiling do you have in mind for this project?',
  },
  {
    key: 'vague:complete',
    re: /\b(complete|all[- ]in[- ]one|comprehensive)\b/i,
    name: 'Definition of "complete"',
    category: 'Scope',
    priority: 'high',
    question: 'What exact deliverables and features must be included for the build to count as complete?',
  },
];

// Granular feature & integration extraction rules (kept distinct — never collapse distinct capabilities)
const FEATURE_RULES = [
  {
    key: 'feature:Product catalog',
    name: 'Product catalog',
    category: 'Features',
    priority: 'high',
    re: /\b(?:(?:full\s+|online\s+|store\s+|clothing\s+|fashion\s+)?(?:product\s+)?catalog(?:\s+(?:of\s+products|management|setup))?|merchandise\s+catalog|product\s+(?:pages?|listings?|categories|collections?|showcase|display)|display(?:ing)?\s+(?:our\s+|the\s+)?products?)\b/i,
  },
  {
    key: 'feature:Product browsing',
    name: 'Product browsing',
    category: 'Features',
    priority: 'high',
    re: /\b(?:product\s+browsing|brows(?:e|ing)\s+(?:(?:the|our|a)\s+)?(?:products?|items|(?:product\s+)?catalog|categories)|category\s+browsing)\b/i,
  },
  {
    key: 'feature:Product filtering',
    name: 'Product filtering',
    category: 'Features',
    priority: 'high',
    re: /\b(?:(?:product\s+)?filter(?:s|ing)?(?:\s+(?:products?|items))?\s+by\s+[^,.;!\n]+|(?:size\s+(?:and|&)\s+price|price\s+(?:and|&)\s+size)\s+filter(?:s|ing)?|(?:product\s+)?filter(?:s|ing)?)\b/i,
  },
  {
    key: 'feature:Search',
    name: 'Product search',
    category: 'Features',
    priority: 'medium',
    re: /\b(?:product\s+)?search(?:\s+(?:products?|items|catalog|bar|box|function|functionality|feature))?\b/i,
  },
  {
    key: 'feature:Customer registration',
    name: 'Customer registration',
    category: 'Features',
    priority: 'high',
    re: /\b(?:(?:customer|user|buyer|shopper|member)\s+)?(?:registration|sign[- ]?up|register(?:ing)?)\b|\bcreat(?:e|ing)\s+(?:an?\s+)?(?:customer\s+|user\s+)?accounts?\b/i,
  },
  {
    key: 'feature:Customer login',
    name: 'Customer login',
    category: 'Features',
    priority: 'high',
    re: /\b(?:(?:customer|user|buyer|shopper|member)\s+)?(?:login|log\s+in|sign[- ]?in|authentication)\b/i,
  },
  {
    key: 'feature:Saved addresses',
    name: 'Saved delivery addresses',
    category: 'Features',
    priority: 'high',
    re: /\b(?:saved?\s+(?:delivery|shipping)\s+address(?:es)?|delivery\s+address(?:es)?|shipping\s+address(?:es)?|address\s+(?:book|management)|manage\s+(?:delivery|shipping)\s+address(?:es)?)\b/i,
  },
  {
    key: 'feature:Cart & checkout',
    name: 'Shopping cart & checkout',
    category: 'Features',
    priority: 'high',
    re: /\b(?:shopping\s+cart(?:\s*(?:and|&)\s*checkout)?|cart\s*(?:&|and)\s*checkout|checkout(?:\s+(?:flow|process|page))?)\b/i,
  },
  {
    key: 'feature:Wishlist',
    name: 'Wishlist',
    category: 'Features',
    priority: 'medium',
    re: /\b(?:wish\s*lists?|save\s+for\s+later|favorite\s+items?)\b/i,
  },
  {
    key: 'feature:Payment gateway',
    name: 'Payment gateway',
    category: 'Features',
    priority: 'high',
    re: /\b(stripe|razorpay|paypal|square|adyen|paystack|cashfree|phonepe|braintree)\b/i,
  },
  {
    key: 'feature:Payments',
    name: 'Online payments',
    category: 'Features',
    priority: 'high',
    re: /\b(?:secure\s+|online\s+|card\s+|digital\s+)?payments?(?:\s+(?:processing|gateway|integration))?\b/i,
  },
  {
    key: 'feature:Shipping & fulfillment',
    name: 'Shipping & delivery options',
    category: 'Features',
    priority: 'high',
    re: /\b(?:shipping(?:\s+(?:options?|rates?|zones?|calculator|rules?|integration|methods?))?|delivery\s+options?)\b/i,
  },
  {
    key: 'feature:Order tracking',
    name: 'Order tracking',
    category: 'Features',
    priority: 'high',
    re: /\b(?:order\s+(?:status\s+)?tracking|track(?:ing)?\s+(?:their\s+|customer\s+|my\s+)?orders?|live\s+order\s+status)\b/i,
  },
  {
    key: 'feature:WhatsApp notifications',
    name: 'WhatsApp notifications',
    category: 'Features',
    priority: 'medium',
    re: /\bwhatsapp(?:\s+(?:order\s+)?(?:updates?|notifications?|alerts?|messages?|integration))?\b/i,
  },
  {
    key: 'feature:Email confirmations',
    name: 'Email confirmations',
    category: 'Features',
    priority: 'medium',
    re: /\bemail(?:\s+order)?\s+(?:confirmations?|receipts?|notifications?|alerts?)\b|\border\s+confirmations?\b/i,
  },
  {
    key: 'feature:Inventory management',
    name: 'Inventory management',
    category: 'Features',
    priority: 'high',
    re: /\b(?:inventory(?:\s+(?:management|tracking|alerts?|sync|control))?|stock\s+(?:levels?|tracking|management))\b/i,
  },
  {
    key: 'feature:Admin dashboard',
    name: 'Admin dashboard',
    category: 'Features',
    priority: 'high',
    re: /\b(?:admin(?:istrator)?\s+(?:panel|dashboard|portal|console|interface)|back[- ]?office)\b/i,
  },
  {
    key: 'feature:Online ordering',
    name: 'Online ordering',
    category: 'Features',
    priority: 'high',
    re: /\b(?:online|web)\s+ordering\b|\border(?:ing)?\s+online\b/i,
  },
  {
    key: 'feature:Contact form',
    name: 'Contact form',
    category: 'Features',
    priority: 'medium',
    re: /\bcontact\s+(?:form|page form)\b/i,
  },
  {
    key: 'feature:Mobile responsiveness',
    name: 'Mobile responsiveness',
    category: 'Features',
    priority: 'medium',
    re: /\b(?:mobile[- ]?(?:friendly|first|responsive)|responsive(?:\s+(?:web|design|layout|site|website))?)\b/i,
  },
  {
    key: 'feature:SEO',
    name: 'SEO setup',
    category: 'Features',
    priority: 'medium',
    re: /(?:\bSEO\b|search\s+engine\s+optimization)/i,
  },
  {
    key: 'feature:Analytics',
    name: 'Analytics & tracking',
    category: 'Features',
    priority: 'medium',
    re: /\b(?:google\s+analytics|analytics(?:\s+dashboard|\s+tracking)?|ga4|conversion\s+tracking)\b/i,
  },
  {
    key: 'feature:Coupons & discounts',
    name: 'Discounts & promo codes',
    category: 'Features',
    priority: 'low',
    re: /\b(?:coupons?|promo\s+codes?|discount\s+codes?)\b/i,
  },
  {
    key: 'feature:Reviews',
    name: 'Product reviews',
    category: 'Features',
    priority: 'low',
    re: /\b(?:customer|product)\s+reviews?\b/i,
  },
  {
    key: 'feature:Blog',
    name: 'Blog',
    category: 'Features',
    priority: 'medium',
    re: /\bblog\b/i,
  },
  {
    key: 'feature:Live chat',
    name: 'Live chat',
    category: 'Features',
    priority: 'low',
    re: /\b(?:live\s+chat|chatbot)\b/i,
  },
];

// Natural-language negation patterns scoped strictly to the immediate clause
const EXCLUDE_PHRASE_RE =
  /\b(?:(?:for now,?\s*)?(?:we|i)\s+(?:don['’]?t|do not|won['’]?t|will not)\s+(?:need|want|include|require|build)|(?:we|i)\s+(?:are|'re|am)\s+not\s+looking\s+for|no\s+need\s+for|not\s+required|not\s+needed|not\s+looking\s+for|not\s+build(?:ing)?|without|exclude(?:d)?|out of scope|skip|drop)\b|\bno\s+(?:(?:native|extra|additional|separate)\s+)?$/i;
const TRAILING_EXCLUDE_RE = /^\s*(?:is|are)?\s*(?:not\s+required|not\s+needed|not\s+included|excluded|out\s+of\s+scope)\b/i;

const DEFER_RE = /\b(later|next phase|phase\s*(?:2|two)|future release|not now|discussed later|phase ii)\b/i;
const TENTATIVE_RE = /\b(maybe|perhaps|possibly|might|could|if possible|not sure|optional|nice to have)\b/i;

const KNOWN_PAYMENT_PROCESSORS_RE = /\b(stripe|razorpay|paypal|square|adyen|paystack|cashfree|phonepe|braintree)\b/i;
const KNOWN_SHIPPING_DETAILS_RE = /\b(flat[- ]rate|free shipping|fedex|ups|dhl|usps|shiprocket|delhivery|weight[- ]based|zone[- ]based|table rate)\b/i;
const KNOWN_HOSTING_RE = /\b(aws|vercel|netlify|render|shopify|hostinger|cloudflare|digitalocean|heroku|managed hosting|cloud hosting|existing hosting)\b/i;

const DELIVERABLE_WEB_RE =
  /\b(e-?commerce\s+(?:store|site|website|platform|portal)|online\s+(?:store|shop|marketplace)|multi-vendor\s+marketplace|web\s*site|web\s+app(?:lication)?|saas\s+(?:platform|dashboard|app)|landing\s+page|portfolio\s+site)\b/i;
const MOBILE_APP_RE =
  /\b(?:native\s+)?(?:(?:iOS|Android)(?:\s*(?:\/|or|and)\s*(?:iOS|Android))?\s+)?mobile\s+app(?:lication)?s?\b|\bnative\s+(?:iOS|Android|mobile)\s+app(?:lication)?s?\b/i;

const PAGES_COUNT_RE = /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve)[- ]pages?\b/i;
const PAGES_LIST_RE =
  /\b(?:home|about(?:\s+us)?|shop|products?|cart|checkout|account|orders?|menu|gallery|contact(?:\s+us)?|faq|pricing|services)\s*(?:,\s*(?:and\s+)?|\s+and\s+)(?:home|about(?:\s+us)?|shop|products?|cart|checkout|account|orders?|menu|gallery|contact(?:\s+us)?|faq|pricing|services)(?:(?:\s*,\s*|\s+and\s+)(?:home|about(?:\s+us)?|shop|products?|cart|checkout|account|orders?|menu|gallery|contact(?:\s+us)?|faq|pricing|services))*\b/i;

const MONTHS_RE = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const EXPLICIT_DEADLINE_RE = new RegExp(
  `\\b(?:(?:launch(?:ed|ing)?|go[- ]live|deliver(?:ed|y)?|complete(?:d)?|target(?:\\s+date)?|due|deadline(?:\\s+is)?)\\s+(?:by|on|before|in)?\\s*|\\b(?:by|before)\\s+)(?:${MONTHS_RE}\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?|\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTHS_RE}\\.?(?:,?\\s+\\d{4})?|\\d{4}-\\d{2}-\\d{2}|\\d{1,2}[/-]\\d{1,2}[/-]\\d{2,4}|Q[1-4]\\s*\\d{4}|end of (?:the\\s+)?(?:week|month|quarter|year)|next (?:week|month))\\b|\\b(?:within|in)\\s+(?:\\d+|one|two|three|four|six)\\s+(?:days?|weeks?|months?)\\b`,
  'i'
);

const NUMERIC_BUDGET_RE =
  /(?:[$₹€£]\s*\d+(?:,\d+)*(?:\.\d+)?(?:\s*(?:k|m|lakhs?|lacs?))?|\b(?:usd|inr|eur|gbp|rs\.?)\s*\d+(?:,\d+)*(?:\.\d+)?(?:\s*(?:k|m|lakhs?|lacs?))?|\b\d+(?:,\d+)*(?:\.\d+)?(?:\s*(?:k|lakhs?|lacs?))?\s*(?:usd|inr|eur|gbp|dollars|rupees)\b)/i;
const BUDGET_QUALIFIER_RE = /\b(around|approx(?:imately)?|roughly|about|estimated|initially|starting)\b/i;
const BUDGET_FLEX_RE = /\b(consider increasing|flexible|negotiable|open to|willing to increase|stretch|adjustable)\b/i;

const ASSETS_RESPONSIBILITY_RE =
  /\b(?:we|client|our team|i)(?:'ll|\s+will|\s+can)?\s+(?:provide|supply|send|share|upload)\s+[^.;!\n]+|\bwe already have\s+(?:a\s+|our\s+)?(?:brand\s+)?(?:logo|branding|photos?|images?|photography|product\s+(?:data|photos?|copy)|copy|content|assets?)(?:\s+and\s+[^.;!\n]+)?/i;

const RETURNS_EXCHANGE_RE =
  /\breturns?\s*(?:,|and|&|\/)\s*exchanges?(?:\s+(?:policy|workflow|process|rules|window))?|\b(?:return|exchange|refund)\s+(?:policy|workflow|rules)\b/i;
const CONCRETE_RETURNS_POLICY_RE =
  /\b(?:\d+[- ]days?\s+(?:return|exchange|refund)|store\s+credit|no\s+returns?|final\s+sale|restocking\s+fee)\b/i;

const MILESTONE_RE = /\b(?:phase\s*[123]|milestone\s*\d+|weekly\s+(?:builds?|demos?|check-ins?)|staged\s+rollout)\b/i;

function matchSpan(text, re) {
  const m = text.match(re);
  if (!m) return null;
  return { quote: m[0], start: m.index, end: m.index + m[0].length };
}

/**
 * Isolate the immediate grammatical clause around `[index, endIndex]` so negations
 * in one sentence/conjunction do not bleed into positive features elsewhere.
 */
function clauseBounds(text, index, endIndex) {
  const leftText = text.slice(0, index);
  const punctLeft = Math.max(
    leftText.lastIndexOf('.'),
    leftText.lastIndexOf('!'),
    leftText.lastIndexOf('?'),
    leftText.lastIndexOf(';'),
    leftText.lastIndexOf('\n')
  );

  // Split left boundary on ", but ", ", however ", "but ", or "and we/I/no/not" without splitting inside "for now, we..."
  let conjEnd = 0;
  const conjRe = /\b(?:but|however)\b|\band\s+(?=(?:for\s+now|we|i|no|not|don['’]?t|do\s+not)\b)/gi;
  let cm;
  while ((cm = conjRe.exec(leftText))) {
    conjEnd = cm.index + cm[0].length;
  }

  // Only stop at a comma if it does not directly follow introductory "for now,"
  let commaLeft = leftText.lastIndexOf(',');
  if (commaLeft !== -1 && /\bfor\s+now$/i.test(leftText.slice(0, commaLeft).trim())) {
    commaLeft = leftText.slice(0, commaLeft).lastIndexOf(',');
  }

  const start = Math.max(0, punctLeft + 1, conjEnd, commaLeft + 1);
  const rightSlice = text.slice(endIndex);
  const rightRel = rightSlice.search(/[.!?;,\n]|\b(?:but|however)\b/i);
  const end = rightRel === -1 ? text.length : endIndex + rightRel;
  const clause = text.slice(start, end);
  const trailing = rightSlice.slice(0, rightRel === -1 ? rightSlice.length : rightRel);

  return {
    start,
    end,
    clause,
    prefix: text.slice(start, index),
    trailing,
  };
}

function detectPolarity(text, span) {
  const { start, clause, prefix, trailing } = clauseBounds(text, span.start, span.end);

  if (EXCLUDE_PHRASE_RE.test(prefix) || TRAILING_EXCLUDE_RE.test(trailing)) {
    // Capture the complete meaningful negative phrase inside this clause verbatim
    const trimmedLeading = prefix.length - prefix.trimStart().length;
    const negStart = start + trimmedLeading;
    const negEnd = TRAILING_EXCLUDE_RE.test(trailing)
      ? span.end + trailing.match(TRAILING_EXCLUDE_RE)[0].length
      : span.end;
    const fullNeg = text.slice(negStart, negEnd);
    return {
      polarity: 'exclude',
      span: fullNeg && fullNeg.length <= 120 ? { quote: fullNeg, start: negStart, end: negEnd } : span,
    };
  }

  if (DEFER_RE.test(clause) && !/\bfor now,?\s+we\s+don['’]?t\b/i.test(clause)) {
    return { polarity: 'defer', span };
  }
  if (TENTATIVE_RE.test(clause)) {
    return { polarity: 'tentative', span };
  }
  return { polarity: 'include', span };
}

function formatBudgetDetails(text, budgetSpan) {
  const sentenceStart = Math.max(
    text.lastIndexOf('.', budgetSpan.start - 1),
    text.lastIndexOf('!', budgetSpan.start - 1),
    text.lastIndexOf('?', budgetSpan.start - 1),
    text.lastIndexOf('\n', budgetSpan.start - 1)
  ) + 1;
  const sentenceEndRel = text.slice(budgetSpan.end).search(/[.!?\n]/);
  const sentenceEnd = sentenceEndRel === -1 ? text.length : budgetSpan.end + sentenceEndRel;

  const surrounding = text.slice(sentenceStart, sentenceEnd).trim();
  const trimStartOffset = text.slice(sentenceStart, sentenceEnd).length - text.slice(sentenceStart, sentenceEnd).trimStart().length;
  const fullSpan = {
    quote: surrounding,
    start: sentenceStart + trimStartOffset,
    end: sentenceStart + trimStartOffset + surrounding.length,
  };

  const raw = budgetSpan.quote;
  const currency = /₹|\b(?:inr|rs\.?|rupees)\b/i.test(raw)
    ? 'INR'
    : /€|\beur\b/i.test(raw)
      ? 'EUR'
      : /£|\bgbp\b/i.test(raw)
        ? 'GBP'
        : 'USD';
  const amountMatch = raw.match(/\d+(?:,\d+)*(?:\.\d+)?(?:\s*(?:k|m|lakhs?|lacs?))?/i);
  const amount = (amountMatch ? amountMatch[0] : raw).replace(/[,\s]+$/, '').trim();

  const isApprox = BUDGET_QUALIFIER_RE.test(surrounding);
  const isFlexible = BUDGET_FLEX_RE.test(surrounding);

  if (!isApprox && !isFlexible) {
    return {
      status: 'confirmed',
      scope: 'included',
      value: raw,
      span: budgetSpan,
      explanation: 'Explicit numeric budget stated in the request.',
      question: null,
    };
  }

  const qualifiers = [];
  if (isApprox) qualifiers.push('approximate / initially proposed');
  if (isFlexible) qualifiers.push('potentially negotiable');

  return {
    status: 'unclear',
    scope: 'pending',
    value: `${currency} ${amount} (${qualifiers.join('; ')})`,
    span: fullSpan,
    explanation: `Client proposed an initial budget of ${currency} ${amount} (${qualifiers.join(', ')}) rather than a fixed hard ceiling.`,
    question: `Is ${currency} ${amount} the firm Phase 1 budget cap, or under what scope conditions could it increase?`,
  };
}

/**
 * Deterministic development/offline analyzer.
 * Uses structured clause-aware extraction rules across deliverables, granular features,
 * budget/deadline preservation, explicit exclusions, and missing business decisions.
 */
export function runMockAnalyze({ text, messageId = 'msg_1' }) {
  const requirements = [];
  const seenKeys = new Set();

  function addReq(item) {
    if (!item?.key || seenKeys.has(item.key)) return;
    seenKeys.add(item.key);
    requirements.push({
      id: `R${requirements.length + 1}`,
      priority: 'medium',
      question: null,
      evidence: [],
      ...item,
    });
  }

  // 1 & 2. Primary Deliverable & Explicit Mobile Application mention/exclusion
  const deliv = matchSpan(text, DELIVERABLE_WEB_RE);
  const mobileSpan = matchSpan(text, MOBILE_APP_RE);
  const mobilePolarity = mobileSpan ? detectPolarity(text, mobileSpan) : null;

  if (deliv) {
    const { polarity, span } = detectPolarity(text, deliv);
    if (polarity === 'exclude') {
      addReq({
        key: 'deliverable:excluded',
        name: deliv.quote,
        value: 'Explicitly excluded by client',
        status: 'confirmed',
        scope: 'excluded',
        category: 'Scope Exclusions',
        priority: 'high',
        explanation: 'Explicitly rejected by the client in the request.',
        evidence: [{ messageId, ...span }],
      });
    } else {
      addReq({
        key: 'deliverable',
        name: 'Deliverable type',
        value: deliv.quote,
        status: polarity === 'tentative' ? 'unclear' : polarity === 'defer' ? 'deferred' : 'confirmed',
        scope: polarity === 'include' ? 'included' : 'pending',
        category: 'Deliverables',
        priority: 'high',
        explanation:
          polarity === 'include'
            ? 'Stated directly in the client message.'
            : 'Mentioned tentatively or deferred; requires confirmation.',
        question: polarity === 'include' ? null : 'Please confirm the exact Phase 1 deliverable.',
        evidence: [{ messageId, ...span }],
      });
    }
  } else if (!mobileSpan || mobilePolarity?.polarity === 'exclude') {
    addReq({
      key: 'deliverable',
      name: 'Deliverable type',
      value: '',
      status: 'missing',
      scope: 'pending',
      category: 'Deliverables',
      priority: 'high',
      explanation: 'No deliverable type was stated.',
      question: 'What exact deliverable do you need (website, web app, e-commerce store, mobile app)?',
    });
  }

  if (mobileSpan && mobilePolarity) {
    const { polarity, span } = mobilePolarity;
    if (polarity === 'exclude') {
      addReq({
        key: 'exclusion:mobile_app',
        name: 'Mobile application',
        value: 'Explicitly excluded by client',
        status: 'confirmed',
        scope: 'excluded',
        category: 'Scope Exclusions',
        priority: 'high',
        explanation: 'Client explicitly excluded native/mobile applications from current scope.',
        evidence: [{ messageId, ...span }],
      });
    } else {
      const asPrimaryDeliverable = !deliv;
      addReq({
        key: asPrimaryDeliverable ? 'deliverable' : 'deliverable:mobile_app',
        name: asPrimaryDeliverable ? 'Deliverable type' : 'Mobile application',
        value: polarity === 'defer' ? 'Deferred to later phase' : mobileSpan.quote,
        status: polarity === 'defer' ? 'deferred' : polarity === 'tentative' ? 'unclear' : 'confirmed',
        scope: polarity === 'include' ? 'included' : 'pending',
        category: 'Deliverables',
        priority: 'high',
        explanation:
          polarity === 'include'
            ? 'Explicitly requested as a deliverable.'
            : 'Mentioned tentatively or deferred; kept outside confirmed Phase 1 scope.',
        question: polarity === 'include' ? null : 'Should a mobile app be part of Phase 1 or deferred?',
        evidence: [{ messageId, ...span }],
      });
    }
  }

  // 3. Pages
  const pageCountSpan = matchSpan(text, PAGES_COUNT_RE);
  const pageListSpan = matchSpan(text, PAGES_LIST_RE);
  const pageSpan = pageCountSpan || pageListSpan;
  if (pageSpan) {
    addReq({
      key: 'pages',
      name: 'Pages',
      value: pageCountSpan && pageListSpan && pageCountSpan.start !== pageListSpan.start
        ? `${pageCountSpan.quote} (${pageListSpan.quote})`
        : pageSpan.quote,
      status: 'confirmed',
      scope: 'included',
      category: 'Pages',
      priority: 'high',
      explanation: 'Pages or page count stated directly in the client request.',
      evidence: [{ messageId, ...pageSpan }],
    });
  }

  // 4. Granular Feature & Integration Extraction
  for (const rule of FEATURE_RULES) {
    const rawSpan = matchSpan(text, rule.re);
    if (!rawSpan) continue;
    const { polarity, span } = detectPolarity(text, rawSpan);

    addReq({
      key: rule.key,
      name: rule.name,
      value:
        polarity === 'exclude'
          ? 'Explicitly excluded by client'
          : polarity === 'defer'
            ? 'Deferred'
            : polarity === 'tentative'
              ? `Tentative: ${rawSpan.quote}`
              : rawSpan.quote,
      status:
        polarity === 'exclude'
          ? 'confirmed'
          : polarity === 'defer'
            ? 'deferred'
            : polarity === 'tentative'
              ? 'proposed'
              : 'confirmed',
      scope: polarity === 'exclude' ? 'excluded' : polarity === 'include' ? 'included' : 'pending',
      category: polarity === 'exclude' ? 'Scope Exclusions' : rule.category,
      priority: rule.priority,
      explanation:
        polarity === 'exclude'
          ? 'Explicitly rejected by the client.'
          : polarity === 'defer'
            ? 'Explicitly deferred to a later phase.'
            : polarity === 'tentative'
              ? 'Mentioned tentatively; kept outside confirmed scope.'
              : 'Mentioned explicitly in the client message.',
      question:
        polarity === 'tentative' || polarity === 'defer'
          ? `Should ${rule.name.toLowerCase()} be included in Phase 1?`
          : null,
      evidence: [{ messageId, ...span }],
    });
  }

  // Only emit generic "Customer accounts" if neither explicit registration nor login was specified
  if (!seenKeys.has('feature:Customer registration') && !seenKeys.has('feature:Customer login')) {
    const accountsSpan = matchSpan(
      text,
      /\b(?:customer|user|buyer|shopper|member)\s+(?:accounts?|profiles?)\b/i
    );
    if (accountsSpan) {
      const { polarity, span } = detectPolarity(text, accountsSpan);
      addReq({
        key: 'feature:Customer accounts',
        name: 'Customer accounts',
        value:
          polarity === 'exclude'
            ? 'Explicitly excluded by client'
            : polarity === 'defer'
              ? 'Deferred'
              : polarity === 'tentative'
                ? `Tentative: ${accountsSpan.quote}`
                : accountsSpan.quote,
        status:
          polarity === 'exclude'
            ? 'confirmed'
            : polarity === 'defer'
              ? 'deferred'
              : polarity === 'tentative'
                ? 'proposed'
                : 'confirmed',
        scope: polarity === 'exclude' ? 'excluded' : polarity === 'include' ? 'included' : 'pending',
        category: polarity === 'exclude' ? 'Scope Exclusions' : 'Features',
        priority: 'high',
        explanation:
          polarity === 'exclude'
            ? 'Explicitly rejected by the client.'
            : polarity === 'defer'
              ? 'Explicitly deferred to a later phase.'
              : polarity === 'tentative'
                ? 'Mentioned tentatively; kept outside confirmed scope.'
                : 'Mentioned explicitly in the client message.',
        question:
          polarity === 'tentative' || polarity === 'defer'
            ? 'Should customer accounts be included in Phase 1?'
            : null,
        evidence: [{ messageId, ...span }],
      });
    }
  }

  // Follow-up clarification when product filtering attributes lack UX/logic rules
  if (seenKeys.has('feature:Product filtering')) {
    const filterReq = requirements.find((r) => r.key === 'feature:Product filtering');
    const hasFilterRules = /\b(multi[- ]?select|single[- ]?select|out of stock|price slider|currency)\b/i.test(text);
    if (filterReq?.scope === 'included' && !hasFilterRules) {
      addReq({
        key: 'clarification:filtering',
        name: 'Product filtering behavior',
        value: '',
        status: 'missing',
        scope: 'pending',
        category: 'Features',
        priority: 'medium',
        explanation: 'Filter attributes were mentioned, but multi-select, variant availability, and price bracket rules were not specified.',
        question: 'For product filtering, should users combine multiple sizes/filters, use predefined price brackets or sliders, and hide out-of-stock variants?',
      });
    }
  }

  // 5. Return & Exchange Policy
  const returnsSpan = matchSpan(text, RETURNS_EXCHANGE_RE);
  if (returnsSpan) {
    const { polarity, span } = detectPolarity(text, returnsSpan);
    if (polarity === 'exclude') {
      addReq({
        key: 'returns_exchange_policy',
        name: 'Return & exchange policy',
        value: 'Explicitly excluded by client',
        status: 'confirmed',
        scope: 'excluded',
        category: 'Scope Exclusions',
        priority: 'high',
        explanation: 'Client explicitly excluded returns/exchanges.',
        evidence: [{ messageId, ...span }],
      });
    } else if (CONCRETE_RETURNS_POLICY_RE.test(text)) {
      addReq({
        key: 'returns_exchange_policy',
        name: 'Return & exchange policy',
        value: returnsSpan.quote,
        status: 'confirmed',
        scope: 'included',
        category: 'Scope',
        priority: 'high',
        explanation: 'Concrete return/exchange policy rules stated.',
        evidence: [{ messageId, ...span }],
      });
    } else {
      addReq({
        key: 'returns_exchange_policy',
        name: 'Return & exchange policy',
        value: returnsSpan.quote,
        status: 'unclear',
        scope: 'pending',
        category: 'Scope',
        priority: 'high',
        explanation: 'Returns/exchanges were requested, but eligibility window, refund vs. exchange workflow, and return shipping rules remain undecided.',
        question: 'What is the return and exchange workflow (return window in days, refund vs. store credit, exchange inventory rules, and return shipping cost)?',
        evidence: [{ messageId, ...span }],
      });
    }
  }

  // 6. Hosting explicit mention
  const hostingSpan = matchSpan(text, KNOWN_HOSTING_RE);
  if (hostingSpan) {
    addReq({
      key: 'hosting',
      name: 'Hosting platform',
      value: hostingSpan.quote,
      status: 'confirmed',
      scope: 'included',
      category: 'Responsibilities',
      priority: 'medium',
      explanation: 'Hosting environment named directly by client.',
      evidence: [{ messageId, ...hostingSpan }],
    });
  }

  // 7. Content, Assets & Responsibilities
  const assetsSpan = matchSpan(text, ASSETS_RESPONSIBILITY_RE);
  if (assetsSpan) {
    const coversPhotographyAndCopy = /\b(photos?|images?|photography|copy|descriptions?|catalog\s+data)\b/i.test(assetsSpan.quote);
    addReq({
      key: coversPhotographyAndCopy ? 'responsibilities:client_assets' : 'responsibilities:brand_logo',
      name: coversPhotographyAndCopy ? 'Client-supplied content & photography' : 'Client-supplied brand logo',
      value: assetsSpan.quote,
      status: 'confirmed',
      scope: 'included',
      category: 'Responsibilities',
      priority: 'medium',
      explanation: 'Client stated which brand/content assets they already have or will supply.',
      evidence: [{ messageId, ...assetsSpan }],
    });
  }

  // 8. Budget (numeric with qualifier/flexibility preservation)
  const budgetSpan = matchSpan(text, NUMERIC_BUDGET_RE);
  if (budgetSpan) {
    const bInfo = formatBudgetDetails(text, budgetSpan);
    addReq({
      key: 'budget',
      name: 'Budget constraint',
      value: bInfo.value,
      status: bInfo.status,
      scope: bInfo.scope,
      category: 'Constraints',
      priority: 'high',
      explanation: bInfo.explanation,
      question: bInfo.question,
      evidence: [{ messageId, ...bInfo.span }],
    });
  }

  // 9. Deadline & Milestones (preserve original constraint such as "within 30 days" without inventing dates)
  const deadlineSpan = matchSpan(text, EXPLICIT_DEADLINE_RE);
  if (deadlineSpan) {
    addReq({
      key: 'deadline',
      name: 'Deadline',
      value: deadlineSpan.quote,
      status: 'confirmed',
      scope: 'included',
      category: 'Deadline',
      priority: 'high',
      explanation: 'Explicit target launch date or delivery window stated by the client.',
      evidence: [{ messageId, ...deadlineSpan }],
    });
  }

  const milestoneSpan = matchSpan(text, MILESTONE_RE);
  if (milestoneSpan) {
    addReq({
      key: 'milestones',
      name: 'Delivery milestones',
      value: milestoneSpan.quote,
      status: 'confirmed',
      scope: 'included',
      category: 'Milestones',
      priority: 'medium',
      explanation: 'Release cadence or milestone preference stated.',
      evidence: [{ messageId, ...milestoneSpan }],
    });
  }

  // 10. Vague / Subjective Terms
  for (const rule of VAGUE_RULES) {
    if (rule.key === 'vague:affordable' && budgetSpan) continue;
    if (rule.key === 'vague:fast' && deadlineSpan) continue;
    const span = matchSpan(text, rule.re);
    if (!span) continue;
    addReq({
      key: rule.key,
      name: rule.name,
      value: span.quote,
      status: 'unclear',
      scope: 'pending',
      category: rule.category,
      priority: rule.priority,
      explanation: `"${span.quote}" is subjective wording that leaves key scope details open.`,
      question: rule.question,
      evidence: [{ messageId, ...span }],
    });
  }

  // 11. Gap Audit — Generate clarification questions only for genuinely unresolved decisions
  const isWeb =
    /\b(e-?commerce|online store|web ?site|web app|portal|marketplace|landing page|dashboard)\b/i.test(text);
  const isEcommerce =
    /\b(e-?commerce|online store|marketplace|product\s+(?:catalog|pages?|browsing)|checkout|shopping\s+cart|shipping|wishlist)\b/i.test(text);

  if (!seenKeys.has('budget') && !seenKeys.has('vague:affordable')) {
    addReq({
      key: 'budget',
      name: 'Budget constraint',
      value: '',
      status: 'missing',
      scope: 'pending',
      category: 'Constraints',
      priority: 'high',
      explanation: 'No numeric budget ceiling or billing range was stated in the request.',
      question: 'What is your target budget range or spending ceiling for Phase 1?',
    });
  }

  if (!seenKeys.has('deadline') && !seenKeys.has('vague:fast')) {
    addReq({
      key: 'deadline',
      name: 'Deadline',
      value: '',
      status: 'missing',
      scope: 'pending',
      category: 'Deadline',
      priority: 'high',
      explanation: 'No specific target launch date or delivery timeline was stated.',
      question: 'What is your target launch date or desired delivery timeline?',
    });
  }

  const mentionsPayments = seenKeys.has('feature:Payments') || isEcommerce;
  if (mentionsPayments && !seenKeys.has('feature:Payment gateway') && !KNOWN_PAYMENT_PROCESSORS_RE.test(text)) {
    addReq({
      key: 'payment_gateway',
      name: 'Payment gateway selection',
      value: '',
      status: 'missing',
      scope: 'pending',
      category: 'Features',
      priority: 'high',
      explanation: 'Payments/commerce were requested, but no payment gateway (e.g., Razorpay, Stripe, PayPal) or supported payment methods were specified.',
      question: 'Which payment gateway(s) and payment methods (UPI, cards, net banking, wallets) should we integrate?',
    });
  }

  if ((seenKeys.has('feature:Shipping & fulfillment') || isEcommerce) && !KNOWN_SHIPPING_DETAILS_RE.test(text)) {
    addReq({
      key: 'shipping_rules',
      name: 'Shipping carriers & rates',
      value: '',
      status: 'missing',
      scope: 'pending',
      category: 'Features',
      priority: 'high',
      explanation: 'Shipping carriers, delivery zones, flat-rate vs. weight-based rates, or free-shipping thresholds were not specified.',
      question: 'Which shipping carriers (e.g., Shiprocket, Delhivery) and rate calculation rules should be configured?',
    });
  }

  if (isEcommerce && !seenKeys.has('returns_exchange_policy')) {
    addReq({
      key: 'returns_exchange_policy',
      name: 'Return & exchange policy',
      value: '',
      status: 'missing',
      scope: 'pending',
      category: 'Scope',
      priority: 'high',
      explanation: 'No return, exchange, or refund policy rules were stated.',
      question: 'What is your return and exchange policy (return window, refund vs. exchange workflow, and return shipping cost)?',
    });
  }

  if (isWeb && !seenKeys.has('pages')) {
    addReq({
      key: 'pages',
      name: 'Pages & information architecture',
      value: '',
      status: 'missing',
      scope: 'pending',
      category: 'Pages',
      priority: 'medium',
      explanation: 'Exact page list or site map was not specified.',
      question: 'Which core pages (e.g., Home, Catalog, Product Detail, Cart, Checkout, Account, Orders) should be included?',
    });
  }

  if (isWeb && !seenKeys.has('hosting')) {
    addReq({
      key: 'hosting',
      name: 'Hosting & domain ownership',
      value: '',
      status: 'missing',
      scope: 'pending',
      category: 'Responsibilities',
      priority: 'medium',
      explanation: 'No hosting platform or domain registrar responsibility was stated.',
      question: 'Do you already have a domain and hosting provider, or should we provision hosting under your account?',
    });
  }

  if (isWeb && !seenKeys.has('feature:SEO') && !seenKeys.has('feature:Analytics')) {
    addReq({
      key: 'seo_analytics',
      name: 'SEO & analytics tracking',
      value: '',
      status: 'missing',
      scope: 'pending',
      category: 'Features',
      priority: 'medium',
      explanation: 'No technical SEO or web analytics tracking requirements were mentioned.',
      question: 'Do you require SEO metadata setup and analytics tracking (e.g., GA4) at launch?',
    });
  }

  if (!seenKeys.has('responsibilities:client_assets')) {
    addReq({
      key: 'responsibilities:client_assets',
      name: 'Content & photography responsibility',
      value: '',
      status: 'missing',
      scope: 'pending',
      category: 'Responsibilities',
      priority: 'medium',
      explanation: 'It is not specified who provides product photography, descriptions, and copywriting.',
      question: 'Who will supply the product photography, catalog descriptions, and marketing copy?',
    });
  }

  if ((isWeb || isEcommerce) && !seenKeys.has('milestones')) {
    addReq({
      key: 'milestones',
      name: 'Milestones & review cadence',
      value: '',
      status: 'missing',
      scope: 'pending',
      category: 'Milestones',
      priority: 'low',
      explanation: 'No stage checkpoints or approval milestones were defined.',
      question: 'How would you like delivery milestones structured within the target timeline?',
    });
  }

  if (isWeb || isEcommerce) {
    addReq({
      key: 'acceptance',
      name: 'Acceptance criteria',
      value: '',
      status: 'missing',
      scope: 'pending',
      category: 'Acceptance criteria',
      priority: 'low',
      explanation: 'No definition of done or UAT acceptance criteria was specified.',
      question: 'What acceptance checks must pass before final launch sign-off?',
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

  const deadlineMatch = matchSpan(text, EXPLICIT_DEADLINE_RE);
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
