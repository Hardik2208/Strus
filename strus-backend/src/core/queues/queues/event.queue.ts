import { Queue } from "bullmq";

import { bullConnection } from "../bull.js";
import { QUEUE_NAMES } from "../queue.constants.js";

export const eventQueue = new Queue(
  QUEUE_NAMES.EVENT,
  {
    connection: bullConnection,

    defaultJobOptions: {
      attempts: 3,

      backoff: {
        type: "exponential",

        delay: 1000,
      },

      // Retain completed jobs so job-id de-duplication remains effective for
      // the bounded window. Per-job options from the notification publishers
      // apply the same retention explicitly.
      removeOnComplete: {
        age: 24 * 60 * 60,
        count: 5000,
      },

      removeOnFail: false,
    },
  }
);