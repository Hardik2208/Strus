import { z } from "zod";

import { SocketEvents } from "./socket-events.js";

const UUID_PATTERN =
  "[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}";

const ROOM_PATTERN = new RegExp(
  `^(?:user|workspace|conversation):${UUID_PATTERN}$`,
  "i"
);

const ALLOWED_EVENTS = new Set<string>(
  Object.values(SocketEvents)
);

export const conversationIdSchema = z.uuid();

export const socketRoomSchema = z
  .string()
  .regex(ROOM_PATTERN);

export const socketBroadcastSchema = z.object({
  room: socketRoomSchema,
  event: z.string().refine(
    (event) => ALLOWED_EVENTS.has(event),
    "Unsupported socket event."
  ),
  payload: z.unknown(),
});

export function parseConversationId(value: unknown): string | null {
  const parsed = conversationIdSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export function parseSocketBroadcast(
  value: unknown
): z.infer<typeof socketBroadcastSchema> | null {
  const parsed = socketBroadcastSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
