/**
 * Existing domain behavior: at most two settlement proposals per milestone
 * and seven calendar days for both the professional response and the
 * continuation decision. Kept as named constants so callers and tests share
 * one source of truth without introducing configuration or a migration.
 */
export const MAX_NEGOTIATIONS_PER_MILESTONE = 2;
export const NEGOTIATION_RESPONSE_DAYS = 7;
export const NEGOTIATION_CONTINUATION_DAYS = 7;

export function addCalendarDays(date: Date, days: number): Date {
  const result = new Date(date.getTime());
  result.setDate(result.getDate() + days);
  return result;
}
