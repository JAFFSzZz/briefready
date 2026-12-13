import test from 'node:test';
import assert from 'node:assert/strict';
import { canRunDashboardDemoFallback, isProjectReadOnly } from '../src/utils/project.js';

test('Dashboard read-only guards prevent demo users from invoking the Load E-commerce Demo analysis fallback', () => {
  assert.equal(isProjectReadOnly({ isDemo: true, project: null }), true);
  assert.equal(canRunDashboardDemoFallback({ isDemo: true, project: null }), false);

  assert.equal(
    canRunDashboardDemoFallback({ isDemo: true, project: { id: 'proj_breifley_demo', currentUserRole: 'viewer' } }),
    false
  );
  assert.equal(isProjectReadOnly({ isDemo: false, project: { id: 'proj_1', currentUserRole: 'viewer' } }), true);
  assert.equal(canRunDashboardDemoFallback({ isDemo: false, project: { id: 'proj_1', currentUserRole: 'viewer' } }), false);
});

test('Dashboard fallback remains enabled for normal users on empty or owned workspaces', () => {
  assert.equal(isProjectReadOnly({ isDemo: false, project: null }), false);
  assert.equal(canRunDashboardDemoFallback({ isDemo: false, project: null }), true);

  assert.equal(isProjectReadOnly({ isDemo: false, project: { id: 'proj_1', currentUserRole: 'owner' } }), false);
  assert.equal(canRunDashboardDemoFallback({ isDemo: false, project: { id: 'proj_1', currentUserRole: 'owner' } }), true);
});
