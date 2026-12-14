import test from 'node:test';
import assert from 'node:assert/strict';
import { buildScopeGuardData } from '../src/utils/scopeGuard.js';

test('ScopeGuard data builder handles legacy/seeded scopeCheck missing .ok and .issues without throwing', () => {
  // Exact live UrbanCart project shape that previously triggered:
  // TypeError: Cannot read properties of undefined (reading 'length') at ScopeGuard.jsx:390
  const seededLikeProject = {
    id: 'proj_breifley_demo',
    requirements: [
      {
        id: 'R1',
        name: 'Storefront',
        value: 'UrbanCart',
        status: 'confirmed',
        scope: 'included',
        category: 'Deliverables',
        evidence: [{ messageId: 'msg_1', quote: 'e-commerce web application', start: 0, end: 26 }],
      },
      {
        id: 'R17',
        name: 'Mobile application',
        value: 'Excluded',
        status: 'confirmed',
        scope: 'excluded',
        category: 'Exclusions',
      },
      {
        id: 'R15',
        name: 'Shipping partner',
        value: 'To be confirmed',
        status: 'missing',
        scope: 'pending',
        category: 'Logistics',
      },
    ],
    proposals: [
      {
        id: 'P_demo_3',
        reqName: 'Dark mode storefront theme',
        proposedValue: 'Dark mode theme',
        decision: 'pending',
        type: 'Add',
        category: 'UI',
        quote: 'add a dark mode storefront theme',
        messageId: 'msg_2',
        start: 10,
        end: 39,
      },
    ],
    scopeCheck: {
      summary: '1 explicit exclusion verified; 3 pending clarifications tracked.',
    },
  };

  const result = buildScopeGuardData(seededLikeProject);

  assert.equal(result.scopeCheckOk, true);
  assert.deepEqual(result.scopeCheckIssues, []);
  assert.equal(result.scopeCheck.issues.length, 0);
  assert.equal(result.scopeCheck.summary, '1 explicit exclusion verified; 3 pending clarifications tracked.');
  assert.equal(result.items.included.length, 1);
  assert.equal(result.items.excluded.length, 1);
  assert.equal(result.items.pending.length, 1);
  assert.equal(result.missingCount, 1);
  assert.deepEqual(result.items.excluded[0].evidence, []);
});

test('ScopeGuard data builder safely defaults undefined requirements, proposals, and malformed scopeCheck payloads', () => {
  const sparseProject = {
    id: 'proj_sparse',
    requirements: undefined,
    proposals: undefined,
    scopeCheck: { ok: false, issues: undefined },
  };

  const sparse = buildScopeGuardData(sparseProject);
  assert.deepEqual(sparse.requirements, []);
  assert.deepEqual(sparse.proposals, []);
  assert.deepEqual(sparse.items, { included: [], pending: [], excluded: [] });
  assert.equal(sparse.missingCount, 0);
  assert.equal(sparse.scopeCheckOk, false);
  assert.deepEqual(sparse.scopeCheckIssues, []);
  assert.equal(sparse.scopeCheck.issues.length, 0);

  const emptyCheck = buildScopeGuardData({ scopeCheck: {} });
  assert.equal(emptyCheck.scopeCheckOk, true);
  assert.equal(emptyCheck.scopeCheckIssues.length, 0);

  const withIssues = buildScopeGuardData({
    scopeCheck: { ok: false, issues: [{ message: 'Unverified claim' }], source: 'mock' },
  });
  assert.equal(withIssues.scopeCheckOk, false);
  assert.equal(withIssues.scopeCheckIssues.length, 1);
  assert.equal(withIssues.scopeCheck.source, 'mock');
});
