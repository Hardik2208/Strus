import { Worker } from "bullmq";

import { bullConnection } from "../bull.js";

import {
  JOB_NAMES,
  QUEUE_NAMES,
} from "../queue.constants.js";

import { EventProcessor } from "../../../modules/event/processor/event.processor.js";

import type { NotificationJob } from "../../../modules/event/types/notification.types.js";

/**
 * Creates the legacy BullMQ worker. Workers are started explicitly by worker
 * process entrypoints; importing this module must not connect to Redis.
 */
export function createEventWorker(): Worker<NotificationJob> {
  const worker = new Worker<NotificationJob>(
    QUEUE_NAMES.EVENT,

    async (job) => {
      switch (job.name) {
        case JOB_NAMES.CREATE_EVENT:
          await EventProcessor.process(job.data);
          break;

        default:
          throw new Error(
            `Unknown job: ${job.name}`
          );
      }
    },

    {
      connection: bullConnection,

      concurrency: 5,
    }
  );

  worker.on("ready", () => {
    console.log("✅ Event Worker ready");
  });

  worker.on("completed", (job) => {
    console.log(`✅ Job ${job.id} (${job.name}) completed successfully.`);
  });

  worker.on("failed", (job, error) => {
    console.error(
      `❌ Job ${job?.id} failed`,
      error
    );
  });

  worker.on("error", (error: Error) => {
    console.error(
      "❌ Worker Error",
      error
    );
  });

  return worker;
}
