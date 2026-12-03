import { apiClient } from '../../../lib/api/api-client';
import type { ApiSuccess } from '../../../lib/api/api-error';
import type {
  BackendDashboardActivitiesResponse,
  DashboardPerspective,
  EventCursor,
  EventListResponse,
  MarkAllReadResponse,
  MarkEventReadResponse,
  UnreadCountResponse,
} from '../types/event.types';
import {
  buildEventListParams,
  mapBackendEventList,
} from '../utils/eventMapping';

class EventService {
  async getEvents(
    perspective: DashboardPerspective,
    cursor?: EventCursor | null,
    limit = 20
  ): Promise<EventListResponse> {
    const response = await apiClient.get<
      unknown,
      ApiSuccess<BackendDashboardActivitiesResponse>
    >(`/events/dashboard/${perspective}`, {
      params: buildEventListParams(cursor, limit),
    });

    return mapBackendEventList(response.data);
  }

  async getUnreadCount(
    perspective: DashboardPerspective
  ): Promise<UnreadCountResponse> {
    const response = await apiClient.get<
      unknown,
      ApiSuccess<UnreadCountResponse>
    >(`/events/dashboard/${perspective}/unread-count`);

    return response.data;
  }

  async markEventRead(eventId: string): Promise<MarkEventReadResponse> {
    const response = await apiClient.patch<
      unknown,
      ApiSuccess<MarkEventReadResponse>
    >(`/events/${encodeURIComponent(eventId)}/read`);

    return response.data;
  }

  async markAllRead(
    perspective: DashboardPerspective
  ): Promise<MarkAllReadResponse> {
    const response = await apiClient.patch<
      unknown,
      ApiSuccess<MarkAllReadResponse>
    >(`/events/dashboard/${perspective}/read-all`);

    return response.data;
  }
}

export const eventService = new EventService();
