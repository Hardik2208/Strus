import { createClient } from "redis";

import { env } from "../config/env.js";

export const redis = createClient({
  url: env.REDIS_URL,
});

// RESP2 subscriber mode makes a node-redis client reject all non-subscription
// commands. Cache reads/writes and PUBLISH must never use this connection.
export const redisSubscriber = redis.duplicate();

redis.on("connect", () => {
  console.log("✅ Redis connected");
});

redis.on("error", (error) => {
  console.error("❌ Redis Error:", error);
});

redisSubscriber.on("connect", () => {
  console.log("✅ Redis subscriber connected");
});

redisSubscriber.on("error", (error) => {
  console.error("❌ Redis Subscriber Error:", error);
});

redisSubscriber.on("reconnecting", () => {
  console.warn("⚠️ Redis subscriber reconnecting...");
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