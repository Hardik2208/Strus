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
import { SocketEvents } from "../src/core/socket/socket-events.js";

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

      // Subscribe and wait for the subscription to be acknowledged before
      // publishing. Redis subscribe is asynchronous; publishing before the
      // subscriber is ready loses the message and makes the test flaky.
      let resolveReceived: (value: unknown) => void = () => undefined;
      let rejectReceived: (error: Error) => void = () => undefined;

      const received = new Promise<unknown>((resolve, reject) => {
        resolveReceived = resolve;
        rejectReceived = reject;
      });

      const timeout = setTimeout(
        () =>
          rejectReceived(
            new Error("Timed out waiting for socket broadcast.")
          ),
        5000
      );

      // `subscribe` resolves once the server acknowledges the channel, so the
      // publish below cannot race ahead of the subscription.
      await redisSubscriber.subscribe(
        SOCKET_BROADCAST_CHANNEL,
        (message) => {
          clearTimeout(timeout);
          resolveReceived(JSON.parse(message));
        }
      );

      await publishSocketBroadcast({
        room: `user:${marker}`,
        event: SocketEvents.EVENT_NOTIFICATION_CREATED,
        payload: { marker },
      });

      const broadcast = (await received) as {
        room: string;
        event: string;
        payload: { marker: string };
      };

      assert.equal(broadcast.room, `user:${marker}`);
      assert.equal(
        broadcast.event,
        SocketEvents.EVENT_NOTIFICATION_CREATED
      );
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
