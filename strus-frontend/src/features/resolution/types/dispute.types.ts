/**
 * Wire contract for the backend Dispute module. Dates arrive from JSON as
 * ISO strings even though the Prisma mapper holds Date instances.
 */
export type DisputeOrigin = 'PRE_SUBMISSION' | 'POST_SUBMISSION';

export type DisputeStatus =
  | 'OPEN'
  | 'UNDER_REVIEW'
  | 'RESOLUTION_PROPOSED'
  | 'CLOSED';

export interface DisputeView {
  id: string;
  milestoneId: string;
  createdById: string;
  origin: DisputeOrigin;
  status: DisputeStatus;
  reason: string;
  requestedResolution: string | null;
  holdStartedAt: string | null;
  holdDurationSeconds: number;
  negotiationCount: number;
  resolvedAt: string | null;
  closedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DisputeListResponse {
  disputes: DisputeView[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/** The milestone is a path parameter and must never be sent in the body. */
export interface CreateDisputePayload {
  reason: string;
  requestedResolution?: string;
}
