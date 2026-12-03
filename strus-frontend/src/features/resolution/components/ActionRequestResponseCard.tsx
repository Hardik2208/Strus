import React from 'react';
import { Button } from '../../../components/ui/Button';
import type {
  NegotiationActionRequest,
  NegotiationActionRequestParticipant,
} from '../utils/negotiation-access';

export type ActionRequestDecision = 'CONTINUE' | 'TERMINATE';

interface ActionRequestResponseCardProps {
  actionRequest: NegotiationActionRequest;
  currentUserId: string | null;
  canRespond: boolean;
  isResponding: boolean;
  onRespond: (decision: ActionRequestDecision) => void;
}

const labelStyle: React.CSSProperties = {
  fontSize: 'var(--text-xs)',
  fontWeight: 700,
  textTransform: 'uppercase',
  color: 'var(--color-text-muted)',
};

const formatDateTime = (value: string | null | undefined) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString();
};

const formatDecision = (
  participant: NegotiationActionRequestParticipant
) => {
  if (participant.status === 'RESPONDED' && participant.decision) {
    return participant.decision.toLowerCase();
  }

  if (participant.status === 'EXPIRED') {
    return 'expired';
  }

  return 'awaiting response';
};

export const ActionRequestResponseCard: React.FC<ActionRequestResponseCardProps> = ({
  actionRequest,
  currentUserId,
  canRespond,
  isResponding,
  onRespond,
}) => {
  const ownParticipant = actionRequest.participants.find(
    (participant) => participant.userId === currentUserId
  );

  const respond = (decision: ActionRequestDecision) => {
    if (
      decision === 'TERMINATE' &&
      typeof window !== 'undefined' &&
      !window.confirm(
        'Terminating ends the engagement. Submit this decision?'
      )
    ) {
      return;
    }

    onRespond(decision);
  };

  return (
    <div
      style={{
        marginTop: 8,
        padding: 10,
        border: '1px solid var(--color-border)',
        borderRadius: 'var(--radius-sm)',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          gap: 8,
        }}
      >
        <span style={labelStyle}>Continuation decision</span>
        <span style={labelStyle}>{actionRequest.status}</span>
      </div>

      <div
        style={{
          fontSize: 'var(--text-xs)',
          color: 'var(--color-text-secondary)',
          marginTop: 4,
        }}
      >
        Deadline: {formatDateTime(actionRequest.deadline)}
      </div>

      <div
        style={{
          display: 'grid',
          gap: 2,
          marginTop: 6,
          fontSize: 'var(--text-xs)',
          color: 'var(--color-text-secondary)',
        }}
      >
        {actionRequest.participants.map((participant) => (
          <div key={participant.userId}>
            {participant.userId === currentUserId
              ? 'You'
              : `Participant ${participant.userId.slice(0, 8)}`}
            : {formatDecision(participant)}
          </div>
        ))}
      </div>

      {canRespond && (
        <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
          <Button
            size="sm"
            disabled={isResponding}
            onClick={() => respond('CONTINUE')}
          >
            Continue
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={isResponding}
            onClick={() => respond('TERMINATE')}
          >
            Terminate
          </Button>
        </div>
      )}

      {!canRespond && ownParticipant?.status === 'RESPONDED' && (
        <div
          style={{
            marginTop: 8,
            fontSize: 'var(--text-xs)',
            color: 'var(--color-text-secondary)',
          }}
        >
          Decision submitted. Waiting for the other participant.
        </div>
      )}
    </div>
  );
};
