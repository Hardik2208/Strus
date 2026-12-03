import assert from "node:assert/strict";
import test from "node:test";

import { SocketEvents } from "../src/core/socket/socket-events.js";
import {
  parseConversationId,
  parseSocketBroadcast,
} from "../src/core/socket/socket-validation.js";

const userId = "3032d22f-0a80-4af8-850b-916e396e5ffd";

test("conversation socket payloads must be UUIDs", () => {
  assert.equal(parseConversationId(userId), userId);
  assert.equal(parseConversationId(""), null);
  assert.equal(parseConversationId(42), null);
  assert.equal(
    parseConversationId("conversation:".concat(userId)),
    null
  );
});

test("redis broadcasts only target allowlisted rooms and events", () => {
  const valid = parseSocketBroadcast({
    room: `user:${userId}`,
    event: SocketEvents.EVENT_NOTIFICATION_CREATED,
    payload: { event: { id: userId } },
  });

  assert.ok(valid);
  assert.equal(valid?.room, `user:${userId}`);

  assert.equal(
    parseSocketBroadcast({
      room: "admin:all",
      event: SocketEvents.EVENT_NOTIFICATION_CREATED,
      payload: {},
    }),
    null
  );

  assert.equal(
    parseSocketBroadcast({
      room: `user:${userId}`,
      event: "attacker:event",
      payload: {},
    }),
    null
  );
});
