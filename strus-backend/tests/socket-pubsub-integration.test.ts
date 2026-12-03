import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";

import {
  closeRedis,
  connectRedis,
  connectRedisSubscriber,
  redis,
  redisSubscriber,
} from "../src/core/cache/redis.js";
import {
  publishSocketBroadcast,
  SOCKET_BROADCAST_CHANNEL,
} from "../src/core/socket/socket.js";

const integrationEnabled =
  process.env.STRUS_DB_INTEGRATION === "1";

test(
  "socket broadcasts cross process boundaries while cache commands still work",
  { skip: !integrationEnabled },
  async () => {
    await connectRedis();
    await connectRedisSubscriber();

    try {
      const marker = randomUUID();

      const received = new Promise<unknown>(
        (resolve, reject) => {
          const timeout = setTimeout(
            () =>
              reject(
                new Error(
                  "Timed out waiting for socket broadcast."
                )
              ),
            5000
          );

          void redisSubscriber.subscribe(
            SOCKET_BROADCAST_CHANNEL,
            (message) => {
              clearTimeout(timeout);
              resolve(JSON.parse(message));
            }
          );
        }
      );

      await publishSocketBroadcast({
        room: `user:${marker}`,
        event: "notification",
        payload: { marker },
      });

      const broadcast = (await received) as {
        room: string;
        event: string;
        payload: { marker: string };
      };

      assert.equal(broadcast.room, `user:${marker}`);
      assert.equal(broadcast.event, "notification");
      assert.equal(broadcast.payload.marker, marker);

      // The subscription must not put the command client into subscriber
      // mode; cache commands issued by the API must keep working.
      await redis.set(`strus:pubsub:${marker}`, "ok");
      assert.equal(
        await redis.get(`strus:pubsub:${marker}`),
        "ok"
      );
    } finally {
      if (redisSubscriber.isOpen) {
        await redisSubscriber.unsubscribe(
          SOCKET_BROADCAST_CHANNEL
        );
      }

      await closeRedis();
    }
  }
);
