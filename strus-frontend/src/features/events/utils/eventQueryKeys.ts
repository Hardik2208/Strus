import type { DashboardPerspective } from '../types/event.types';

/**
 * Query keys are scoped by perspective, authenticated user and page size so
 * client/professional caches can never collide.
 */
export const EVENT_QUERY_KEYS = {
  all: ['events'] as const,
  lists: () => [...EVENT_QUERY_KEYS.all, 'list'] as const,
  listScope: (perspective: DashboardPerspective, userId: string | null) =>
    [...EVENT_QUERY_KEYS.lists(), perspective, userId ?? 'anonymous'] as const,
  list: (
    perspective: DashboardPerspective,
    userId: string | null,
    limit: number
  ) => [...EVENT_QUERY_KEYS.listScope(perspective, userId), limit] as const,
  unread: (perspective: DashboardPerspective, userId: string | null) =>
    [...EVENT_QUERY_KEYS.all, 'unread-count', perspective, userId ?? 'anonymous'] as const,
} as const;
