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

      const received = new Promise<unknown>(
        (resolve, reject) => {
          const timeout = setTimeout(
            () =>
              reject(
                new Error(
                  "Timed out waiting for a user disconnect broadcast."
                )
              ),
            5000
          );

          void redisSubscriber.subscribe(
            SOCKET_USER_DISCONNECT_CHANNEL,
            (message) => {
              clearTimeout(timeout);
              resolve(JSON.parse(message));
            }
          );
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
