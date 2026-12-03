import { EventType } from "../../../generated/prisma/enums.js";

/**
 * Event types with an implemented email template. Other types intentionally
 * produce dashboard/socket notifications only.
 */
export const EMAIL_EVENT_TYPES = new Set<EventType>([
  EventType.PROJECT_ACTIVATED,
  EventType.SUBMISSION_UNDER_REVIEW,
  EventType.PROJECT_COMPLETED,
  EventType.NEGOTIATION_CREATED,
  EventType.NEGOTIATION_ACCEPTED,
  EventType.NEGOTIATION_DECLINED,
  EventType.NEGOTIATION_EXPIRED,
  EventType.DISPUTE_CREATED,
  EventType.DISPUTE_RESOLUTION_PROPOSED,
  EventType.DISPUTE_RESOLVED,
  EventType.DISPUTE_CLOSED,
]);

export function hasEmailTemplate(
  type: EventType
): boolean {
  return EMAIL_EVENT_TYPES.has(type);
}
