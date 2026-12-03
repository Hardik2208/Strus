import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Handshake } from 'lucide-react';
import toast from 'react-hot-toast';
import { Button } from '../../../components/ui/Button';
import { useAuthStore } from '../../auth/store/auth.store';
import { resolutionService } from '../api/resolution.service';
import { ActionRequestResponseCard } from './ActionRequestResponseCard';
import {
  canCreateNegotiation,
  canRespondToActionRequest,
  canRespondToNegotiation,
  validateNegotiationDraft,
  type NegotiationEligibility,
  type NegotiationView,
} from '../utils/negotiation-access';
import {
  canCreateDispute as canCreateDisputeForMilestone,
  disputeStatusLabel,
  normalizeDisputeList,
  validateDisputeDraft,
} from '../utils/dispute-access';
import type { DisputeView } from '../types/dispute.types';

interface MilestoneResolutionPanelProps {
  milestoneId: string;
  /** Derived from authenticated project ownership, never from request body. */
  isCreator: boolean;
}

const fieldStyle: React.CSSProperties = {
  width: '100%',
  padding: 7,
  border: '1px solid var(--color-border)',
  borderRadius: 'var(--radius-sm)',
  marginBottom: 8,
};

const statusStyle: React.CSSProperties = {
  fontSize: 'var(--text-xs)',
  fontWeight: 700,
  textTransform: 'uppercase',
  color: 'var(--color-text-muted)',
};

const detailStyle: React.CSSProperties = {
  marginTop: 8,
  padding: 8,
  borderRadius: 'var(--radius-sm)',
  background: 'var(--color-surface)',
  fontSize: 'var(--text-xs)',
  color: 'var(--color-text-secondary)',
};

const formatAmount = (value: string | null, percentage: number) => {
  if (value == null) return `${percentage}%`;
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return `${percentage}%`;
  return `${percentage}% · ${numeric.toLocaleString()}`;
};

const formatDateTime = (value: string | null | undefined) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString();
};

export const MilestoneResolutionPanel: React.FC<MilestoneResolutionPanelProps> = ({
  milestoneId,
  isCreator,
}) => {
  const client = useQueryClient();
  const currentUserId = useAuthStore((state) => state.user?.id ?? null);

  const [showForm, setShowForm] = useState(false);
  const [percentage, setPercentage] = useState(0);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');

  const [showDisputeForm, setShowDisputeForm] = useState(false);
  const [disputeReason, setDisputeReason] = useState('');
  const [disputeResolution, setDisputeResolution] = useState('');
  const [selectedDisputeId, setSelectedDisputeId] = useState<string | null>(null);

  const negotiations = useQuery({
    queryKey: ['negotiations', milestoneId],
    queryFn: async () =>
      (await resolutionService.getNegotiations(milestoneId)).data,
  });
  const disputes = useQuery({
    queryKey: ['disputes', milestoneId],
    queryFn: async () => (await resolutionService.getDisputes(milestoneId)).data,
  });
  const eligibility = useQuery({
    queryKey: ['negotiations', milestoneId, 'eligibility'],
    queryFn: async () =>
      (await resolutionService.getNegotiationEligibility(milestoneId))
        .data as NegotiationEligibility,
    enabled: isCreator,
  });
  const disputeDetail = useQuery({
    queryKey: ['disputes', milestoneId, selectedDisputeId],
    queryFn: async () => {
      if (!selectedDisputeId) {
        throw new Error('Dispute id is required.');
      }

      return (await resolutionService.getDispute(selectedDisputeId))
        .data as DisputeView;
    },
    enabled: Boolean(selectedDisputeId),
  });

  const isLoading =
    negotiations.isLoading ||
    disputes.isLoading ||
    eligibility.isLoading ||
    disputeDetail.isLoading;

  const hasQueryError =
    negotiations.isError ||
    disputes.isError ||
    eligibility.isError ||
    disputeDetail.isError;

  const retryFailedQueries = () => {
    if (negotiations.isError) void negotiations.refetch();
    if (disputes.isError) void disputes.refetch();
    if (eligibility.isError) void eligibility.refetch();
    if (disputeDetail.isError) void disputeDetail.refetch();
  };

  const refresh = () => {
    client.invalidateQueries({ queryKey: ['negotiations', milestoneId] });
    client.invalidateQueries({ queryKey: ['negotiations'] });
    client.invalidateQueries({ queryKey: ['disputes', milestoneId] });
    client.invalidateQueries({ queryKey: ['disputes'] });
    client.invalidateQueries({ queryKey: ['execution'] });
    client.invalidateQueries({ queryKey: ['projects'] });
    client.invalidateQueries({ queryKey: ['events'] });
    client.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const showMutationError = (error: unknown, fallback: string) => {
    const message =
      (error as { message?: string } | null | undefined)?.message ?? fallback;
    toast.error(message);
  };

  const create = useMutation({
    mutationFn: () =>
      resolutionService.createNegotiation(milestoneId, {
        proposedPercentage: percentage,
        proposedAmount:
          percentage > 0 ? Number(amount) : undefined,
        reason: reason.trim(),
      }),
    onSuccess: () => {
      setShowForm(false);
      setPercentage(0);
      setAmount('');
      setReason('');
      refresh();
      toast.success('Negotiation submitted.');
    },
    onError: (error) =>
      showMutationError(error, 'Unable to submit negotiation.'),
  });

  const createDisputeMutation = useMutation({
    mutationFn: () =>
      resolutionService.createDispute(milestoneId, {
        reason: disputeReason.trim(),
        requestedResolution:
          disputeResolution.trim() || undefined,
      }),
    onSuccess: () => {
      setShowDisputeForm(false);
      setDisputeReason('');
      setDisputeResolution('');
      setSelectedDisputeId(null);
      refresh();
      toast.success('Dispute submitted.');
    },
    onError: (error) =>
      showMutationError(error, 'Unable to submit dispute.'),
  });

  const accept = useMutation({
    mutationFn: (negotiationId: string) =>
      resolutionService.acceptNegotiation(negotiationId),
    onSuccess: () => {
      refresh();
      toast.success('Negotiation accepted.');
    },
    onError: (error) =>
      showMutationError(error, 'Unable to accept negotiation.'),
  });

  const decline = useMutation({
    mutationFn: (negotiationId: string) =>
      resolutionService.declineNegotiation(negotiationId),
    onSuccess: () => {
      refresh();
      toast.success('Negotiation declined.');
    },
    onError: (error) =>
      showMutationError(error, 'Unable to decline negotiation.'),
  });

  const respond = useMutation({
    mutationFn: ({
      actionRequestId,
      decision,
    }: {
      actionRequestId: string;
      decision: 'CONTINUE' | 'TERMINATE';
    }) =>
      resolutionService.respondToActionRequest(
        actionRequestId,
        decision
      ),
    onSuccess: () => {
      refresh();
      toast.success('Continuation decision submitted.');
    },
    onError: (error) => {
      // A server error can follow a committed decision. Refresh before giving
      // the participant another chance to submit, so an already-recorded
      // decision is shown instead of being duplicated.
      refresh();
      showMutationError(error, 'Unable to submit decision.');
    },
  });

  const negotiationItems: NegotiationView[] = Array.isArray(
    negotiations.data
  )
    ? negotiations.data
    : (negotiations.data?.negotiations ?? []);
  const disputeItems = normalizeDisputeList(disputes.data);

  const canNegotiate = canCreateNegotiation(
    isCreator,
    eligibility.data
  );
  const canEscalate = canCreateDisputeForMilestone(
    isCreator,
    disputeItems
  );
  const draftErrors = validateNegotiationDraft({
    percentage,
    amount,
    reason,
  });
  const disputeDraftErrors = validateDisputeDraft({
    reason: disputeReason,
    requestedResolution: disputeResolution,
  });

  if (
    !isLoading &&
    !hasQueryError &&
    !canNegotiate &&
    !canEscalate &&
    negotiationItems.length === 0 &&
    disputeItems.length === 0
  ) {
    return null;
  }

  return (
    <div
      style={{
        borderTop: '1px solid var(--color-border)',
        marginTop: 16,
        paddingTop: 16,
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          gap: 8,
          flexWrap: 'wrap',
        }}
      >
        <div>
          <div style={statusStyle}>Resolution</div>
          <div
            style={{
              fontSize: 'var(--text-xs)',
              color: 'var(--color-text-secondary)',
            }}
          >
            {negotiationItems.length} negotiation
            {negotiationItems.length === 1 ? '' : 's'} · {disputeItems.length}{' '}
            dispute{disputeItems.length === 1 ? '' : 's'}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          {canNegotiate && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setShowForm((current) => !current)}
            >
              <Handshake size={14} /> Negotiate
            </Button>
          )}
          {canEscalate && (
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                setShowDisputeForm((current) => !current)
              }
            >
              <AlertTriangle size={14} /> Escalate dispute
            </Button>
          )}
        </div>
      </div>

      {isLoading && (
        <div
          role="status"
          style={{ ...statusStyle, marginTop: 10 }}
        >
          Loading resolution details…
        </div>
      )}

      {hasQueryError && (
        <div
          role="alert"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 8,
            marginTop: 10,
            padding: 8,
            border: '1px solid var(--color-border)',
            borderRadius: 'var(--radius-sm)',
            background: 'var(--color-surface)',
          }}
        >
          <span
            style={{
              fontSize: 'var(--text-xs)',
              color: 'var(--color-text-secondary)',
            }}
          >
            Unable to load resolution details.
          </span>
          <Button
            size="sm"
            variant="outline"
            onClick={retryFailedQueries}
          >
            Retry
          </Button>
        </div>
      )}

      {canNegotiate && eligibility.data?.reason && (
        <div style={{ ...statusStyle, marginTop: 8 }}>
          {eligibility.data.reason}
        </div>
      )}

      {canNegotiate && showForm && (
        <div
          style={{
            marginTop: 10,
            padding: 10,
            background: 'var(--color-surface)',
            borderRadius: 'var(--radius-sm)',
          }}
        >
          <input
            type="number"
            min={0}
            max={100}
            aria-label="Proposed percentage"
            value={percentage}
            onChange={(event) => setPercentage(Number(event.target.value))}
            style={fieldStyle}
          />
          {percentage > 0 && (
            <input
              type="number"
              min={0.01}
              step="0.01"
              aria-label="Proposed amount"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              placeholder="Proposed amount"
              style={fieldStyle}
            />
          )}
          <textarea
            aria-label="Settlement reason"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            rows={2}
            placeholder="Explain your proposed settlement"
            style={fieldStyle}
          />
          <div style={{ textAlign: 'right' }}>
            <Button
              size="sm"
              disabled={draftErrors.length > 0 || create.isPending}
              onClick={() => create.mutate()}
            >
              {create.isPending ? 'Submitting…' : 'Submit proposal'}
            </Button>
          </div>
          {draftErrors.length > 0 && (
            <div style={{ ...statusStyle, marginTop: 6 }}>
              {draftErrors[0]}
            </div>
          )}
        </div>
      )}

      {canEscalate && showDisputeForm && (
        <div
          style={{
            marginTop: 10,
            padding: 10,
            background: 'var(--color-surface)',
            borderRadius: 'var(--radius-sm)',
          }}
        >
          <textarea
            aria-label="Dispute reason"
            value={disputeReason}
            onChange={(event) => setDisputeReason(event.target.value)}
            rows={3}
            placeholder="Explain why this milestone needs review"
            style={fieldStyle}
          />
          <textarea
            aria-label="Requested resolution"
            value={disputeResolution}
            onChange={(event) => setDisputeResolution(event.target.value)}
            rows={2}
            placeholder="Requested resolution (optional)"
            style={fieldStyle}
          />
          <div style={{ textAlign: 'right' }}>
            <Button
              size="sm"
              disabled={
                disputeDraftErrors.length > 0 ||
                createDisputeMutation.isPending
              }
              onClick={() => createDisputeMutation.mutate()}
            >
              {createDisputeMutation.isPending
                ? 'Submitting…'
                : 'Submit dispute'}
            </Button>
          </div>
          {disputeDraftErrors.length > 0 && (
            <div style={{ ...statusStyle, marginTop: 6 }}>
              {disputeDraftErrors[0]}
            </div>
          )}
        </div>
      )}

      {negotiationItems.length > 0 && (
        <div style={{ marginTop: 12, display: 'grid', gap: 8 }}>
          {negotiationItems.map((negotiation) => {
            const canRespond = canRespondToNegotiation(
              negotiation,
              currentUserId
            );
            const canRespondContinuation =
              canRespondToActionRequest(
                negotiation,
                currentUserId
              );

            return (
              <div
                key={negotiation.id}
                style={{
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
                  <strong style={{ fontSize: 'var(--text-sm)' }}>
                    Proposal #{negotiation.negotiationNumber ?? '—'}
                  </strong>
                  <span style={statusStyle}>
                    {negotiation.status}
                  </span>
                </div>
                <div
                  style={{
                    fontSize: 'var(--text-xs)',
                    color: 'var(--color-text-secondary)',
                    marginTop: 4,
                  }}
                >
                  {formatAmount(
                    negotiation.proposedAmount ?? null,
                    negotiation.proposedPercentage
                  )}
                </div>
                <div style={{ fontSize: 'var(--text-sm)', marginTop: 6 }}>
                  {negotiation.reason}
                </div>

                {canRespond && (
                  <div
                    style={{
                      display: 'flex',
                      gap: 6,
                      marginTop: 8,
                    }}
                  >
                    <Button
                      size="sm"
                      disabled={accept.isPending || decline.isPending}
                      onClick={() => accept.mutate(negotiation.id)}
                    >
                      Accept
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={accept.isPending || decline.isPending}
                      onClick={() => decline.mutate(negotiation.id)}
                    >
                      Decline
                    </Button>
                  </div>
                )}

                {negotiation.actionRequest && (
                  <ActionRequestResponseCard
                    actionRequest={negotiation.actionRequest}
                    currentUserId={currentUserId}
                    canRespond={canRespondContinuation}
                    isResponding={respond.isPending}
                    onRespond={(decision) =>
                      respond.mutate({
                        actionRequestId:
                          negotiation.actionRequest!.id,
                        decision,
                      })
                    }
                  />
                )}
              </div>
            );
          })}
        </div>
      )}

      {disputeItems.length > 0 && (
        <div style={{ marginTop: 12, display: 'grid', gap: 8 }}>
          {disputeItems.map((dispute) => (
            <div
              key={dispute.id}
              style={{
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
                <strong style={{ fontSize: 'var(--text-sm)' }}>
                  Dispute ·{' '}
                  {dispute.origin.replace(/_/g, ' ').toLowerCase()}
                </strong>
                <span style={statusStyle}>
                  {disputeStatusLabel(dispute.status)}
                </span>
              </div>
              <div
                style={{
                  fontSize: 'var(--text-xs)',
                  color: 'var(--color-text-secondary)',
                  marginTop: 4,
                }}
              >
                Opened {formatDateTime(dispute.createdAt)}
              </div>
              <div style={{ fontSize: 'var(--text-sm)', marginTop: 6 }}>
                {dispute.reason}
              </div>
              {dispute.requestedResolution && (
                <div
                  style={{
                    fontSize: 'var(--text-xs)',
                    color: 'var(--color-text-secondary)',
                    marginTop: 4,
                  }}
                >
                  Requested resolution: {dispute.requestedResolution}
                </div>
              )}
              <div style={{ marginTop: 8 }}>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    setSelectedDisputeId((current) =>
                      current === dispute.id ? null : dispute.id
                    )
                  }
                >
                  {selectedDisputeId === dispute.id
                    ? 'Hide details'
                    : 'View details'}
                </Button>
              </div>
              {selectedDisputeId === dispute.id && (
                <div style={detailStyle}>
                  {disputeDetail.data?.id !== dispute.id ? (
                    disputeDetail.isPending
                      ? 'Loading dispute details…'
                      : 'Unable to load dispute details.'
                  ) : (
                    <div style={{ display: 'grid', gap: 4 }}>
                      <div>
                        Hold started:{' '}
                        {formatDateTime(disputeDetail.data.holdStartedAt)}
                      </div>
                      <div>
                        Hold duration:{' '}
                        {disputeDetail.data.holdDurationSeconds} seconds
                      </div>
                      <div>
                        Negotiation count:{' '}
                        {disputeDetail.data.negotiationCount}
                      </div>
                      {disputeDetail.data.resolvedAt && (
                        <div>
                          Resolved:{' '}
                          {formatDateTime(disputeDetail.data.resolvedAt)}
                        </div>
                      )}
                      {disputeDetail.data.closedAt && (
                        <div>
                          Closed:{' '}
                          {formatDateTime(disputeDetail.data.closedAt)}
                        </div>
                      )}
                      <div>
                        Updated:{' '}
                        {formatDateTime(disputeDetail.data.updatedAt)}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
