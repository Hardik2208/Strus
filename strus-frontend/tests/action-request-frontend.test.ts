import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  canRespondToActionRequest,
  type NegotiationView,
} from '../src/features/resolution/utils/negotiation-access';

const readSource = (relativePath: string) =>
  readFileSync(new URL(relativePath, import.meta.url), 'utf8');

const acceptedNegotiation = (
  deadline: string
): NegotiationView => ({
  id: 'negotiation-1',
  status: 'ACCEPTED',
  initiatedById: 'client-1',
  assignedProfessionalId: 'professional-1',
  proposedPercentage: 50,
  reason: 'Partial settlement',
  actionRequest: {
    id: 'action-1',
    status: 'PENDING',
    deadline,
    participants: [
      {
        userId: 'client-1',
        status: 'PENDING',
        decision: null,
      },
      {
        userId: 'professional-1',
        status: 'PENDING',
        decision: null,
      },
    ],
  },
});

test('continuation decisions are disabled after the deadline', () => {
  const future = new Date(
    Date.now() + 60 * 60 * 1000
  ).toISOString();
  const past = new Date(
    Date.now() - 60 * 60 * 1000
  ).toISOString();

  assert.equal(
    canRespondToActionRequest(
      acceptedNegotiation(future),
      'client-1'
    ),
    true
  );
  assert.equal(
    canRespondToActionRequest(
      acceptedNegotiation(past),
      'client-1'
    ),
    false
  );
  assert.equal(
    canRespondToActionRequest(
      acceptedNegotiation('not-a-date'),
      'client-1'
    ),
    false
  );
});

test('response card displays request details and guards destructive decisions', () => {
  const card = readSource(
    '../src/features/resolution/components/ActionRequestResponseCard.tsx'
  );

  assert.ok(card.includes('Deadline:'));
  assert.ok(card.includes('formatDecision'));
  assert.ok(card.includes('actionRequest.status'));
  assert.ok(card.includes('window.confirm'));
  assert.ok(card.includes("decision === 'TERMINATE'"));
  assert.ok(card.includes('disabled={isResponding}'));
  assert.equal(card.includes('DISPUTE_CONTINUATION'), false);
});

test('resolution panel uses the shared card and refreshes domain state on errors', () => {
  const panel = readSource(
    '../src/features/resolution/components/MilestoneResolutionPanel.tsx'
  );

  assert.ok(panel.includes('ActionRequestResponseCard'));
  assert.ok(panel.includes("queryKey: ['projects']"));
  assert.ok(
    panel.includes(
      '// A server error can follow a committed decision.'
    )
  );
  assert.equal(panel.includes('DISPUTE_CONTINUATION'), false);
});

test('action request notifications refresh resolution and project queries', () => {
  const source = readSource(
    '../src/features/dashboard/hooks/useDashboardRealtime.ts'
  );

  assert.ok(source.includes('isActionRequestNotification'));
  assert.ok(source.includes("startsWith('ACTION_REQUEST_')"));
  assert.ok(source.includes("queryKey: ['projects']"));
  assert.equal(source.includes('ACTION_REQUEST_RESOLVED'), false);
});
