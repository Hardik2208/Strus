export const DISPUTE_STATUSES = [
  "OPEN",
  "UNDER_REVIEW",
  "RESOLUTION_PROPOSED",
  "CLOSED",
] as const;

export type DisputeStatus = (typeof DISPUTE_STATUSES)[number];

export const DISPUTE_STATUS_LABELS: Record<
  DisputeStatus,
  string
> = {
  OPEN: "Open",
  UNDER_REVIEW: "Under review",
  RESOLUTION_PROPOSED: "Resolution proposed",
  CLOSED: "Closed",
};

export const DISPUTE_ORIGINS = [
  "PRE_SUBMISSION",
  "POST_SUBMISSION",
] as const;

export type DisputeOrigin = (typeof DISPUTE_ORIGINS)[number];

export const DISPUTE_ORIGIN_LABELS: Record<
  DisputeOrigin,
  string
> = {
  PRE_SUBMISSION: "Pre-submission",
  POST_SUBMISSION: "Post-submission",
};

export interface AdminDisputeUserProfile {
  username: string;
  firstName: string;
  lastName: string;
  fullName: string;
}

export interface AdminDisputeUser {
  id: string;
  email: string;
  profile: AdminDisputeUserProfile | null;
}

export interface AdminDisputeProjectSummary {
  id: string;
  title: string;
  status: string;
}

export interface AdminDisputeMilestoneSummary {
  id: string;
  order: number;
  status: string;
  project: AdminDisputeProjectSummary;
}

export interface AdminDisputeListItem {
  id: string;
  milestoneId: string;
  createdById: string;
  status: DisputeStatus;
  origin: DisputeOrigin;
  reason: string;
  requestedResolution: string | null;
  holdStartedAt: string | null;
  resolvedAt: string | null;
  closedAt: string | null;
  negotiationCount: number;
  createdAt: string;
  updatedAt: string;
  createdBy: AdminDisputeUser;
  milestone: AdminDisputeMilestoneSummary;
}

export interface AdminDisputeCounts {
  OPEN: number;
  UNDER_REVIEW: number;
  RESOLUTION_PROPOSED: number;
  CLOSED: number;
  total: number;
}

export interface AdminDisputeListResponse {
  items: AdminDisputeListItem[];
  counts: AdminDisputeCounts;
  nextCursor: string | null;
  hasMore: boolean;
}

export interface AdminDisputeListQuery {
  status?: DisputeStatus;
  origin?: DisputeOrigin;
  q?: string;
  cursor?: string;
  limit?: number;
}

export interface AdminDisputeProfessional {
  id: string;
  role: string;
  userId: string;
  user: AdminDisputeUser;
}

export interface AdminDisputeDetailMilestone
  extends AdminDisputeMilestoneSummary {
  allocatedDays: number;
  extensionDays: number;
  revisionLimit: number;
  revisionCount: number;
  startedAt: string | null;
  submittedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  project: AdminDisputeProjectSummary & {
    createdAt: string;
  };
  professional: AdminDisputeProfessional;
}

export interface AdminDisputeAttachment {
  id: string;
  originalName: string;
  mimeType: string;
  extension: string;
  attachmentType: string;
  size: number;
  uploadedAt: string;
  accessPath: string;
}

export interface AdminDisputeRevisionRequest {
  id: string;
  revisionNumber: number;
  content: string;
  requestedById: string;
  createdAt: string;
}

export interface AdminDisputeSubmission {
  id: string;
  submissionNumber: number;
  content: string | null;
  status: string;
  timing: string;
  submittedAt: string;
  reviewedAt: string | null;
  submittedBy: AdminDisputeUser;
  attachments: AdminDisputeAttachment[];
  revisionRequest: AdminDisputeRevisionRequest | null;
}

export interface AdminDisputeNegotiation {
  id: string;
  negotiationNumber: number;
  proposedSettlement: string;
  proposedPercentage: number;
  proposedAmount: string | null;
  reason: string;
  status: string;
  waitingStatus: string;
  respondedAt: string | null;
  responseDeadline: string;
  createdAt: string;
  updatedAt: string;
  initiatedBy: AdminDisputeUser;
}

export interface AdminDisputeExecutionAudit {
  id: string;
  action: string;
  metadata: Record<string, unknown> | null;
  actorId: string | null;
  createdAt: string;
}

export interface AdminDisputeActionParticipant {
  id: string;
  userId: string;
  decision: string | null;
  status: string;
  respondedAt: string | null;
}

export interface AdminDisputeActionRequest {
  id: string;
  type: string;
  status: string;
  deadline: string;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  participants: AdminDisputeActionParticipant[];
}

export interface AdminDisputeResult {
  id: string;
  decision: string;
  explanation: string;
  resultPublishedAt: string;
  createdAt: string;
  actionRequest: AdminDisputeActionRequest | null;
}

export interface AdminDisputeDetail
  extends Omit<AdminDisputeListItem, "milestone"> {
  milestone: AdminDisputeDetailMilestone;
  submissions: AdminDisputeSubmission[];
  negotiations: AdminDisputeNegotiation[];
  executionAudits: AdminDisputeExecutionAudit[];
  result: AdminDisputeResult | null;
}

export interface AdminDisputeEvidenceUrl {
  url: string;
  originalName: string;
  mimeType: string;
}

export function isDisputeStatus(
  value: string
): value is DisputeStatus {
  return (DISPUTE_STATUSES as readonly string[]).includes(
    value
  );
}

export function isDisputeOrigin(
  value: string
): value is DisputeOrigin {
  return (DISPUTE_ORIGINS as readonly string[]).includes(
    value
  );
}
