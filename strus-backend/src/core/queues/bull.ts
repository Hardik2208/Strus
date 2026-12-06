import { Redis } from "ioredis";

import { env } from "../config/env.js";
import { logger } from "../logger/logger.js";

export const bullConnection = new Redis(env.REDIS_URL, {
  maxRetriesPerRequest: null,
});

bullConnection.on("connect", () => {
  logger.info(
    { component: "bullmq", operation: "connect" },
    "BullMQ Redis connected"
  );
});

bullConnection.on("error", (error) => {
  logger.error(
    {
      component: "bullmq",
      operation: "error",
      err: error,
    },
    "BullMQ Redis error"
  );
});
