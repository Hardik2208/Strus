import { Worker } from "bullmq";

import { bullConnection } from "../bull.js";

import {
  JOB_NAMES,
  QUEUE_NAMES,
} from "../queue.constants.js";

import { EventProcessor } from "../../../modules/event/processor/event.processor.js";
import { logger } from "../../logger/logger.js";
import {
  recordWorkerCompleted,
  recordWorkerError,
  recordWorkerFailed,
  recordWorkerReady,
} from "../worker-metrics.js";

import type { NotificationJob } from "../../../modules/event/types/notification.types.js";

/**
 * Legacy BullMQ event worker.
 *
 * The transactional outbox (`OutboxDispatcherService`) is the authoritative
 * delivery mechanism. This worker is retained only to drain any historical
 * jobs that were enqueued before the outbox became authoritative. It is
 * idempotent because `EventProcessor.process` ultimately calls
 * `EventService.create`, which upserts by a stable `sourceKey`.
 *
 * No new jobs should be produced onto this queue. The BullMQ producer
 * (`QueueService.enqueueEvent`) has been removed.
 *
 * Workers are started explicitly by worker process entrypoints; importing
 * this module must not connect to Redis.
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
    logger.info(
      { component: "event-worker", operation: "ready" },
      "Event worker ready"
    );

    void recordWorkerReady();
  });

  worker.on("completed", (job) => {
    logger.info(
      {
        component: "event-worker",
        operation: "completed",
        jobId: job.id,
        jobName: job.name,
      },
      "Event job completed"
    );

    void recordWorkerCompleted();
  });

  worker.on("failed", (job, error) => {
    logger.error(
      {
        component: "event-worker",
        operation: "failed",
        jobId: job?.id,
        jobName: job?.name,
        err: error,
      },
      "Event job failed"
    );

    // A job that has not exhausted its attempts will be retried.
    const retrying = Boolean(
      job &&
        typeof job.attemptsMade === "number" &&
        typeof job.opts?.attempts === "number" &&
        job.attemptsMade < job.opts.attempts
    );

    void recordWorkerFailed(retrying);
  });

  worker.on("error", (error: Error) => {
    logger.error(
      {
        component: "event-worker",
        operation: "error",
        err: error,
      },
      "Event worker error"
    );

    void recordWorkerError();
  });

  return worker;
}
