import { createClient } from "redis";

import { env } from "../config/env.js";
import { logger } from "../logger/logger.js";
import { recordRedisOp } from "../observability/request-context.js";

export const redis = createClient({
  url: env.REDIS_URL,
});

/**
 * Aggregate Redis command timing.
 *
 * Wraps the client's public `sendCommand` so every command duration is
 * recorded into the current request context. No command arguments or replies
 * are captured. The subscriber connection is intentionally not instrumented
 * because it is not part of the request path.
 */
const originalSendCommand = redis.sendCommand.bind(redis);

(
  redis as unknown as {
    sendCommand: (
      ...args: unknown[]
    ) => Promise<unknown>;
  }
).sendCommand = async (...args: unknown[]) => {
  const start = performance.now();

  try {
    return await (
      originalSendCommand as unknown as (
        ...a: unknown[]
      ) => Promise<unknown>
    )(...args);
  } finally {
    recordRedisOp(performance.now() - start);
  }
};

// RESP2 subscriber mode makes a node-redis client reject all non-subscription
// commands. Cache reads/writes and PUBLISH must never use this connection.
export const redisSubscriber = redis.duplicate();

redis.on("connect", () => {
  logger.info(
    { component: "redis", operation: "connect" },
    "Redis connected"
  );
});

redis.on("error", (error) => {
  logger.error(
    {
      component: "redis",
      operation: "error",
      err: error,
    },
    "Redis error"
  );
});

redisSubscriber.on("connect", () => {
  logger.info(
    { component: "redis-subscriber", operation: "connect" },
    "Redis subscriber connected"
  );
});

redisSubscriber.on("error", (error) => {
  logger.error(
    {
      component: "redis-subscriber",
      operation: "error",
      err: error,
    },
    "Redis subscriber error"
  );
});

redisSubscriber.on("reconnecting", () => {
  logger.warn(
    { component: "redis-subscriber", operation: "reconnecting" },
    "Redis subscriber reconnecting"
  );
});

export async function connectRedis() {
  if (!redis.isOpen) {
    await redis.connect();
  }
}

export async function connectRedisSubscriber() {
  if (!redisSubscriber.isOpen) {
    await redisSubscriber.connect();
  }
}

export async function closeRedis() {
  if (redis.isOpen) {
    await redis.quit();
  }

  if (redisSubscriber.isOpen) {
    await redisSubscriber.quit();
  }
}
