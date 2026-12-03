import type {
  AppEvent,
  BackendDashboardActivitiesResponse,
  BackendEventActivity,
  DashboardActivitiesResponse,
  EventCursor,
  EventListResponse,
} from '../types/event.types';

export interface EventListQueryParams {
  limit: number;
  cursor?: string;
}

/**
 * Backend -> frontend activity mapping. The events API uses `description`
 * while the UI contract uses `message`; everything else is passed through.
 */
export function mapBackendEventActivity(activity: BackendEventActivity): AppEvent {
  const { description, metadata, ...rest } = activity;

  return {
    ...rest,
    message: description,
    readAt: activity.readAt ?? null,
    metadata: metadata ?? {},
  };
}

export function mapBackendDashboardActivities(
  response: BackendDashboardActivitiesResponse
): DashboardActivitiesResponse {
  return {
    activities: response.activities.map(mapBackendEventActivity),
    nextCursor: response.nextCursor ?? null,
    hasMore: response.hasMore,
  };
}

export function mapBackendEventList(
  response: BackendDashboardActivitiesResponse
): EventListResponse {
  return {
    data: response.activities.map(mapBackendEventActivity),
    pagination: {
      nextCursor: response.nextCursor ?? null,
      hasMore: response.hasMore,
    },
  };
}

/** The cursor query parameter is a JSON string, not separate fields. */
export function serializeEventCursor(cursor?: EventCursor | null): string | undefined {
  if (!cursor) return undefined;

  return JSON.stringify({
    createdAt: cursor.createdAt,
    eventId: cursor.eventId,
  });
}

export function buildEventListParams(
  cursor?: EventCursor | null,
  limit = 20
): EventListQueryParams {
  const serializedCursor = serializeEventCursor(cursor);

  return {
    limit,
    ...(serializedCursor ? { cursor: serializedCursor } : {}),
  };
}
