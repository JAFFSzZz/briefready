import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import argon2 from 'argon2';
import { getConfig } from '../config/env.js';
import { createDb } from './pool.js';
import { evaluateMigrationGuard } from './migrate.js';
import { AppError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';

export const DEMO_OWNER_ID = 'usr_breifley_demo_owner';
export const DEMO_OWNER_EMAIL = 'demo-owner@internal.breifley.local';
export const DEMO_USER_ID = 'usr_breifley_demo';
export const DEMO_USER_EMAIL = 'demo-viewer@internal.breifley.local';
export const DEMO_PROJECT_ID = 'proj_breifley_demo';

const ORIGINAL_REQUEST_TEXT =
  "Hi team, we need an e-commerce web application for UrbanCart to sell apparel and sneakers online. Customers should browse the product catalog, filter items by size and price, register and log in to their accounts, save delivery addresses, manage a wishlist, and track order statuses cleanly on desktop and mobile devices. We want the first release launched within 30 days, and our budget is around INR 80,000, though we can stretch slightly if strongly justified. We already have brand guidelines and product photos ready, and we need automated WhatsApp and email order confirmations. We also want smooth performance, though we have not yet finalized the payment gateway, shipping partner, or return policy details. For now, we don't need a mobile application.";

const FOLLOWUP_REPLY_TEXT =
  'Quick follow-up: we decided to use Razorpay for UPI and card payments in India. For express shipping rates, please check with Shiprocket later. Also we would like to add a dark mode storefront theme if possible.';

function locateEvidence(text, messageId, quote) {
  const start = text.indexOf(quote);
  if (start === -1) {
    throw new Error(`Demo seed quotation mismatch for ${messageId}: "${quote}"`);
  }
  return {
    messageId,
    quote,
    start,
    end: start + quote.length,
  };
}

function buildDemoSeedData() {
  const evOrig = (quote) => locateEvidence(ORIGINAL_REQUEST_TEXT, 'msg_1', quote);
  const evReply = (quote) => locateEvidence(FOLLOWUP_REPLY_TEXT, 'msg_2', quote);

  const razorpayEv = evReply('we decided to use Razorpay for UPI and card payments in India');
  const shiprocketEv = evReply('For express shipping rates, please check with Shiprocket later.');
  const darkModeEv = evReply('add a dark mode storefront theme');
  const missingGatewayEv = evOrig('payment gateway');
  const missingShippingEv = evOrig('shipping partner');
  const missingReturnEv = evOrig('return policy details');
  const excludedMobileEv = evOrig("For now, we don't need a mobile application.");

  const requirements = [
    {
      id: 'R1',
      key: 'deliverable',
      name: 'Online storefront web application',
      value: 'UrbanCart apparel & sneakers e-commerce website',
      status: 'confirmed',
      scope: 'included',
      lifecycleStatus: 'confirmed',
      category: 'Deliverables',
      priority: 'high',
      confidence: 0.98,
      explanation: 'Core client deliverable explicitly stated in the opening request.',
      evidence: [evOrig('e-commerce web application for UrbanCart to sell apparel and sneakers online')],
    },
    {
      id: 'R2',
      key: 'feature:catalog',
      name: 'Product catalog & browsing',
      value: 'Browse apparel and sneakers catalog',
      status: 'confirmed',
      scope: 'included',
      lifecycleStatus: 'confirmed',
      category: 'Core Features',
      priority: 'high',
      confidence: 0.96,
      explanation: 'Catalog browsing requested explicitly for storefront visitors.',
      evidence: [evOrig('browse the product catalog')],
    },
    {
      id: 'R3',
      key: 'feature:filtering',
      name: 'Size and price filtering',
      value: 'Filter products by size and price',
      status: 'confirmed',
      scope: 'included',
      lifecycleStatus: 'confirmed',
      category: 'Core Features',
      priority: 'medium',
      confidence: 0.95,
      explanation: 'Specific filter attributes requested for product discovery.',
      evidence: [evOrig('filter items by size and price')],
    },
    {
      id: 'R4',
      key: 'feature:auth',
      name: 'Customer registration & login',
      value: 'Account signup and sign-in',
      status: 'confirmed',
      scope: 'included',
      lifecycleStatus: 'confirmed',
      category: 'Core Features',
      priority: 'high',
      confidence: 0.97,
      explanation: 'Explicit requirement for customer accounts.',
      evidence: [evOrig('register and log in to their accounts')],
    },
    {
      id: 'R5',
      key: 'feature:addresses',
      name: 'Saved delivery addresses',
      value: 'Customers can store delivery addresses',
      status: 'confirmed',
      scope: 'included',
      lifecycleStatus: 'confirmed',
      category: 'Core Features',
      priority: 'medium',
      confidence: 0.94,
      explanation: 'Requested under customer account capabilities.',
      evidence: [evOrig('save delivery addresses')],
    },
    {
      id: 'R6',
      key: 'feature:wishlist',
      name: 'Customer wishlist',
      value: 'Manage saved wishlist items',
      status: 'confirmed',
      scope: 'included',
      lifecycleStatus: 'confirmed',
      category: 'Core Features',
      priority: 'low',
      confidence: 0.95,
      explanation: 'Explicitly included storefront feature.',
      evidence: [evOrig('manage a wishlist')],
    },
    {
      id: 'R7',
      key: 'feature:tracking',
      name: 'Order status tracking',
      value: 'Customer-facing order status tracking',
      status: 'confirmed',
      scope: 'included',
      lifecycleStatus: 'confirmed',
      category: 'Core Features',
      priority: 'high',
      confidence: 0.95,
      explanation: 'Explicitly requested order tracking capability.',
      evidence: [evOrig('track order statuses')],
    },
    {
      id: 'R8',
      key: 'feature:notifications',
      name: 'WhatsApp & email order confirmations',
      value: 'Automated WhatsApp and email confirmation alerts',
      status: 'confirmed',
      scope: 'included',
      lifecycleStatus: 'confirmed',
      category: 'Integrations',
      priority: 'medium',
      confidence: 0.95,
      explanation: 'Automated post-checkout messaging confirmed in initial brief.',
      evidence: [evOrig('automated WhatsApp and email order confirmations')],
    },
    {
      id: 'R9',
      key: 'responsive',
      name: 'Responsive desktop & mobile web UI',
      value: 'Responsive browser layout across desktop and mobile',
      status: 'confirmed',
      scope: 'included',
      lifecycleStatus: 'confirmed',
      category: 'Technical',
      priority: 'medium',
      confidence: 0.95,
      explanation: 'Web responsiveness requested without native mobile builds.',
      evidence: [evOrig('cleanly on desktop and mobile devices')],
    },
    {
      id: 'R10',
      key: 'deadline',
      name: 'First release deadline',
      value: 'Within 30 days',
      status: 'confirmed',
      scope: 'included',
      lifecycleStatus: 'confirmed',
      category: 'Deadline',
      priority: 'high',
      confidence: 0.97,
      explanation: 'Explicit 30-day delivery target for Release 1.',
      evidence: [evOrig('first release launched within 30 days')],
    },
    {
      id: 'R11',
      key: 'budget',
      name: 'Project budget',
      value: 'INR 80,000 (approximate; flexible if justified)',
      status: 'confirmed',
      scope: 'included',
      lifecycleStatus: 'confirmed',
      category: 'Constraints',
      priority: 'high',
      confidence: 0.93,
      explanation: 'Client stated INR 80,000 baseline with conditional flexibility.',
      evidence: [evOrig('budget is around INR 80,000, though we can stretch slightly if strongly justified')],
    },
    {
      id: 'R12',
      key: 'responsibilities:assets',
      name: 'Brand guidelines & product photography',
      value: 'Supplied by client',
      status: 'confirmed',
      scope: 'included',
      lifecycleStatus: 'confirmed',
      category: 'Responsibilities',
      priority: 'medium',
      confidence: 0.96,
      explanation: 'Client confirmed existing brand kit and product photos are ready.',
      evidence: [evOrig('We already have brand guidelines and product photos ready')],
    },
    {
      id: 'R13',
      key: 'payment_gateway',
      name: 'Payment gateway integration',
      value: 'Razorpay (UPI & card payments in India)',
      status: 'confirmed',
      scope: 'included',
      lifecycleStatus: 'confirmed',
      category: 'Integrations',
      priority: 'high',
      confidence: 0.94,
      explanation: 'Initially unresolved; confirmed via approved client follow-up proposal.',
      evidence: [missingGatewayEv, razorpayEv],
    },
    {
      id: 'R14',
      key: 'performance',
      name: 'Performance benchmark',
      value: 'Smooth performance (unquantified)',
      status: 'unclear',
      scope: 'pending',
      lifecycleStatus: 'unclear',
      category: 'Technical',
      priority: 'medium',
      confidence: 0.72,
      explanation: 'Subjective adjective requires measurable latency or Core Web Vitals targets.',
      question: 'What target page-load time or peak concurrent traffic defines acceptable storefront performance?',
      evidence: [evOrig('smooth performance')],
    },
    {
      id: 'R15',
      key: 'shipping_partner',
      name: 'Shipping partner & rate logic',
      value: 'Shiprocket under evaluation (express rates deferred)',
      status: 'missing',
      scope: 'pending',
      lifecycleStatus: 'missing',
      category: 'Integrations',
      priority: 'high',
      confidence: 0.85,
      explanation: 'Shipping carrier and Phase 1 rate calculation rules remain unconfirmed.',
      question: 'Should Shiprocket be wired for Phase 1 or replaced temporarily with flat-rate shipping tiers?',
      evidence: [missingShippingEv, shiprocketEv],
    },
    {
      id: 'R16',
      key: 'returns_policy',
      name: 'Return & exchange workflow',
      value: 'Not yet finalized',
      status: 'missing',
      scope: 'pending',
      lifecycleStatus: 'missing',
      category: 'Operations',
      priority: 'medium',
      confidence: 0.88,
      explanation: 'Client noted return policy details are still open.',
      question: 'What is the return/exchange window (e.g., 7 or 14 days), and should refunds be automated or manual?',
      evidence: [missingReturnEv],
    },
    {
      id: 'R17',
      key: 'exclusion:mobile_app',
      name: 'Native iOS / Android mobile application',
      value: 'Excluded from current phase',
      status: 'confirmed',
      scope: 'excluded',
      lifecycleStatus: 'rejected',
      category: 'Scope Exclusions',
      priority: 'low',
      confidence: 0.99,
      explanation: 'Explicitly excluded by the client for Release 1.',
      evidence: [excludedMobileEv],
    },
  ];

  const proposals = [
    {
      id: 'P_demo_1',
      messageId: 'msg_2',
      type: 'Resolve',
      reqId: 'R13',
      key: 'payment_gateway',
      reqName: 'Payment gateway integration',
      category: 'Integrations',
      previousValue: 'Unresolved in initial email',
      previousStatus: 'missing',
      previousQuote: missingGatewayEv.quote,
      proposedValue: 'Razorpay (UPI & card payments in India)',
      proposedStatus: 'confirmed',
      proposedScope: 'included',
      quote: razorpayEv.quote,
      start: razorpayEv.start,
      end: razorpayEv.end,
      explanation: 'Client selected Razorpay for UPI and cards in India.',
      action: 'Confirm Razorpay gateway integration and update scope constraints.',
      question: null,
      decision: 'accepted',
    },
    {
      id: 'P_demo_2',
      messageId: 'msg_2',
      type: 'Defer',
      reqId: 'R15',
      key: 'shipping_partner',
      reqName: 'Shipping partner & rate logic',
      category: 'Integrations',
      previousValue: 'Not yet finalized',
      previousStatus: 'missing',
      previousQuote: missingShippingEv.quote,
      proposedValue: 'Evaluate Shiprocket express rates in follow-up',
      proposedStatus: 'deferred',
      proposedScope: 'pending',
      quote: shiprocketEv.quote,
      start: shiprocketEv.start,
      end: shiprocketEv.end,
      explanation: 'Client asked to review Shiprocket express shipping later rather than locking it now.',
      action: 'Mark Shiprocket rate integration deferred pending carrier confirmation.',
      question: 'Should launch use a flat shipping rule if Shiprocket approval takes longer than 1 week?',
      decision: 'pending',
    },
    {
      id: 'P_demo_3',
      messageId: 'msg_2',
      type: 'Add',
      reqId: null,
      key: 'feature:dark_mode',
      reqName: 'Dark mode storefront theme',
      category: 'Core Features',
      previousValue: null,
      previousStatus: null,
      previousQuote: null,
      proposedValue: 'Optional dark mode storefront theme',
      proposedStatus: 'proposed',
      proposedScope: 'pending',
      quote: darkModeEv.quote,
      start: darkModeEv.start,
      end: darkModeEv.end,
      explanation: 'New theme preference raised after initial estimate — confirm timeline impact first.',
      action: 'Review whether dark mode fits inside the 30-day Release 1 budget or shifts to Phase 2.',
      question: 'Should dark mode be included in Release 1 or scheduled for a fast-follow release?',
      decision: 'pending',
    },
  ];

  const briefBase = {
    source: 'ai',
    fields: {
      name: 'UrbanCart Online Storefront (Demo)',
      overview:
        'Evidence-backed scope specification for the UrbanCart e-commerce web application selling apparel and sneakers online, structured for desktop and mobile browsers.',
      deliverables: '- Online storefront web application: UrbanCart apparel & sneakers e-commerce website',
      features: [
        '- Product catalog & browsing: Browse apparel and sneakers catalog',
        '- Size and price filtering: Filter products by size and price',
        '- Customer registration & login: Account signup and sign-in',
        '- Saved delivery addresses: Customers can store delivery addresses',
        '- Customer wishlist: Manage saved wishlist items',
        '- Order status tracking: Customer-facing order status tracking',
        '- WhatsApp & email order confirmations: Automated WhatsApp and email confirmation alerts',
        '- Responsive desktop & mobile web UI: Responsive browser layout across desktop and mobile',
        '- Payment gateway integration: Razorpay (UPI & card payments in India)',
      ].join('\n'),
      constraints: '- Project budget: INR 80,000 (approximate; flexible if justified)',
      deadline: '- First release deadline: Within 30 days',
      responsibilities: '- Brand guidelines & product photography: Supplied by client',
      milestones:
        '- Milestone 1 (Week 1): Architecture, Razorpay sandbox setup, and catalog schema\n- Milestone 2 (Weeks 2–3): Storefront browsing, filters, auth, wishlist, and order tracking\n- Milestone 3 (Week 4): WhatsApp/email alerts, QA, and Release 1 launch within 30 days',
      acceptance: 'To be confirmed — finalize performance benchmarks and return workflow before UAT sign-off.',
      pending: [
        '- Performance benchmark (unclear): Smooth performance (unquantified)',
        '- Shipping partner & rate logic (missing): Shiprocket under evaluation (express rates deferred)',
        '- Return & exchange workflow (missing): Not yet finalized',
      ].join('\n'),
      excluded: '- Native iOS / Android mobile application: Excluded from current phase',
    },
  };

  return {
    requirements,
    proposals,
    briefBase,
    history: [
      {
        id: 'hist_demo_1',
        reqId: 'R1',
        event: 'extracted',
        oldValue: null,
        newValue: 'UrbanCart apparel & sneakers e-commerce website',
        sourceMessageId: 'msg_1',
        quote: requirements[0].evidence[0].quote,
        actor: 'system',
        actorUserId: DEMO_OWNER_ID,
        actorName: 'BREIFLEY Demo Curator',
        actorEmail: DEMO_OWNER_EMAIL,
        statusFrom: null,
        statusTo: 'confirmed',
        offsetMinutes: -90,
      },
      {
        id: 'hist_demo_2',
        reqId: 'R13',
        event: 'extracted',
        oldValue: null,
        newValue: 'Unresolved in initial email',
        sourceMessageId: 'msg_1',
        quote: missingGatewayEv.quote,
        actor: 'system',
        actorUserId: null,
        actorName: null,
        actorEmail: null,
        statusFrom: null,
        statusTo: 'missing',
        offsetMinutes: -89,
      },
      {
        id: 'hist_demo_3',
        reqId: 'R17',
        event: 'excluded',
        oldValue: null,
        newValue: 'Excluded from current phase',
        sourceMessageId: 'msg_1',
        quote: excludedMobileEv.quote,
        actor: 'system',
        actorUserId: null,
        actorName: null,
        actorEmail: null,
        statusFrom: null,
        statusTo: 'confirmed',
        offsetMinutes: -88,
      },
      {
        id: 'hist_demo_4',
        reqId: 'R13',
        event: 'approved_update',
        oldValue: 'Unresolved in initial email',
        newValue: 'Razorpay (UPI & card payments in India)',
        sourceMessageId: 'msg_2',
        quote: razorpayEv.quote,
        actor: 'user',
        actorUserId: DEMO_OWNER_ID,
        actorName: 'BREIFLEY Demo Curator',
        actorEmail: DEMO_OWNER_EMAIL,
        proposedBy: 'P_demo_1',
        statusFrom: 'missing',
        statusTo: 'confirmed',
        offsetMinutes: -35,
      },
    ],
  };
}

async function hashRandomPassword() {
  const randomSecret = crypto.randomBytes(32).toString('hex');
  return argon2.hash(randomSecret, {
    type: argon2.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
}

/**
 * Idempotently seed the isolated demo owner, read-only demo viewer user, and realistic sample project.
 * Safe to call repeatedly across CLI runs and POST /api/auth/demo requests.
 */
export async function seedDemoProject(db) {
  if (!db || !db.isConfigured) {
    throw new AppError(503, 'DATABASE_UNAVAILABLE', 'Database is not configured for demo workspace.');
  }

  // Fast pre-check avoids hashing random Argon2 passwords on every subsequent request
  const existing = await db.query(
    `SELECT u_count, p_count, m_count
     FROM
       (SELECT COUNT(*)::int AS u_count FROM users WHERE id IN ($1, $2)) u,
       (SELECT COUNT(*)::int AS p_count FROM projects WHERE id = $3) p,
       (SELECT COUNT(*)::int AS m_count FROM project_members WHERE project_id = $3 AND user_id = $2 AND role = 'owner') m`,
    [DEMO_OWNER_ID, DEMO_USER_ID, DEMO_PROJECT_ID]
  );

  const row = existing.rows[0] || {};
  if (Number(row.u_count) === 2 && Number(row.p_count) === 1 && Number(row.m_count) === 1) {
    return {
      seeded: false,
      ownerId: DEMO_OWNER_ID,
      demoUserId: DEMO_USER_ID,
      projectId: DEMO_PROJECT_ID,
    };
  }

  const [ownerPasswordHash, viewerPasswordHash] = await Promise.all([
    hashRandomPassword(),
    hashRandomPassword(),
  ]);

  const seedData = buildDemoSeedData();
  const baseTime = Date.now();

  await db.withTransaction(async (tx) => {
    await ensureDemoUsers(tx, { ownerPasswordHash, viewerPasswordHash });

    const projCheck = await tx.query('SELECT id FROM projects WHERE id = $1', [DEMO_PROJECT_ID]);
    if (projCheck.rows.length === 0) {
      await insertCanonicalDemoProject(tx, seedData, baseTime);
      await insertCanonicalDemoChildren(tx, seedData, baseTime);
    }

    await ensureDemoMemberships(tx);
  });

  return {
    seeded: true,
    ownerId: DEMO_OWNER_ID,
    demoUserId: DEMO_USER_ID,
    projectId: DEMO_PROJECT_ID,
  };
}

async function ensureDemoUsers(tx, { ownerPasswordHash, viewerPasswordHash }) {
  await tx.query(
    `INSERT INTO users (id, name, role, email, password_hash)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (id) DO NOTHING`,
    [DEMO_OWNER_ID, 'BREIFLEY Demo Curator', 'System Curator', DEMO_OWNER_EMAIL, ownerPasswordHash]
  );

  await tx.query(
    `INSERT INTO users (id, name, role, email, password_hash)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (id) DO NOTHING`,
    [DEMO_USER_ID, 'Demo Visitor', 'Shared Demo Workspace', DEMO_USER_EMAIL, viewerPasswordHash]
  );
}

async function ensureDemoMemberships(tx) {
  await tx.query(
    `INSERT INTO project_members (project_id, user_id, role, added_by)
     VALUES ($1, $2, 'owner', $2)
     ON CONFLICT (project_id, user_id) DO NOTHING`,
    [DEMO_PROJECT_ID, DEMO_OWNER_ID]
  );

  await tx.query(
    `INSERT INTO project_members (project_id, user_id, role, added_by)
     VALUES ($1, $2, 'owner', $3)
     ON CONFLICT (project_id, user_id) DO NOTHING`,
    [DEMO_PROJECT_ID, DEMO_USER_ID, DEMO_OWNER_ID]
  );

  // Scoped strictly to DEMO_PROJECT_ID + DEMO_USER_ID so demo visitor can test all workflows (including approvals)
  await tx.query(
    `UPDATE project_members SET role = 'owner', updated_at = NOW()
     WHERE project_id = $1 AND user_id = $2 AND role <> 'owner'`,
    [DEMO_PROJECT_ID, DEMO_USER_ID]
  );
}

const CANONICAL_SCOPE_CHECK = {
  ok: true,
  issues: [],
  source: 'ai',
  summary: '1 explicit exclusion verified; 3 pending clarifications tracked.',
};

async function insertCanonicalDemoProject(tx, seedData) {
  await tx.query(
    `INSERT INTO projects (
       id, owner_id, name, category, original_request, source, fallback_reason,
       analysis_duration, generated_brief, brief_overrides, scope_check, status, version
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,2)
     ON CONFLICT (id) DO NOTHING`,
    [
      DEMO_PROJECT_ID,
      DEMO_OWNER_ID,
      'UrbanCart Online Storefront (Demo)',
      'E-commerce',
      ORIGINAL_REQUEST_TEXT,
      'ai',
      null,
      '1.4s',
      JSON.stringify(seedData.briefBase),
      JSON.stringify({}),
      JSON.stringify(CANONICAL_SCOPE_CHECK),
      'Reply review pending',
    ]
  );
}

async function insertCanonicalDemoChildren(tx, seedData, baseTime) {
  await tx.query(
    `INSERT INTO project_messages (project_id, id, message_type, text, unmatched, source, fallback_reason, created_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
     ON CONFLICT (project_id, id) DO NOTHING`,
    [
      DEMO_PROJECT_ID,
      'msg_1',
      'original',
      ORIGINAL_REQUEST_TEXT,
      JSON.stringify([]),
      'ai',
      null,
      new Date(baseTime - 90 * 60 * 1000),
    ]
  );

  await tx.query(
    `INSERT INTO project_messages (project_id, id, message_type, text, unmatched, source, fallback_reason, created_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
     ON CONFLICT (project_id, id) DO NOTHING`,
    [
      DEMO_PROJECT_ID,
      'msg_2',
      'reply',
      FOLLOWUP_REPLY_TEXT,
      JSON.stringify([]),
      'ai',
      null,
      new Date(baseTime - 40 * 60 * 1000),
    ]
  );

  for (let i = 0; i < seedData.requirements.length; i += 1) {
    const r = seedData.requirements[i];
    const first = r.evidence[0];
    await tx.query(
      `INSERT INTO requirements (
         project_id, id, req_key, name, value, status, scope, lifecycle_status,
         category, priority, confidence, notes, explanation, question,
         source_excerpt, source_start, source_end, evidence, sort_order
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
       ON CONFLICT (project_id, id) DO NOTHING`,
      [
        DEMO_PROJECT_ID,
        r.id,
        r.key,
        r.name,
        r.value,
        r.status,
        r.scope,
        r.lifecycleStatus,
        r.category,
        r.priority,
        r.confidence,
        r.explanation,
        r.explanation,
        r.question || null,
        first?.quote || null,
        first?.start ?? null,
        first?.end ?? null,
        JSON.stringify(r.evidence),
        i,
      ]
    );
  }

  await tx.query(
    `INSERT INTO client_replies (id, project_id, message_id, reply_text, analysis_result, source, submitted_by, created_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
     ON CONFLICT (id) DO NOTHING`,
    [
      'rep_demo_1',
      DEMO_PROJECT_ID,
      'msg_2',
      FOLLOWUP_REPLY_TEXT,
      JSON.stringify({ proposalCount: seedData.proposals.length, unmatched: [] }),
      'ai',
      DEMO_OWNER_ID,
      new Date(baseTime - 40 * 60 * 1000),
    ]
  );

  for (const p of seedData.proposals) {
    await tx.query(
      `INSERT INTO proposed_updates (
         project_id, id, reply_id, message_id, req_id, proposal_type, req_key, req_name,
         category, previous_value, previous_status, previous_quote,
         proposed_value, proposed_status, proposed_scope, quote, source_start, source_end,
         explanation, action, question, decision, reviewed_by, source, created_at, reviewed_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26)
       ON CONFLICT (project_id, id) DO NOTHING`,
      [
        DEMO_PROJECT_ID,
        p.id,
        'rep_demo_1',
        p.messageId,
        p.reqId,
        p.type,
        p.key,
        p.reqName,
        p.category,
        p.previousValue,
        p.previousStatus,
        p.previousQuote,
        p.proposedValue,
        p.proposedStatus,
        p.proposedScope,
        p.quote,
        p.start,
        p.end,
        p.explanation,
        p.action,
        p.question,
        p.decision,
        p.decision === 'accepted' ? DEMO_OWNER_ID : null,
        'ai',
        new Date(baseTime - 40 * 60 * 1000),
        p.decision === 'accepted' ? new Date(baseTime - 35 * 60 * 1000) : null,
      ]
    );
  }

  for (const h of seedData.history) {
    await tx.query(
      `INSERT INTO change_history (
         id, project_id, req_id, event, old_value, new_value, source_message_id,
         quote, actor, actor_user_id, actor_name, actor_email, proposed_by,
         superseded, status_from, status_to, created_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
       ON CONFLICT (id) DO NOTHING`,
      [
        h.id,
        DEMO_PROJECT_ID,
        h.reqId,
        h.event,
        h.oldValue,
        h.newValue,
        h.sourceMessageId,
        h.quote,
        h.actor,
        h.actorUserId,
        h.actorName,
        h.actorEmail,
        h.proposedBy || null,
        false,
        h.statusFrom,
        h.statusTo,
        new Date(baseTime + h.offsetMinutes * 60 * 1000),
      ]
    );
  }
}

/**
 * Safely restore ONLY the dedicated demo project (`proj_breifley_demo`) and its child rows
 * back to the canonical pristine UrbanCart state inside a transaction, bumping `projects.version`
 * so any stale client autosave receives 409 VERSION_CONFLICT instead of overwriting reset state.
 */
export async function resetDemoProject(db) {
  if (!db || !db.isConfigured) {
    throw new AppError(503, 'DATABASE_UNAVAILABLE', 'Database is not configured for demo workspace.');
  }

  const existingUsers = await db.query('SELECT COUNT(*)::int AS u_count FROM users WHERE id IN ($1, $2)', [
    DEMO_OWNER_ID,
    DEMO_USER_ID,
  ]);
  let ownerPasswordHash = '';
  let viewerPasswordHash = '';
  if (Number(existingUsers.rows[0]?.u_count || 0) < 2) {
    [ownerPasswordHash, viewerPasswordHash] = await Promise.all([
      hashRandomPassword(),
      hashRandomPassword(),
    ]);
  }

  const seedData = buildDemoSeedData();
  const baseTime = Date.now();

  const nextVersion = await db.withTransaction(async (tx) => {
    if (ownerPasswordHash && viewerPasswordHash) {
      await ensureDemoUsers(tx, { ownerPasswordHash, viewerPasswordHash });
    }

    const locked = await tx.query('SELECT id, version FROM projects WHERE id = $1 FOR UPDATE', [DEMO_PROJECT_ID]);
    let versionAfterReset = 2;

    if (locked.rows.length === 0) {
      await insertCanonicalDemoProject(tx, seedData);
    } else {
      // Strictly scope all deletes and updates to DEMO_PROJECT_ID only
      await tx.query('DELETE FROM proposed_updates WHERE project_id = $1', [DEMO_PROJECT_ID]);
      await tx.query('DELETE FROM client_replies WHERE project_id = $1', [DEMO_PROJECT_ID]);
      await tx.query('DELETE FROM change_history WHERE project_id = $1', [DEMO_PROJECT_ID]);
      await tx.query('DELETE FROM requirements WHERE project_id = $1', [DEMO_PROJECT_ID]);
      await tx.query('DELETE FROM project_messages WHERE project_id = $1', [DEMO_PROJECT_ID]);

      const updated = await tx.query(
        `UPDATE projects
         SET name = $2,
             category = $3,
             original_request = $4,
             source = 'ai',
             fallback_reason = NULL,
             analysis_duration = '1.4s',
             generated_brief = $5,
             brief_overrides = $6,
             scope_check = $7,
             status = 'Reply review pending',
             version = version + 1,
             updated_at = NOW()
         WHERE id = $1
         RETURNING version`,
        [
          DEMO_PROJECT_ID,
          'UrbanCart Online Storefront (Demo)',
          'E-commerce',
          ORIGINAL_REQUEST_TEXT,
          JSON.stringify(seedData.briefBase),
          JSON.stringify({}),
          JSON.stringify(CANONICAL_SCOPE_CHECK),
        ]
      );
      versionAfterReset = Number(updated.rows[0]?.version || 2);
    }

    await insertCanonicalDemoChildren(tx, seedData, baseTime);
    await ensureDemoMemberships(tx);
    return versionAfterReset;
  });

  return {
    reset: true,
    projectId: DEMO_PROJECT_ID,
    version: nextVersion,
  };
}

export function evaluateDemoSeedGuard({ config, confirmProd = false }) {
  const guard = evaluateMigrationGuard({ config, dryRun: false, confirmProd });
  if (!guard.allowed) {
    const reason = config?.hasDatabase
      ? `Safety block: refusing to seed remote/production target host "${guard.target?.host}" (${config.nodeEnv}) without --confirm-production.`
      : 'Error: DATABASE_URL is not configured. Aborting demo seed.';
    return { allowed: false, target: guard.target, reason };
  }
  return guard;
}

// CLI execution: `node src/db/seedDemo.js [--confirm-production]`
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = new Set(process.argv.slice(2));
  const confirmProd = args.has('--confirm-production');
  const config = getConfig();
  const guard = evaluateDemoSeedGuard({ config, confirmProd });
  if (!guard.allowed) {
    console.error(guard.reason);
    process.exit(1);
  }

  logger.info('demo_seed_target', { host: guard.target.host, database: guard.target.database });
  const db = createDb(config);
  try {
    const result = await seedDemoProject(db);
    logger.info('demo_seed_complete', result);
  } catch (err) {
    logger.error('demo_seed_failed', { code: err.code || 'DEMO_SEED_ERROR', message: err.message });
    process.exitCode = 1;
  } finally {
    await db.close();
  }
}
