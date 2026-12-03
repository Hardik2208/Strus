import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  canCreateNegotiation,
  canRespondToActionRequest,
  canRespondToNegotiation,
  validateNegotiationDraft,
  type NegotiationView,
} from '../src/features/resolution/utils/negotiation-access';

const futureDeadline = () =>
  new Date(Date.now() + 60 * 60 * 1000).toISOString();

const negotiation = (overrides: Partial<NegotiationView> = {}): NegotiationView => ({
  id: 'negotiation-1',
  negotiationNumber: 1,
  status: 'PENDING',
  assignedProfessionalId: 'professional-1',
  initiatedById: 'client-1',
  proposedPercentage: 50,
  proposedAmount: '2500',
  reason: 'Partial settlement',
  ...overrides,
});

test('negotiation creation is hidden from professionals and ineligible clients', () => {
  const eligible = {
    eligible: true,
    reason: null,
    maxNegotiations: 2,
    negotiationNumber: 1,
  };

  assert.equal(canCreateNegotiation(true, eligible), true);
  assert.equal(canCreateNegotiation(false, eligible), false);
  assert.equal(
    canCreateNegotiation(true, { ...eligible, eligible: false }),
    false
  );
  assert.equal(canCreateNegotiation(true, null), false);
});

test('only the assigned professional sees negotiation response controls', () => {
  assert.equal(canRespondToNegotiation(negotiation(), 'professional-1'), true);
  assert.equal(
    canRespondToNegotiation(negotiation(), 'other-professional'),
    false
  );
  assert.equal(canRespondToNegotiation(negotiation(), 'client-1'), false);
  assert.equal(
    canRespondToNegotiation(
      negotiation({ status: 'ACCEPTED' }),
      'professional-1'
    ),
    false
  );
});

test('continuation controls require a pending action request participant', () => {
  const accepted = negotiation({
    status: 'ACCEPTED',
    actionRequest: {
      id: 'action-1',
      status: 'PENDING',
      deadline: futureDeadline(),
      participants: [
        {
          userId: 'client-1',
          status: 'RESPONDED',
          decision: 'CONTINUE',
        },
        {
          userId: 'professional-1',
          status: 'PENDING',
          decision: null,
        },
      ],
    },
  });

  assert.equal(
    canRespondToActionRequest(accepted, 'professional-1'),
    true
  );
  assert.equal(canRespondToActionRequest(accepted, 'client-1'), false);
  assert.equal(canRespondToActionRequest(accepted, null), false);
});

test('negotiation draft validation mirrors backend DTO rules', () => {
  assert.deepEqual(
    validateNegotiationDraft({
      percentage: 50,
      amount: '2500',
      reason: 'Partial settlement',
    }),
    []
  );
  assert.deepEqual(
    validateNegotiationDraft({
      percentage: 0,
      amount: '',
      reason: 'No payment',
    }),
    []
  );
  assert.ok(
    validateNegotiationDraft({
      percentage: 50,
      amount: '',
      reason: 'Partial settlement',
    }).length > 0
  );
  assert.ok(
    validateNegotiationDraft({
      percentage: 0,
      amount: '2500',
      reason: 'No payment',
    }).length > 0
  );
});

test('resolution panel exposes client-only dispute creation', () => {
  const panel = readFileSync(
    new URL(
      '../src/features/resolution/components/MilestoneResolutionPanel.tsx',
      import.meta.url
    ),
    'utf8'
  );
  const service = readFileSync(
    new URL(
      '../src/features/resolution/api/resolution.service.ts',
      import.meta.url
    ),
    'utf8'
  );

  assert.ok(panel.includes('canCreateDisputeForMilestone'));
  assert.ok(panel.includes('createDisputeMutation'));
  assert.ok(service.includes('createDispute'));
  assert.ok(panel.includes('isCreator'));
  assert.ok(panel.includes('canCreateNegotiation'));
  assert.ok(panel.includes('canRespondToNegotiation'));
  assert.equal(panel.includes('user.role'), false);
});

test('revision-limit boundary finalizes rejection instead of being blocked in the UI', () => {
  const history = readFileSync(
    new URL(
      '../src/features/execution/components/SubmissionHistory.tsx',
      import.meta.url
    ),
    'utf8'
  );
  const delivery = readFileSync(
    new URL(
      '../src/features/execution/components/MilestoneDeliveryPanel.tsx',
      import.meta.url
    ),
    'utf8'
  );

  assert.ok(history.includes('Finalize revision limit'));
  assert.equal(
    history.includes('revisionRemaining <= 0 ||\n                    approvePending'),
    false
  );
  assert.ok(delivery.includes("REVISION_LIMIT_REACHED"));
  assert.ok(delivery.includes("queryKey: ['negotiations']"));
});

test('socket refresh invalidates resolution and execution queries', () => {
  const source = readFileSync(
    new URL(
      '../src/features/dashboard/hooks/useDashboardRealtime.ts',
      import.meta.url
    ),
    'utf8'
  );

  assert.ok(source.includes('refreshResolutionQueries'));
  assert.ok(source.includes("queryKey: ['negotiations']"));
  assert.ok(source.includes("queryKey: ['execution']"));
  assert.ok(source.includes('SOCKET_EVENTS.NEGOTIATION_EXPIRED'));
});
