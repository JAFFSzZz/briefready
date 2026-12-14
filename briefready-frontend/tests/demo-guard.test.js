import test from 'node:test';
import assert from 'node:assert/strict';
import { canRunDashboardDemoFallback, isProjectReadOnly } from '../src/utils/project.js';

test('Shared writable demo owner role unlocks project edits while viewer role stays read-only', () => {
  // Server-returned role governs project read-only state (never client isDemo flag).
  assert.equal(isProjectReadOnly({ project: null }), false);
  assert.equal(isProjectReadOnly({ project: { id: 'proj_breifley_demo', currentUserRole: 'owner' } }), false);
  assert.equal(isProjectReadOnly({ isDemo: true, project: { id: 'proj_breifley_demo', currentUserRole: 'owner' } }), false);
  assert.equal(isProjectReadOnly({ project: { id: 'proj_1', currentUserRole: 'viewer' } }), true);
  assert.equal(isProjectReadOnly({ isDemo: false, project: { id: 'proj_1', currentUserRole: 'owner' } }), false);
});

test('Dashboard fallback remains disabled in demo mode and viewer workspaces', () => {
  assert.equal(canRunDashboardDemoFallback({ isDemo: true, project: null }), false);
  assert.equal(
    canRunDashboardDemoFallback({ isDemo: true, project: { id: 'proj_breifley_demo', currentUserRole: 'owner' } }),
    false
  );
  assert.equal(canRunDashboardDemoFallback({ isDemo: false, project: { id: 'proj_1', currentUserRole: 'viewer' } }), false);
  assert.equal(canRunDashboardDemoFallback({ isDemo: false, project: null }), true);
  assert.equal(canRunDashboardDemoFallback({ isDemo: false, project: { id: 'proj_1', currentUserRole: 'owner' } }), true);
});
