import test from 'node:test';
import assert from 'node:assert/strict';
import { BRIEF_FIELDS, TBC, buildBrief, buildChecklist, effectiveBrief } from '../src/utils/brief.js';
import { computeReadiness } from '../src/utils/project.js';
import { buildEvidenceAppendixEntries, buildProjectPdf, sanitizePdfText } from '../src/utils/pdfExport.js';

test('buildBrief and buildChecklist include confirmed requirements with custom keys and preserve values', () => {
  const project = {
    id: 'proj_custom',
    name: 'UrbanCart Custom Keys',
    requirements: [
      { id: 'R1', key: 'custom_storefront', name: 'Storefront', value: 'B2B Commerce Web Portal', status: 'confirmed', scope: 'included', category: 'Deliverables' },
      { id: 'R2', key: 'nav_architecture', name: 'Core Pages', value: 'Home, Catalog, Cart, Checkout', status: 'confirmed', scope: 'included', category: 'Pages' },
      { id: 'R3', key: 'payment_stripe', name: 'Payment Gateway', value: 'Stripe (Cards & Apple Pay)', status: 'confirmed', scope: 'included', category: 'Features' },
      { id: 'R4', key: 'cap_ceiling', name: 'Max Budget', value: '$18,000 USD', status: 'confirmed', scope: 'included', category: 'Constraints' },
      { id: 'R5', key: 'target_q4', name: 'Go-live Window', value: 'Nov 15, 2026', status: 'confirmed', scope: 'included', category: 'Deadline' },
      { id: 'R6', key: 'brand_kit', name: 'Brand Assets', value: 'Client supplies SVG logo & copy', status: 'confirmed', scope: 'included', category: 'Assets' },
      { id: 'R7', key: 'beta_checkpoint', name: 'Staging Demo', value: 'Week 4 client walkthrough', status: 'confirmed', scope: 'included', category: 'Milestones' },
      { id: 'R8', key: 'lighthouse_target', name: 'QA Gate', value: '95+ Lighthouse performance score', status: 'confirmed', scope: 'included', category: 'Acceptance criteria' },
      { id: 'R9', key: 'sso_custom', name: 'Enterprise SSO', value: 'Okta SAML 2.0', status: 'confirmed', scope: 'included', category: 'Security Integrations' },
      { id: 'R10', key: 'loyalty_tentative', name: 'Loyalty Points', value: 'Maybe later', status: 'proposed', scope: 'pending', category: 'Features' },
      { id: 'R11', key: 'no_mobile_app', name: 'Mobile Application', value: 'No native iOS/Android app', status: 'confirmed', scope: 'excluded', category: 'Scope Exclusions' },
    ],
    proposals: [
      { id: 'P1', reqName: 'ERP Webhook', decision: 'pending', type: 'Add' },
    ],
  };

  const brief = buildBrief(project);
  assert.match(brief.overview, /B2B Commerce Web Portal/i);
  assert.match(brief.deliverables, /B2B Commerce Web Portal/);
  assert.match(brief.deliverables, /Home, Catalog, Cart, Checkout/);
  assert.match(brief.features, /Payment Gateway: Stripe \(Cards & Apple Pay\)/);
  assert.match(brief.features, /Enterprise SSO: Okta SAML 2\.0/);
  assert.match(brief.constraints, /Max Budget: \$18,000 USD/);
  assert.equal(brief.deadline, 'Nov 15, 2026');
  assert.match(brief.responsibilities, /Brand Assets: Client supplies SVG logo & copy/);
  assert.match(brief.milestones, /Staging Demo: Week 4 client walkthrough/);
  assert.match(brief.acceptance, /QA Gate: 95\+ Lighthouse performance score/);

  // Pending & excluded stay strictly isolated from confirmed build sections
  assert.match(brief.pending, /Loyalty Points/);
  assert.match(brief.pending, /ERP Webhook/);
  assert.doesNotMatch(brief.features, /Loyalty Points|Mobile Application/);
  assert.match(brief.excluded, /Mobile Application: No native iOS\/Android app/);

  // effectiveBrief returns all BRIEF_FIELDS cleanly
  const eff = effectiveBrief(project);
  for (const [k] of BRIEF_FIELDS) {
    assert.ok(typeof eff[k] === 'string' && eff[k].length > 0);
  }

  const checklist = buildChecklist(project);
  assert.match(checklist, /\[ \] Deliver: B2B Commerce Web Portal/);
  assert.match(checklist, /\[ \] Build feature: Payment Gateway: Stripe/);
  assert.match(checklist, /\[ \] Build feature: Enterprise SSO: Okta SAML 2\.0/);
  assert.match(checklist, /\[ \] Complete milestone: Week 4 client walkthrough/);
  assert.match(checklist, /\[ \] Verify acceptance: 95\+ Lighthouse performance score/);
  assert.match(checklist, /\[ \] Confirm with client: Loyalty Points/);
  assert.doesNotMatch(checklist, /Mobile Application/);
});

test('buildBrief returns "To be confirmed" when no confirmed deliverables exist', () => {
  const emptyBrief = buildBrief({ name: 'Draft', requirements: [], proposals: [] });
  assert.equal(emptyBrief.overview, TBC);
  assert.equal(emptyBrief.deliverables, TBC);
  assert.equal(emptyBrief.deadline, TBC);
});

test('computeReadiness penalizes unresolved critical decisions, deferred items, pending proposals, and conflicts', () => {
  // 1. Incomplete e-commerce project (6 confirmed features, but missing budget, deadline, payment gateway, shipping)
  const incompleteUrbanCart = {
    requirements: [
      { id: 'R1', key: 'deliverable', status: 'confirmed', scope: 'included', category: 'Deliverables', priority: 'high' },
      { id: 'R2', key: 'feature:Catalog', status: 'confirmed', scope: 'included', category: 'Features', priority: 'high' },
      { id: 'R3', key: 'feature:Accounts', status: 'confirmed', scope: 'included', category: 'Features', priority: 'high' },
      { id: 'R4', key: 'feature:Cart', status: 'confirmed', scope: 'included', category: 'Features', priority: 'high' },
      { id: 'R5', key: 'feature:Admin', status: 'confirmed', scope: 'included', category: 'Features', priority: 'high' },
      { id: 'R6', key: 'feature:Inventory', status: 'confirmed', scope: 'included', category: 'Features', priority: 'high' },
      { id: 'R7', key: 'budget', name: 'Budget', status: 'missing', scope: 'pending', category: 'Constraints', priority: 'high' },
      { id: 'R8', key: 'deadline', name: 'Deadline', status: 'missing', scope: 'pending', category: 'Deadline', priority: 'high' },
      { id: 'R9', key: 'payment_gateway', name: 'Payment gateway', status: 'missing', scope: 'pending', category: 'Features', priority: 'high' },
      { id: 'R10', key: 'shipping_rules', name: 'Shipping rules', status: 'missing', scope: 'pending', category: 'Features', priority: 'high' },
    ],
    proposals: [],
  };

  const incompleteScore = computeReadiness(incompleteUrbanCart);
  assert.ok(incompleteScore.score < 50, `Expected < 50 for incomplete project, got ${incompleteScore.score}`);
  assert.equal(incompleteScore.riskLabel, 'High Risk');

  // 2. Fully resolved scope yields Low Risk
  const completeProject = {
    requirements: [
      { id: 'R1', key: 'deliverable', status: 'confirmed', scope: 'included', category: 'Deliverables', priority: 'high' },
      { id: 'R2', key: 'feature:Catalog', status: 'confirmed', scope: 'included', category: 'Features', priority: 'high' },
      { id: 'R3', key: 'budget', status: 'confirmed', scope: 'included', category: 'Constraints', priority: 'high' },
      { id: 'R4', key: 'deadline', status: 'confirmed', scope: 'included', category: 'Deadline', priority: 'high' },
      { id: 'R5', key: 'payment_gateway', status: 'confirmed', scope: 'included', category: 'Features', priority: 'high' },
    ],
    proposals: [],
  };
  const completeScore = computeReadiness(completeProject);
  assert.ok(completeScore.score >= 85);
  assert.equal(completeScore.riskLabel, 'Low Risk');

  // 3. Pending reply proposals & deferred items prevent Low Risk
  const pendingProposalsScore = computeReadiness({
    ...completeProject,
    proposals: [
      { id: 'P1', decision: 'pending', type: 'Add' },
      { id: 'P2', decision: 'pending', type: 'Modify' },
    ],
  });
  assert.ok(pendingProposalsScore.score <= 65);
  assert.notEqual(pendingProposalsScore.riskLabel, 'Low Risk');

  // 4. Conflicting requirement forces High Risk <= 47
  const conflictScore = computeReadiness({
    requirements: [
      ...completeProject.requirements,
      { id: 'R6', key: 'deadline_conflict', status: 'conflict', scope: 'pending', category: 'Deadline', priority: 'high' },
    ],
    proposals: [],
  });
  assert.ok(conflictScore.score <= 47);
  assert.equal(conflictScore.riskLabel, 'High Risk');
});

test('Phase 2.4 brief & PDF export keep stated provisional budget visible and deduplicate/classify Evidence Appendix entries', () => {
  const urbanCartProject = {
    id: 'proj_urbancart_24',
    name: 'UrbanCart',
    category: 'E-commerce',
    messages: [{ id: 'msg_1', type: 'original', text: 'UrbanCart request' }],
    proposals: [],
    requirements: [
      {
        id: 'R1',
        key: 'deliverable',
        name: 'Deliverable type',
        value: 'e-commerce website',
        status: 'confirmed',
        scope: 'included',
        category: 'Deliverables',
        evidence: [{ messageId: 'msg_1', quote: 'e-commerce website', start: 21, end: 39 }],
      },
      {
        id: 'R2',
        key: 'exclusion:mobile_app',
        name: 'Mobile application',
        value: 'Explicitly excluded by client',
        status: 'confirmed',
        scope: 'excluded',
        category: 'Scope Exclusions',
        evidence: [{ messageId: 'msg_1', quote: "For now, we don't need a mobile application", start: 400, end: 444 }],
      },
      {
        id: 'R3',
        key: 'feature:Customer registration',
        name: 'Customer registration',
        value: 'customer registration',
        status: 'confirmed',
        scope: 'included',
        category: 'Features',
        evidence: [{ messageId: 'msg_1', quote: 'customer registration', start: 185, end: 206 }],
      },
      {
        id: 'R4',
        key: 'feature:Customer login',
        name: 'Customer login',
        value: 'login',
        status: 'confirmed',
        scope: 'included',
        category: 'Features',
        evidence: [{ messageId: 'msg_1', quote: 'login', start: 211, end: 216 }],
      },
      {
        id: 'R5',
        key: 'budget',
        name: 'Budget constraint',
        value: 'INR 80,000 (approximate / initially proposed; potentially negotiable)',
        status: 'unclear',
        scope: 'pending',
        category: 'Constraints',
        question: 'Is INR 80,000 the firm Phase 1 budget cap?',
        evidence: [
          {
            messageId: 'msg_1',
            quote: 'Our budget is around ₹80,000, but I can consider increasing it if there is a strong reason',
            start: 490,
            end: 580,
          },
          {
            messageId: 'msg_1',
            quote: 'Our budget is around ₹80,000, but I can consider increasing it if there is a strong reason',
            start: 490,
            end: 580,
          },
        ],
      },
      {
        id: 'R6',
        key: 'returns_exchange_policy',
        name: 'Return & exchange policy',
        value: 'returns and exchanges',
        status: 'unclear',
        scope: 'pending',
        category: 'Scope',
        question: 'What is the return and exchange workflow?',
        evidence: [{ messageId: 'msg_1', quote: 'returns and exchanges', start: 465, end: 486 }],
      },
    ],
  };

  // 1. Provisional INR budget stays visible in Project constraints (not reported as absent "To be confirmed")
  const brief = buildBrief(urbanCartProject);
  assert.doesNotMatch(brief.constraints, /^To be confirmed$/);
  assert.match(
    brief.constraints,
    /Budget constraint: INR 80,000 \(approximate \/ initially proposed; potentially negotiable\) \(pending confirmation\)/
  );
  assert.match(brief.features, /Customer registration/);
  assert.match(brief.features, /Customer login/);

  // Truly absent budget with no value still produces TBC
  const emptyConstraintBrief = buildBrief({
    name: 'NoBudget',
    requirements: [
      { id: 'R1', key: 'budget', name: 'Budget constraint', value: '', status: 'missing', scope: 'pending', category: 'Constraints' },
    ],
    proposals: [],
  });
  assert.equal(emptyConstraintBrief.constraints, TBC);

  // 2. Evidence Appendix covers every requirement with evidence, retains classification, and avoids duplicate quotes
  assert.equal(sanitizePdfText('around ₹80,000,'), 'around INR 80,000,');
  const evidenceEntries = buildEvidenceAppendixEntries(urbanCartProject.requirements, urbanCartProject.messages);
  assert.equal(evidenceEntries.length, 6, 'Duplicate identical budget quotation must collapse cleanly');

  const representedIds = new Set(evidenceEntries.flatMap((e) => e.reqRefs.map((ref) => ref.id)));
  for (const id of ['R1', 'R2', 'R3', 'R4', 'R5', 'R6']) {
    assert.ok(representedIds.has(id), `Requirement ${id} must be represented in Evidence Appendix`);
  }

  const exclEntry = evidenceEntries.find((e) => e.reqRefs.some((r) => r.id === 'R2'));
  assert.equal(exclEntry.badge.label, 'Excluded');
  assert.equal(exclEntry.classificationSummary, 'Excluded');

  const budgetEntry = evidenceEntries.find((e) => e.reqRefs.some((r) => r.id === 'R5'));
  assert.equal(budgetEntry.badge.label, 'Unclear (Pending)');
  assert.match(budgetEntry.quote, /around INR 80,000/);

  // 3. Full PDF generation succeeds cleanly with multi-page output
  const { doc, filename, pageCount } = buildProjectPdf(urbanCartProject, { exportDate: '2026-12-13' });
  assert.ok(doc);
  assert.equal(filename, 'urbancart-brief.pdf');
  assert.ok(pageCount >= 3);
});
