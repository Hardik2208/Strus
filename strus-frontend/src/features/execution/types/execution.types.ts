export type MilestoneStatus =
  | 'NOT_STARTED'
  | 'IN_PROGRESS'
  | 'SUBMITTED'
  | 'REVISION_REQUESTED'
  | 'REVISION_LIMIT_REACHED'
  | 'NEGOTIATION'
  | 'UNDER_DISPUTE'
  | 'COMPLETED';

export interface MilestoneRequirement {
  id: string;
  milestoneId: string;
  content: string;
  order?: number;
  createdAt?: string;
}

export interface MilestoneDeliverable {
  id: string;
  milestoneId: string;
  content: string;
  isMandatory: boolean;
  order?: number;
  createdAt?: string;
}

export interface MilestoneAcceptanceCriteria {
  id: string;
  milestoneId: string;
  content: string;
  order?: number;
  createdAt?: string;
}

/**
 * Mirrors the backend Prisma milestone row. Prisma Decimal fields are
 * serialised as strings by JSON.stringify, so paymentAllocation accepts
 * both shapes and callers should normalise with Number().
 */
export interface Milestone {
  id: string;
  projectId: string;
  agreementParticipantId: string;
  order: number;
  allocatedDays: number;
  extensionDays?: number;
  /** Backend-computed from startedAt + allocatedDays + extensionDays. */
  effectiveTotalDays?: number;
  effectiveDeadline?: string | null;
  paymentAllocation: number | string;
  revisionLimit: number;
  revisionCount: number;
  status: MilestoneStatus;
  startedAt?: string | null;
  submittedAt?: string | null;
  completedAt?: string | null;
  createdById?: string;
  updatedById?: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
  requirements?: MilestoneRequirement[];
  deliverables?: MilestoneDeliverable[];
  acceptanceCriteria?: MilestoneAcceptanceCriteria[];
}

export interface CreateMilestoneRequirementDto {
  content: string;
}

export interface CreateMilestoneDeliverableDto {
  content: string;
  isMandatory?: boolean;
}

export interface CreateMilestoneAcceptanceCriteriaDto {
  content: string;
}

export interface CreateMilestoneDto {
  allocatedDays: number;
  paymentAllocation: number;
  revisionLimit: number;
  /** Accepted by the DTO but currently ignored by the backend service. */
  dependencies?: number[];
  requirements: CreateMilestoneRequirementDto[];
  deliverables: CreateMilestoneDeliverableDto[];
  acceptanceCriteria: CreateMilestoneAcceptanceCriteriaDto[];
}

export interface ProfessionalExecutionPlanDto {
  agreementParticipantId: string;
  milestones: CreateMilestoneDto[];
}

export interface CreateExecutionPlanDto {
  professionals: ProfessionalExecutionPlanDto[];
}

export interface ExecutionPlanResponse {
  success: boolean;
  message?: string;
  data: Milestone[];
}

export interface ProjectAssetFile {
  id: string;
  originalName: string;
  mimeType: string;
  extension: string;
  size: number;
  uploadedAt: string;
  /** New assets are authenticated; legacy public URLs may persist. */
  deliveryMode?: 'authenticated' | 'public';
}

export interface AssetAccessUrl {
  url: string;
  expiresInSeconds: number;
}

export interface ProjectAssetVisibility {
  id?: string;
  agreementParticipantId: string;
  participantId?: string | null;
  participantName?: string | null;
  participant?: {
    id: string;
    role?: 'CONTRACTOR' | 'PROFESSIONAL';
    user?: {
      id: string;
      profile?: {
        username?: string;
        firstName?: string;
        lastName?: string;
        avatarUrl?: string | null;
      } | null;
    } | null;
  };
}

export interface ProjectAsset {
  id: string;
  projectId: string;
  createdById: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
  fileCount: number;
  files: ProjectAssetFile[];
  visibleToParticipants?: ProjectAssetVisibility[];
  createdBy?: {
    id: string;
    name?: string | null;
  };
}

export type SubmissionStatus =
  | 'SUBMITTED'
  | 'UNDER_REVIEW'
  | 'APPROVED'
  | 'REVISION_REQUESTED'
  | 'REJECTED';

export interface SubmissionAttachment {
  id: string;
  originalName: string;
  mimeType: string;
  extension: string;
  size: number;
  attachmentType?: 'DOCUMENT' | 'IMAGE' | 'VIDEO' | 'ARCHIVE' | 'OTHER';
}

export interface Submission {
  id: string;
  submissionNumber: number;
  content: string | null;
  status: SubmissionStatus;
  timing?: 'ON_TIME' | 'LATE';
  submittedAt: string;
  reviewedAt: string | null;
  createdAt?: string;
  updatedAt?: string;
  attachments: SubmissionAttachment[];
  submittedBy?: { id: string; firstName?: string; lastName?: string; username?: string } | null;
  reviewedBy?: { id: string; firstName?: string; lastName?: string; username?: string } | null;
  revisionRequests?: RevisionRequest[];
}

export interface RevisionRequest {
  id: string;
  submissionId: string;
  milestoneId: string;
  revisionNumber?: number;
  content: string;
  requestedAt: string;
  requestedBy?: {
    id: string;
    firstName?: string;
    lastName?: string;
    username?: string;
  } | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface ExecutionAudit {
  id: string;
  projectId?: string;
  actorId?: string | null;
  milestoneId?: string | null;
  action: string;
  createdAt: string;
  metadata?: Record<string, unknown> | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  actor?: { profile?: { firstName?: string; lastName?: string } | null } | null;
}

export interface MilestoneExtension {
  id: string;
  milestoneId: string;
  daysAdded: number;
  reason: string | null;
  approvedById: string;
  approvedBy?: {
    id: string;
    name?: string | null;
  } | null;
  createdAt: string;
}
