import type { AppEvent, EventListResponse } from '../types/event.types';

export interface EventPageData {
  pages: EventListResponse[];
}

function safeTimestamp(value: string): number {
  const timestamp = Date.parse(value);
  return Number.isNaN(timestamp) ? 0 : timestamp;
}

export function dedupeEvents(events: AppEvent[]): AppEvent[] {
  const byId = new Map<string, AppEvent>();

  for (const event of events) {
    if (!byId.has(event.id)) {
      byId.set(event.id, event);
    }
  }

  return Array.from(byId.values());
}

/** Newest first, with event id as a stable tie-breaker. */
export function sortEventsNewestFirst(events: AppEvent[]): AppEvent[] {
  return [...events].sort((left, right) => {
    const byCreatedAt = safeTimestamp(right.createdAt) - safeTimestamp(left.createdAt);
    return byCreatedAt !== 0 ? byCreatedAt : right.id.localeCompare(left.id);
  });
}

export function selectVisibleEvents(pages: EventListResponse[] | undefined): AppEvent[] {
  const events = pages?.flatMap((page) => page.data) ?? [];
  return sortEventsNewestFirst(dedupeEvents(events));
}

export function isEventUnreadInPages<T extends EventPageData>(
  data: T | undefined,
  eventId: string
): boolean {
  if (!data) return false;

  return data.pages.some((page) =>
    page.data.some((event) => event.id === eventId && event.readAt === null)
  );
}

export function patchEventReadInPages<T extends EventPageData>(
  data: T | undefined,
  eventId: string,
  readAt: string
): T | undefined {
  if (!data) return data;

  let changed = false;

  const pages = data.pages.map((page) => {
    let pageChanged = false;

    const events = page.data.map((event) => {
      if (event.id !== eventId || event.readAt === readAt) {
        return event;
      }

      changed = true;
      pageChanged = true;
      return { ...event, readAt };
    });

    return pageChanged ? { ...page, data: events } : page;
  });

  return changed ? ({ ...data, pages } as T) : data;
}

export function patchAllEventsReadInPages<T extends EventPageData>(
  data: T | undefined,
  readAt: string
): T | undefined {
  if (!data) return data;

  let changed = false;

  const pages = data.pages.map((page) => {
    let pageChanged = false;

    const events = page.data.map((event) => {
      if (event.readAt === null) {
        changed = true;
        pageChanged = true;
        return { ...event, readAt };
      }

      return event;
    });

    return pageChanged ? { ...page, data: events } : page;
  });

  return changed ? ({ ...data, pages } as T) : data;
}

export function unreadCountAfterRead(currentCount: number, wasUnread: boolean): number {
  if (!wasUnread) return currentCount;
  return Math.max(0, currentCount - 1);
}
