import { formatDistanceToNow } from 'date-fns';

/** Returns null when there is nothing to render, otherwise a compact badge. */
export function formatUnreadCount(count: number): string | null {
  if (!Number.isFinite(count) || count <= 0) {
    return null;
  }

  return count > 99 ? '99+' : String(Math.floor(count));
}

/** Returns an empty string for invalid dates instead of throwing/rendering NaN. */
export function formatEventTimestamp(value: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return '';
  }

  return formatDistanceToNow(date, { addSuffix: true });
}
