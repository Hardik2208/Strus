import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";

import {
  closeRedis,
  connectRedis,
  connectRedisSubscriber,
  redisSubscriber,
} from "../src/core/cache/redis.js";
import {
  publishSocketUserDisconnect,
  SOCKET_USER_DISCONNECT_CHANNEL,
} from "../src/core/socket/socket.js";

const integrationEnabled =
  process.env.STRUS_DB_INTEGRATION === "1";

test(
  "user suspension publishes a validated cross-instance socket disconnect",
  { skip: !integrationEnabled },
  async () => {
    await connectRedis();
    await connectRedisSubscriber();

    try {
      const userId = randomUUID();

      let resolveReceived: (value: unknown) => void = () => undefined;
      let rejectReceived: (error: Error) => void = () => undefined;

      const received = new Promise<unknown>((resolve, reject) => {
        resolveReceived = resolve;
        rejectReceived = reject;
      });

      const timeout = setTimeout(
        () =>
          rejectReceived(
            new Error(
              "Timed out waiting for a user disconnect broadcast."
            )
          ),
        5000
      );

      // Await the subscription acknowledgement so the publish cannot race
      // ahead of the subscriber and lose the message.
      await redisSubscriber.subscribe(
        SOCKET_USER_DISCONNECT_CHANNEL,
        (message) => {
          clearTimeout(timeout);
          resolveReceived(JSON.parse(message));
        }
      );

      await publishSocketUserDisconnect(userId);

      assert.deepEqual(await received, { userId });

      await assert.rejects(
        () => publishSocketUserDisconnect("not-a-uuid"),
        /Invalid user id/
      );

      await redisSubscriber.unsubscribe(
        SOCKET_USER_DISCONNECT_CHANNEL
      );
    } finally {
      await closeRedis();
    }
  }
);
