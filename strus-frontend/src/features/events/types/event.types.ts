export type DashboardPerspective = 'client' | 'professional';

export interface EventCursor {
  createdAt: string;
  eventId: string;
}

/**
 * Mirrors the Prisma `EventType` enum in `strus-backend/prisma/schema.prisma`.
 * Values are intentionally not invented here; unknown values are handled by
 * the presentation fallback instead of extending this union.
 */
export const EVENT_TYPES = {
  // Workspace
  WORKSPACE_CREATED: 'WORKSPACE_CREATED',
  WORKSPACE_DELETED: 'WORKSPACE_DELETED',
  WORKSPACE_MEMBER_JOINED: 'WORKSPACE_MEMBER_JOINED',
  WORKSPACE_MEMBER_REMOVED: 'WORKSPACE_MEMBER_REMOVED',
  WORKSPACE_OWNERSHIP_TRANSFERRED: 'WORKSPACE_OWNERSHIP_TRANSFERRED',
  WORKSPACE_MEMBER_LEFT: 'WORKSPACE_MEMBER_LEFT',

  // Agreement
  AGREEMENT_SENT: 'AGREEMENT_SENT',
  AGREEMENT_SIGNED: 'AGREEMENT_SIGNED',
  AGREEMENT_REJECTED: 'AGREEMENT_REJECTED',
  AGREEMENT_CREATED: 'AGREEMENT_CREATED',
  AGREEMENT_UPDATED: 'AGREEMENT_UPDATED',
  AGREEMENT_PROFESSIONAL_INVITED: 'AGREEMENT_PROFESSIONAL_INVITED',
  AGREEMENT_INVITATION_ACCEPTED: 'AGREEMENT_INVITATION_ACCEPTED',
  AGREEMENT_INVITATION_DECLINED: 'AGREEMENT_INVITATION_DECLINED',
  AGREEMENT_INVITATION_WITHDRAWN: 'AGREEMENT_INVITATION_WITHDRAWN',
  AGREEMENT_PROFESSIONAL_REMOVED: 'AGREEMENT_PROFESSIONAL_REMOVED',

  // Project
  PROJECT_CREATED: 'PROJECT_CREATED',
  PROJECT_UPDATED: 'PROJECT_UPDATED',
  PROJECT_ACTIVATED: 'PROJECT_ACTIVATED',
  PROJECT_COMPLETED: 'PROJECT_COMPLETED',
  PROJECT_DELETED: 'PROJECT_DELETED',
  PROJECT_WORKSPACE_TRANSFERRED: 'PROJECT_WORKSPACE_TRANSFERRED',
  PROJECT_CANCELLED: 'PROJECT_CANCELLED',

  // Execution
  EXECUTION_PLAN_CREATED: 'EXECUTION_PLAN_CREATED',
  EXECUTION_PLAN_UPDATED: 'EXECUTION_PLAN_UPDATED',
  MILESTONE_STARTED: 'MILESTONE_STARTED',
  SUBMISSION_UNDER_REVIEW: 'SUBMISSION_UNDER_REVIEW',
  REVISION_REQUESTED: 'REVISION_REQUESTED',
  EXTENSION_GRANTED: 'EXTENSION_GRANTED',
  MILESTONE_COMPLETED: 'MILESTONE_COMPLETED',
  PROJECT_ASSET_SHARED: 'PROJECT_ASSET_SHARED',

  // Negotiation
  NEGOTIATION_CREATED: 'NEGOTIATION_CREATED',
  NEGOTIATION_ACCEPTED: 'NEGOTIATION_ACCEPTED',
  NEGOTIATION_DECLINED: 'NEGOTIATION_DECLINED',
  NEGOTIATION_EXPIRED: 'NEGOTIATION_EXPIRED',

  // Dispute
  DISPUTE_CREATED: 'DISPUTE_CREATED',
  DISPUTE_RESOLUTION_PROPOSED: 'DISPUTE_RESOLUTION_PROPOSED',
  DISPUTE_RESOLVED: 'DISPUTE_RESOLVED',
  DISPUTE_CLOSED: 'DISPUTE_CLOSED',

  // Action request
  ACTION_REQUEST_CREATED: 'ACTION_REQUEST_CREATED',
  ACTION_REQUEST_RESPONDED: 'ACTION_REQUEST_RESPONDED',
  ACTION_REQUEST_EXPIRED: 'ACTION_REQUEST_EXPIRED',
} as const;

export type EventType = (typeof EVENT_TYPES)[keyof typeof EVENT_TYPES];

export type EventAudience = 'CLIENT' | 'PROFESSIONAL' | 'BOTH';

export type EventResourceType =
  | 'WORKSPACE'
  | 'PROJECT'
  | 'AGREEMENT'
  | 'MILESTONE'
  | 'SUBMISSION'
  | 'NEGOTIATION'
  | 'DISPUTE'
  | 'ACTION_REQUEST';

export interface EventCreatedBy {
  id: string;
  username: string | null;
  firstName: string;
  lastName: string;
  avatarUrl: string | null;
}

export interface AppEvent {
  id: string;
  type: EventType;
  title: string;
  message: string;
  createdAt: string;
  readAt: string | null;
  audience: EventAudience;
  resourceType: EventResourceType;
  resourceId: string;
  metadata: Record<string, unknown>;
  createdBy: EventCreatedBy;
}

export interface EventPagination {
  nextCursor: EventCursor | null;
  hasMore: boolean;
}

export interface EventListResponse {
  data: AppEvent[];
  pagination: EventPagination;
}

export interface DashboardActivitiesResponse {
  activities: AppEvent[];
  nextCursor: EventCursor | null;
  hasMore: boolean;
}

/**
 * Backend activity shape before `description` is mapped to the frontend's
 * `message` field.
 */
export interface BackendEventActivity {
  id: string;
  type: EventType;
  title: string;
  description: string;
  audience: EventAudience;
  resourceType: EventResourceType;
  resourceId: string;
  metadata?: Record<string, unknown> | null;
  createdAt: string;
  createdBy: EventCreatedBy;
  readAt: string | null;
}

export interface BackendDashboardActivitiesResponse {
  activities: BackendEventActivity[];
  nextCursor: EventCursor | null;
  hasMore: boolean;
}

export interface UnreadCountResponse {
  count: number;
}

export interface MarkEventReadResponse {
  eventId: string;
  readAt: string;
}

export interface MarkAllReadResponse {
  count: number;
}

export interface EventNotificationCreatedPayload {
  event: AppEvent;
}

export interface EventNotificationReadPayload {
  eventId: string;
  readAt: string;
  count: number;
}
