export interface NegotiationEligibility {
  eligible: boolean;
  reason: string | null;
  maxNegotiations: number;
  negotiationNumber: number | null;
}

export interface NegotiationActionRequestParticipant {
  userId: string;
  decision?: 'CONTINUE' | 'TERMINATE' | null;
  status: string;
  respondedAt?: string | null;
}

export interface NegotiationActionRequest {
  id: string;
  status: string;
  deadline: string;
  participants: NegotiationActionRequestParticipant[];
}

export interface NegotiationView {
  id: string;
  negotiationNumber?: number;
  status: string;
  assignedProfessionalId?: string | null;
  initiatedById: string;
  proposedPercentage: number;
  proposedAmount?: string | null;
  reason: string;
  actionRequest?: NegotiationActionRequest | null;
}

export function canCreateNegotiation(
  isCreator: boolean,
  eligibility: NegotiationEligibility | null | undefined
): boolean {
  return isCreator && eligibility?.eligible === true;
}

export function canRespondToNegotiation(
  negotiation: NegotiationView | null | undefined,
  currentUserId: string | null
): boolean {
  return Boolean(
    negotiation &&
      currentUserId &&
      negotiation.status === 'PENDING' &&
      negotiation.assignedProfessionalId === currentUserId &&
      negotiation.initiatedById !== currentUserId
  );
}

export function canRespondToActionRequest(
  negotiation: NegotiationView | null | undefined,
  currentUserId: string | null
): boolean {
  const actionRequest = negotiation?.actionRequest;

  const deadline = actionRequest
    ? new Date(actionRequest.deadline).getTime()
    : Number.NaN;

  return Boolean(
    actionRequest &&
      currentUserId &&
      negotiation.status === 'ACCEPTED' &&
      actionRequest.status === 'PENDING' &&
      Number.isFinite(deadline) &&
      deadline > Date.now() &&
      actionRequest.participants.some(
        (participant) =>
          participant.userId === currentUserId &&
          participant.status === 'PENDING'
      )
  );
}

export function validateNegotiationDraft(input: {
  percentage: number;
  amount: string;
  reason: string;
}): string[] {
  const errors: string[] = [];
  const amount = Number(input.amount);

  if (!Number.isInteger(input.percentage) || input.percentage < 0 || input.percentage > 100) {
    errors.push('Proposed percentage must be a whole number between 0 and 100.');
  }

  if (input.percentage === 0 && input.amount.trim() !== '') {
    errors.push('A no-payment negotiation cannot include an amount.');
  }

  if (input.percentage > 0 && (!Number.isFinite(amount) || amount <= 0)) {
    errors.push('Enter a payment amount greater than zero.');
  }

  if (input.reason.trim().length === 0) {
    errors.push('Explain the proposed settlement.');
  } else if (input.reason.trim().length > 5000) {
    errors.push('The settlement explanation is too long.');
  }

  return errors;
}
