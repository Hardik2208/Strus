import { z } from "zod";

import {
  EventAudience,
} from "../../../generated/prisma/enums.js";

import type {
  DashboardActivitiesNextCursor,
} from "../interfaces/event.interface.js";

import type {
  EventCursor,
} from "../types/event.types.js";

export const EVENT_DASHBOARD_PERSPECTIVES = [
  "client",
  "professional",
] as const;

export type EventDashboardPerspective =
  (typeof EVENT_DASHBOARD_PERSPECTIVES)[number];

export const EventDashboardPerspectiveSchema = z.enum(
  EVENT_DASHBOARD_PERSPECTIVES
);

const EventCursorSchema = z.object({
  createdAt: z.coerce.date(),

  eventId: z.uuid(),
});

/**
 * Dashboard cursors travel through query strings as JSON so no server-side
 * query parser configuration is required. Accepting an already-parsed object
 * keeps the DTO usable from internal callers and tests.
 */
export function parseEventCursor(
  value: unknown
): EventCursor | undefined {
  if (value === undefined || value === null || value === "") {
    return undefined;
  }

  const parsed =
    typeof value === "string"
      ? JSON.parse(value)
      : value;

  return EventCursorSchema.parse(parsed);
}

export function buildDashboardCursor(
  event: {
    createdAt: Date;
    id: string;
  }
): DashboardActivitiesNextCursor {
  return {
    createdAt: event.createdAt,
    eventId: event.id,
  };
}

/**
 * Recipient audience is the authoritative dashboard scope. A recipient row
 * must never expose an event whose audience does not include the caller's
 * perspective.
 */
export function getAudienceFilter(
  perspective: EventDashboardPerspective
): EventAudience[] {
  return perspective === "client"
    ? [EventAudience.CLIENT, EventAudience.BOTH]
    : [EventAudience.PROFESSIONAL, EventAudience.BOTH];
}

/**
 * A single mark-read mutation does not carry a perspective. The persisted
 * event audience is the authoritative scope for the resulting unread count.
 * BOTH events appear in both feeds, so the client count is used as the stable
 * default; clients can always refetch their active perspective.
 */
export function perspectiveForAudience(
  audience: EventAudience
): EventDashboardPerspective {
  return audience === EventAudience.PROFESSIONAL
    ? "professional"
    : "client";
}
