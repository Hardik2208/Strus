import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  canCreateDispute,
  normalizeDisputeList,
  validateDisputeDraft,
  disputeStatusLabel,
} from '../src/features/resolution/utils/dispute-access';
import type { DisputeView } from '../src/features/resolution/types/dispute.types';

const readSource = (relativePath: string) =>
  readFileSync(new URL(relativePath, import.meta.url), 'utf8');

const dispute = (overrides: Partial<DisputeView> = {}): DisputeView => ({
  id: 'dispute-1',
  milestoneId: 'milestone-1',
  createdById: 'client-1',
  origin: 'PRE_SUBMISSION',
  status: 'OPEN',
  reason: 'The agreed requirements were not fulfilled.',
  requestedResolution: null,
  holdStartedAt: '2026-01-01T00:00:00.000Z',
  holdDurationSeconds: 0,
  negotiationCount: 0,
  resolvedAt: null,
  closedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
});

test('dispute creation is client-only and stops at one dispute per milestone', () => {
  assert.equal(canCreateDispute(true, []), true);
  assert.equal(canCreateDispute(false, []), false);
  assert.equal(canCreateDispute(true, [dispute()]), false);
  assert.equal(canCreateDispute(false, [dispute()]), false);
});

test('dispute draft validation matches the backend body contract', () => {
  assert.deepEqual(
    validateDisputeDraft({
      reason: 'The agreed requirements were not fulfilled.',
      requestedResolution: 'Please review the submitted work.',
    }),
    []
  );
  assert.ok(
    validateDisputeDraft({ reason: 'too short' }).length > 0
  );
  assert.ok(
    validateDisputeDraft({ reason: 'x'.repeat(2001) }).length > 0
  );
  assert.ok(
    validateDisputeDraft({
      reason: 'The agreed requirements were not fulfilled.',
      requestedResolution: 'x'.repeat(2001),
    }).length > 0
  );
});

test('dispute list normalization preserves the backend paginated shape', () => {
  const item = dispute();
  assert.deepEqual(normalizeDisputeList({ disputes: [item] }), [item]);
  assert.deepEqual(normalizeDisputeList([item]), [item]);
  assert.deepEqual(normalizeDisputeList({ items: [item] }), [item]);
  assert.deepEqual(normalizeDisputeList(undefined), []);
  assert.equal(disputeStatusLabel('UNDER_REVIEW'), 'Under review');
});

test('resolution service uses only the three implemented backend routes', () => {
  const service = readSource(
    '../src/features/resolution/api/resolution.service.ts'
  );
  const routes = readSource(
    '../../strus-backend/src/modules/dispute/routes/dispute.routes.ts'
  );

  assert.ok(service.includes('/disputes/milestones/${milestoneId}'));
  assert.ok(service.includes('/disputes/${disputeId}'));
  assert.ok(service.includes('createDispute'));
  assert.ok(service.includes('getDispute'));

  assert.ok(routes.includes('"/milestones/:milestoneId"'));
  assert.ok(routes.includes('"/:disputeId"'));
  assert.equal(
    (routes.match(/router\.(post|get|patch|delete)\(/g) ?? []).length,
    3
  );
});

test('dispute creation sends only body fields accepted by the backend DTO', () => {
  const panel = readSource(
    '../src/features/resolution/components/MilestoneResolutionPanel.tsx'
  );
  const dto = readSource(
    '../../strus-backend/src/modules/dispute/dtos/create-dispute.dto.ts'
  );

  assert.ok(panel.includes('createDisputeMutation'));
  assert.ok(panel.includes('reason: disputeReason.trim()'));
  assert.ok(panel.includes('requestedResolution:'));
  assert.ok(panel.includes('canCreateDisputeForMilestone'));
  assert.ok(dto.includes('reason: z'));
  assert.ok(dto.includes('requestedResolution: z'));
  assert.equal(dto.includes('milestoneId'), false);
});

test('dispute history is visible to participants without exposing lifecycle actions', () => {
  const panel = readSource(
    '../src/features/resolution/components/MilestoneResolutionPanel.tsx'
  );
  const types = readSource(
    '../src/features/resolution/types/dispute.types.ts'
  );

  assert.ok(panel.includes('disputeItems.map'));
  assert.ok(panel.includes('resolutionService.getDispute'));
  assert.ok(panel.includes('isCreator'));
  assert.equal(panel.includes('canCreateDisputeForMilestone && disputeItems.map'), false);
  assert.equal(panel.includes('user.role'), false);
  assert.equal(types.includes('RESOLVED'), false);
  assert.equal(panel.includes('RESOLVED'), false);
});

test('resolution mutation invalidates dispute and event caches', () => {
  const panel = readSource(
    '../src/features/resolution/components/MilestoneResolutionPanel.tsx'
  );

  assert.ok(panel.includes("queryKey: ['disputes']"));
  assert.ok(panel.includes("queryKey: ['disputes', milestoneId]"));
  assert.ok(panel.includes("queryKey: ['execution']"));
  assert.ok(panel.includes("queryKey: ['events']"));
});

test('dispute notifications refresh resolution queries without invented socket events', () => {
  const hook = readSource(
    '../src/features/dashboard/hooks/useDashboardRealtime.ts'
  );
  const frontendEvents = readSource(
    '../src/core/realtime/socket-events.ts'
  );
  const backendEvents = readSource(
    '../../strus-backend/src/core/socket/socket-events.ts'
  );

  assert.ok(hook.includes('refreshEventNotification'));
  assert.ok(hook.includes("resourceType === 'DISPUTE'"));
  assert.ok(hook.includes("startsWith('DISPUTE_')"));
  assert.ok(hook.includes('refreshResolutionQueries()'));
  assert.ok(hook.includes('SOCKET_EVENTS.EVENT_NOTIFICATION_CREATED'));

  assert.equal(frontendEvents.includes('DISPUTE_CREATED'), false);
  assert.equal(backendEvents.includes('DISPUTE_CREATED'), false);
});
