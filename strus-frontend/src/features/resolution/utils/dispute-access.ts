import type {
  CreateDisputePayload,
  DisputeListResponse,
  DisputeStatus,
  DisputeView,
} from '../types/dispute.types';

const DISPUTE_STATUS_LABELS: Record<DisputeStatus, string> = {
  OPEN: 'Open',
  UNDER_REVIEW: 'Under review',
  RESOLUTION_PROPOSED: 'Resolution proposed',
  CLOSED: 'Closed',
};

/**
 * The backend currently returns a paginated object. Keep the defensive array
 * fallbacks used elsewhere in the resolution panel while exposing one typed
 * list to the UI.
 */
export function normalizeDisputeList(data: unknown): DisputeView[] {
  if (Array.isArray(data)) {
    return data as DisputeView[];
  }

  if (data && typeof data === 'object') {
    const response = data as Partial<DisputeListResponse> & {
      items?: unknown;
    };

    if (Array.isArray(response.disputes)) {
      return response.disputes;
    }

    if (Array.isArray(response.items)) {
      return response.items as DisputeView[];
    }
  }

  return [];
}

/**
 * Escalation is client-only. The backend enforces one dispute per milestone,
 * so the creation control also disappears once a dispute already exists.
 * Negotiation eligibility is deliberately not reused here.
 */
export function canCreateDispute(
  isCreator: boolean,
  disputes: DisputeView[] | null | undefined
): boolean {
  return isCreator && (disputes?.length ?? 0) === 0;
}

export function validateDisputeDraft(
  input: CreateDisputePayload
): string[] {
  const errors: string[] = [];
  const reason = input.reason.trim();
  const requestedResolution = input.requestedResolution?.trim() ?? '';

  if (reason.length < 10) {
    errors.push('Explain the dispute in at least 10 characters.');
  } else if (reason.length > 2000) {
    errors.push('The dispute explanation is too long.');
  }

  if (requestedResolution.length > 2000) {
    errors.push('The requested resolution is too long.');
  }

  return errors;
}

export function disputeStatusLabel(status: DisputeStatus | string): string {
  return DISPUTE_STATUS_LABELS[status as DisputeStatus] ?? status;
}
