import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import type { InfiniteData, QueryClient } from '@tanstack/react-query';

import { useAuthStore } from '../../auth/store/auth.store';
import { eventService } from '../services/event.service';
import type {
  DashboardPerspective,
  EventCursor,
  EventListResponse,
  UnreadCountResponse,
} from '../types/event.types';
import {
  isEventUnreadInPages,
  patchAllEventsReadInPages,
  patchEventReadInPages,
  unreadCountAfterRead,
} from '../utils/eventCache';
import { EVENT_QUERY_KEYS } from '../utils/eventQueryKeys';

export { EVENT_QUERY_KEYS } from '../utils/eventQueryKeys';

type EventInfiniteData = InfiniteData<EventListResponse, EventCursor | null>;

function useCurrentUserId(): string | null {
  return useAuthStore((state) => state.user?.id ?? null);
}

function useIsAuthenticated(): boolean {
  return useAuthStore((state) => state.isAuthenticated);
}

export function useEventList(perspective: DashboardPerspective, limit = 20) {
  const userId = useCurrentUserId();
  const isAuthenticated = useIsAuthenticated();

  return useInfiniteQuery({
    queryKey: EVENT_QUERY_KEYS.list(perspective, userId, limit),
    queryFn: ({ pageParam }) => eventService.getEvents(perspective, pageParam, limit),
    initialPageParam: null as EventCursor | null,
    getNextPageParam: (lastPage) => lastPage.pagination.nextCursor ?? undefined,
    enabled: isAuthenticated && Boolean(userId),
  });
}

export function useUnreadCount(perspective: DashboardPerspective) {
  const userId = useCurrentUserId();
  const isAuthenticated = useIsAuthenticated();

  return useQuery({
    queryKey: EVENT_QUERY_KEYS.unread(perspective, userId),
    queryFn: () => eventService.getUnreadCount(perspective),
    enabled: isAuthenticated && Boolean(userId),
  });
}

export function useMarkEventRead(perspective: DashboardPerspective) {
  const queryClient = useQueryClient();
  const userId = useCurrentUserId();
  const scopeKey = EVENT_QUERY_KEYS.listScope(perspective, userId);
  const unreadKey = EVENT_QUERY_KEYS.unread(perspective, userId);

  return useMutation({
    mutationFn: (eventId: string) => eventService.markEventRead(eventId),

    onMutate: async (eventId) => {
      await queryClient.cancelQueries({ queryKey: scopeKey });
      await queryClient.cancelQueries({ queryKey: unreadKey });

      const previousLists = queryClient.getQueriesData<EventInfiniteData>({
        queryKey: scopeKey,
      });
      const previousUnread =
        queryClient.getQueryData<UnreadCountResponse>(unreadKey);
      const wasUnread = previousLists.some(([, data]) =>
        isEventUnreadInPages(data, eventId)
      );
      const optimisticReadAt = new Date().toISOString();

      queryClient.setQueriesData<EventInfiniteData>(
        { queryKey: scopeKey },
        (data) => patchEventReadInPages(data, eventId, optimisticReadAt)
      );

      if (previousUnread) {
        queryClient.setQueryData<UnreadCountResponse>(unreadKey, {
          count: unreadCountAfterRead(previousUnread.count, wasUnread),
        });
      }

      return { previousLists, previousUnread };
    },

    onError: (_error, _eventId, context) => {
      context?.previousLists.forEach(([key, data]) => {
        queryClient.setQueryData(key, data);
      });

      if (context?.previousUnread) {
        queryClient.setQueryData(unreadKey, context.previousUnread);
      }
    },

    onSuccess: (result) => {
      queryClient.setQueriesData<EventInfiniteData>(
        { queryKey: scopeKey },
        (data) => patchEventReadInPages(data, result.eventId, result.readAt)
      );
    },

    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: scopeKey });
      queryClient.invalidateQueries({ queryKey: unreadKey });
      // A socket read notification may be missed; refresh every perspective.
      queryClient.invalidateQueries({ queryKey: EVENT_QUERY_KEYS.all });
    },
  });
}

export function useMarkAllRead(perspective: DashboardPerspective) {
  const queryClient = useQueryClient();
  const userId = useCurrentUserId();
  const scopeKey = EVENT_QUERY_KEYS.listScope(perspective, userId);
  const unreadKey = EVENT_QUERY_KEYS.unread(perspective, userId);

  return useMutation({
    mutationFn: () => eventService.markAllRead(perspective),

    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: scopeKey });
      await queryClient.cancelQueries({ queryKey: unreadKey });

      const previousLists = queryClient.getQueriesData<EventInfiniteData>({
        queryKey: scopeKey,
      });
      const previousUnread =
        queryClient.getQueryData<UnreadCountResponse>(unreadKey);
      const optimisticReadAt = new Date().toISOString();

      queryClient.setQueriesData<EventInfiniteData>(
        { queryKey: scopeKey },
        (data) => patchAllEventsReadInPages(data, optimisticReadAt)
      );
      queryClient.setQueryData<UnreadCountResponse>(unreadKey, { count: 0 });

      return { previousLists, previousUnread };
    },

    onError: (_error, _variables, context) => {
      context?.previousLists.forEach(([key, data]) => {
        queryClient.setQueryData(key, data);
      });

      if (context?.previousUnread) {
        queryClient.setQueryData(unreadKey, context.previousUnread);
      }
    },

    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: scopeKey });
      queryClient.invalidateQueries({ queryKey: unreadKey });
      // A socket read notification may be missed; refresh every perspective.
      queryClient.invalidateQueries({ queryKey: EVENT_QUERY_KEYS.all });
    },
  });
}

/** Used by the dashboard realtime hook after socket events/reconnects. */
export function invalidateDashboardEventQueries(queryClient: QueryClient): void {
  queryClient.invalidateQueries({ queryKey: EVENT_QUERY_KEYS.all });
  queryClient.invalidateQueries({ queryKey: ['dashboard', 'client'] });
  queryClient.invalidateQueries({ queryKey: ['dashboard', 'professional'] });
}
