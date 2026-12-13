import test from 'node:test';
import assert from 'node:assert/strict';
import { runMockAnalyze } from '../src/services/mockService.js';
import { buildDeterministicBrief } from '../src/services/scopeEngine.js';
import { createClient, createTestHarness } from './testHelper.js';

const URBANCART_REQUEST =
  'Build UrbanCart, a modern e-commerce website quickly. We need product pages, search and filtering, ' +
  'customer accounts, shopping cart and checkout, secure payments, shipping options, inventory management, ' +
  'and an admin dashboard. Keep it mobile-friendly. No mobile app needed right now — do not build a mobile app. ' +
  'Keep the budget reasonable. We already have a brand logo and product photos.';

test('UrbanCart mock analysis extracts multi-domain features, explicit exclusion, vague items, and missing critical decisions with exact evidence', async () => {
  const result = runMockAnalyze({ text: URBANCART_REQUEST, messageId: 'msg_1' });
  const reqs = result.requirements;

  assert.equal(result.source, 'mock');

  // 1. No duplicate requirement keys
  const keys = reqs.map((r) => r.key);
  assert.equal(new Set(keys).size, keys.length, 'Requirement keys must be unique');

  // 2. Every evidence item matches exact slice in original request
  for (const r of reqs) {
    for (const ev of r.evidence) {
      assert.equal(ev.messageId, 'msg_1');
      assert.equal(
        URBANCART_REQUEST.slice(ev.start, ev.end),
        ev.quote,
        `Exact quote slice mismatch for ${r.key}: "${ev.quote}"`
      );
    }
  }

  // 3. Confirmed deliverables & multiple features extracted cleanly
  const confirmedIncluded = reqs.filter((r) => r.status === 'confirmed' && r.scope === 'included');
  const confirmedKeys = new Set(confirmedIncluded.map((r) => r.key));
  for (const expectedKey of [
    'deliverable',
    'feature:Product catalog',
    'feature:Search',
    'feature:Product filtering',
    'feature:Customer accounts',
    'feature:Cart & checkout',
    'feature:Payments',
    'feature:Shipping & fulfillment',
    'feature:Inventory management',
    'feature:Admin dashboard',
    'feature:Mobile responsiveness',
    'responsibilities:client_assets',
  ]) {
    assert.ok(confirmedKeys.has(expectedKey), `Expected confirmed requirement "${expectedKey}"`);
  }

  // 4. Explicit no-mobile-app exclusion preserved in Scope Exclusions with verbatim evidence
  const mobileExcl = reqs.find((r) => r.scope === 'excluded' && r.category === 'Scope Exclusions');
  assert.ok(mobileExcl, 'Expected explicit mobile app exclusion');
  assert.equal(mobileExcl.status, 'confirmed');
  assert.ok(mobileExcl.evidence.length > 0, 'Exclusion must keep verbatim quote');
  assert.match(mobileExcl.evidence[0].quote, /mobile app/i);

  // 5. Critical business decisions & vague items surfaced as unresolved with questions
  const paymentGap = reqs.find((r) => r.key === 'payment_gateway');
  assert.equal(paymentGap?.status, 'missing');
  assert.equal(paymentGap?.priority, 'high');
  assert.ok(paymentGap?.question);

  const shippingGap = reqs.find((r) => r.key === 'shipping_rules');
  assert.equal(shippingGap?.status, 'missing');
  assert.equal(shippingGap?.priority, 'high');
  assert.ok(shippingGap?.question);

  assert.equal(reqs.find((r) => r.key === 'vague:affordable')?.status, 'unclear');
  assert.equal(reqs.find((r) => r.key === 'vague:fast')?.status, 'unclear');
  assert.equal(reqs.find((r) => r.key === 'vague:modern')?.status, 'unclear');

  // 6. Full end-to-end HTTP persistence + rehydration preserves all extracted items
  const srv = await createTestHarness({
    configOverrides: { MOCK_MODE: 'true', GROQ_API_KEY: '' },
  });
  try {
    const client = createClient(srv.baseUrl);
    await client.post('/api/auth/register', {
      name: 'UrbanCart Tester',
      email: 'urbancart@example.com',
      password: 'Password123!',
    });

    const created = await client.post('/api/analyze', {
      text: URBANCART_REQUEST,
      name: 'UrbanCart',
      category: 'E-commerce',
      persist: true,
    });
    assert.equal(created.status, 201);
    assert.equal(created.data.project.requirements.length, reqs.length);

    const fetched = await client.get(`/api/projects/${created.data.project.id}`);
    assert.equal(fetched.status, 200);
    assert.equal(fetched.data.project.requirements.length, reqs.length);
  } finally {
    await srv.close();
  }
});

test('Mock analysis extracts explicit budget, deadline, named payment gateway, hosting, SEO, and ignores false "by" triggers', () => {
  const text =
    'Build an online store on Vercel with 5 pages (Home, Shop, Cart, Checkout, Contact) built by our internal team. ' +
    'Budget is $12,000 and launch by October 15, 2026. Integrate Stripe payments, flat-rate shipping, SEO, and Google Analytics.';

  const { requirements } = runMockAnalyze({ text, messageId: 'msg_1' });

  const budget = requirements.find((r) => r.key === 'budget');
  assert.equal(budget?.status, 'confirmed');
  assert.equal(budget?.scope, 'included');
  assert.equal(budget?.value, '$12,000');
  assert.equal(text.slice(budget.evidence[0].start, budget.evidence[0].end), '$12,000');

  const deadline = requirements.find((r) => r.key === 'deadline');
  assert.equal(deadline?.status, 'confirmed');
  assert.equal(deadline?.scope, 'included');
  assert.match(deadline?.value || '', /October 15, 2026/);

  const gateway = requirements.find((r) => r.key === 'feature:Payment gateway');
  assert.equal(gateway?.status, 'confirmed');
  assert.equal(gateway?.value, 'Stripe');
  assert.equal(requirements.some((r) => r.key === 'payment_gateway'), false);

  assert.equal(requirements.find((r) => r.key === 'hosting')?.status, 'confirmed');
  assert.equal(requirements.find((r) => r.key === 'pages')?.status, 'confirmed');
  assert.equal(requirements.find((r) => r.key === 'feature:SEO')?.status, 'confirmed');
  assert.equal(requirements.find((r) => r.key === 'feature:Analytics')?.status, 'confirmed');
  assert.equal(requirements.some((r) => r.key === 'shipping_rules'), false);

  // Non-deadline "by" without an explicit date must still surface deadline as missing
  const noDateReq = runMockAnalyze({
    text: 'Build a website managed by our studio team with a contact form and $5,000 budget.',
    messageId: 'msg_1',
  });
  const missingDeadline = noDateReq.requirements.find((r) => r.key === 'deadline');
  assert.equal(missingDeadline?.status, 'missing');
});

test('Mock analysis separates tentative and deferred features from confirmed scope', () => {
  const text =
    'Create a web app with user login. Maybe add live chat if possible, and blog can wait until Phase 2.';
  const { requirements } = runMockAnalyze({ text, messageId: 'msg_1' });

  const login = requirements.find((r) => r.key === 'feature:Customer login');
  assert.equal(login?.status, 'confirmed');
  assert.equal(login?.scope, 'included');

  const chat = requirements.find((r) => r.key === 'feature:Live chat');
  assert.equal(chat?.status, 'proposed');
  assert.equal(chat?.scope, 'pending');

  const blog = requirements.find((r) => r.key === 'feature:Blog');
  assert.equal(blog?.status, 'deferred');
  assert.equal(blog?.scope, 'pending');
});

const FULL_URBANCART_REQUEST =
  'We want to launch an e-commerce website called UrbanCart for our clothing store. ' +
  'Customers should be able to browse the product catalog, filter items by size and price, and search products. ' +
  'They need customer registration and login, saved delivery addresses, a wishlist, and shopping cart with checkout. ' +
  'We want online payments, shipping support, order tracking, email confirmations, and WhatsApp notifications. ' +
  'We also need an admin dashboard with inventory management. ' +
  'For now, we don\'t need a mobile application. ' +
  'We need to discuss returns and exchanges later. ' +
  'Our budget is around ₹80,000, but I can consider increasing it if there is a strong reason. ' +
  'We want to launch within 30 days. ' +
  'We already have our brand logo ready.';

test('Phase 2.3 full UrbanCart request preserves exclusions, granular features, budget flexibility, deadline, and unresolved decisions', () => {
  const result = runMockAnalyze({ text: FULL_URBANCART_REQUEST, messageId: 'msg_1' });
  const reqs = result.requirements;

  // No duplicate keys and no duplicate contradicting entries for the same concept
  const keys = reqs.map((r) => r.key);
  assert.equal(new Set(keys).size, keys.length, 'Requirement keys must be unique');

  // Every evidence item matches exact slice in original request
  for (const r of reqs) {
    for (const ev of r.evidence) {
      assert.equal(ev.messageId, 'msg_1');
      assert.equal(
        FULL_URBANCART_REQUEST.slice(ev.start, ev.end),
        ev.quote,
        `Exact quote slice mismatch for ${r.key}: "${ev.quote}"`
      );
    }
  }

  // 1. Mobile application is explicitly excluded with exact evidence
  const mobileExcl = reqs.find((r) => r.key === 'exclusion:mobile_app');
  assert.ok(mobileExcl, 'Expected mobile application exclusion');
  assert.equal(mobileExcl.name, 'Mobile application');
  assert.equal(mobileExcl.status, 'confirmed');
  assert.equal(mobileExcl.scope, 'excluded');
  assert.equal(mobileExcl.category, 'Scope Exclusions');
  assert.match(mobileExcl.evidence[0]?.quote || '', /don't need a mobile application/i);
  assert.equal(reqs.some((r) => r.key === 'deliverable:mobile_app'), false);

  // 2. Granular feature extraction (not collapsed)
  for (const expectedKey of [
    'feature:Product catalog',
    'feature:Product browsing',
    'feature:Product filtering',
    'feature:Search',
    'feature:Customer registration',
    'feature:Customer login',
    'feature:Saved addresses',
    'feature:Wishlist',
    'feature:Cart & checkout',
    'feature:Payments',
    'feature:Shipping & fulfillment',
    'feature:Order tracking',
    'feature:WhatsApp notifications',
    'feature:Email confirmations',
    'feature:Inventory management',
    'feature:Admin dashboard',
  ]) {
    const found = reqs.find((r) => r.key === expectedKey);
    assert.ok(found, `Expected extracted feature "${expectedKey}"`);
    assert.equal(found.status, 'confirmed', `${expectedKey} should be confirmed`);
    assert.equal(found.scope, 'included', `${expectedKey} should be included`);
    assert.ok(found.evidence.length > 0, `${expectedKey} must have verbatim evidence`);
  }

  // Customer registration and login must remain separate when both are specified
  assert.equal(reqs.some((r) => r.key === 'feature:Customer accounts'), false);
  const custReg = reqs.find((r) => r.key === 'feature:Customer registration');
  const custLogin = reqs.find((r) => r.key === 'feature:Customer login');
  assert.equal(custReg.name, 'Customer registration');
  assert.match(custReg.evidence[0].quote, /registration/i);
  assert.equal(custLogin.name, 'Customer login');
  assert.match(custLogin.evidence[0].quote, /login/i);

  // Product catalog must stay distinct from Product browsing and Product search
  const catalog = reqs.find((r) => r.key === 'feature:Product catalog');
  const browsing = reqs.find((r) => r.key === 'feature:Product browsing');
  const search = reqs.find((r) => r.key === 'feature:Search');
  assert.notEqual(catalog.name, browsing.name);
  assert.notEqual(catalog.name, search.name);

  const filtering = reqs.find((r) => r.key === 'feature:Product filtering');
  assert.match(filtering.value, /size/i);
  assert.match(filtering.value, /price/i);

  // 3. Budget preserves INR 80,000 cleanly (no trailing comma), approximate, and negotiable
  const budget = reqs.find((r) => r.key === 'budget');
  assert.ok(budget, 'Expected budget item');
  assert.equal(budget.value, 'INR 80,000 (approximate / initially proposed; potentially negotiable)');
  assert.equal(/80,000,/.test(budget.value), false, 'Budget must not carry trailing comma');
  assert.equal(reqs.filter((r) => r.key === 'budget').length, 1);

  // Deterministic brief must keep stated provisional budget visible under constraints
  const deterministicBrief = buildDeterministicBrief({ name: 'UrbanCart', requirements: reqs, proposals: [] });
  assert.match(deterministicBrief.constraints, /INR 80,000 \(approximate \/ initially proposed; potentially negotiable\) \(pending confirmation\)/);

  // 4. Deadline preserves "within 30 days" without inventing calendar date or adding missing deadline question
  const deadline = reqs.find((r) => r.key === 'deadline');
  assert.equal(deadline?.status, 'confirmed');
  assert.equal(deadline?.scope, 'included');
  assert.match(deadline?.value || '', /within 30 days/i);
  assert.equal(/\b20\d{2}\b/.test(deadline?.value || ''), false, 'Must not invent a calendar year');

  // 5. Unresolved returns/exchanges and clarification items present
  const returnsReq = reqs.find((r) => r.key === 'returns_exchange_policy');
  assert.ok(returnsReq, 'Expected returns and exchange policy item');
  assert.notEqual(returnsReq.status, 'confirmed');
  assert.equal(returnsReq.scope, 'pending');
  assert.ok(returnsReq.question);

  for (const unresolvedKey of [
    'payment_gateway',
    'shipping_rules',
    'returns_exchange_policy',
    'clarification:filtering',
    'responsibilities:client_assets',
    'acceptance',
  ]) {
    const gap = reqs.find((r) => r.key === unresolvedKey);
    assert.ok(gap, `Expected unresolved clarification item "${unresolvedKey}"`);
    assert.equal(gap.scope, 'pending', `${unresolvedKey} should remain pending`);
    assert.ok(gap.question, `${unresolvedKey} should include a clarification question`);
  }

  // Answered items must NOT produce missing/pending clarification items
  assert.equal(reqs.some((r) => r.key === 'budget' && r.status === 'missing'), false);
  assert.equal(reqs.some((r) => r.key === 'deadline' && r.status === 'missing'), false);
});

test('Mock analysis handles natural-language exclusion patterns without bleeding onto positive requirements in the same sentence', () => {
  const cases = [
    {
      label: 'We don\'t need + positive before comma',
      text: 'We need a product catalog, wishlist, and order tracking, and we don\'t need a mobile application.',
      excludedKey: 'exclusion:mobile_app',
      positiveKeys: ['feature:Product catalog', 'feature:Wishlist', 'feature:Order tracking'],
    },
    {
      label: 'We do not need',
      text: 'Build a store with customer login, and we do not need live chat.',
      excludedKey: 'feature:Live chat',
      positiveKeys: ['feature:Customer login'],
    },
    {
      label: 'We don\'t want / We do not want',
      text: 'We want search and coupons. We do not want a blog.',
      excludedKey: 'feature:Blog',
      positiveKeys: ['feature:Search', 'feature:Coupons & discounts'],
    },
    {
      label: 'Not required / No need for / We are not looking for',
      text: 'Include product reviews. Not required: mobile app. No need for live chat. We are not looking for a blog.',
      excludedKey: 'exclusion:mobile_app',
      positiveKeys: ['feature:Reviews'],
    },
  ];

  for (const c of cases) {
    const { requirements } = runMockAnalyze({ text: c.text, messageId: 'msg_1' });
    const excluded = requirements.find((r) => r.key === c.excludedKey);
    assert.ok(excluded, `[${c.label}] Expected excluded key ${c.excludedKey}`);
    assert.equal(excluded.status, 'confirmed', `[${c.label}] Exclusion should be confirmed`);
    assert.equal(excluded.scope, 'excluded', `[${c.label}] Scope should be excluded`);
    assert.equal(excluded.category, 'Scope Exclusions', `[${c.label}] Category should be Scope Exclusions`);

    for (const posKey of c.positiveKeys) {
      const pos = requirements.find((r) => r.key === posKey);
      assert.ok(pos, `[${c.label}] Expected positive key ${posKey}`);
      assert.equal(pos.scope, 'included', `[${c.label}] ${posKey} must remain included`);
      assert.equal(pos.status, 'confirmed', `[${c.label}] ${posKey} must remain confirmed`);
    }
  }
});
