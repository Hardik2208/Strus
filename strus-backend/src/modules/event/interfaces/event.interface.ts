import type {
  EventAudience,
  EventResourceType,
  EventType,
} from "../../../generated/prisma/enums.js";

export interface EventCreatedByResponse {
  id: string;

  username: string | null;

  firstName: string;

  lastName: string;

  avatarUrl: string | null;
}

export interface EventResponse {
  id: string;

  type: EventType;

  audience: EventAudience;

  resourceType: EventResourceType;

  resourceId: string;

  title: string;

  description: string;

  metadata: unknown;

  createdAt: Date;

  readAt: Date | null;

  createdBy: EventCreatedByResponse;
}

export interface DashboardActivitiesNextCursor {
  createdAt: Date;

  eventId: string;
}

export interface DashboardActivityResponse {
  activities: EventResponse[];

  nextCursor: DashboardActivitiesNextCursor | null;

  hasMore: boolean;
}

export interface EventUnreadCountResponse {
  count: number;
}

export interface EventReadResponse {
  eventId: string;

  readAt: Date;
}

export interface EventReadAllResponse {
  count: number;
}