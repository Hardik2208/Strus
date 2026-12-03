import type { Worker } from "bullmq";

import {
  closeRedis,
  connectRedis,
} from "../../cache/redis.js";
import { logger } from "../../logger/index.js";

import {
  OutboxDispatcherService,
} from "../../../modules/outbox/services/outbox-dispatcher.service.js";

import { createEventWorker } from "./event.worker.js";

import type { NotificationJob } from "../../../modules/event/types/notification.types.js";

let eventWorker: Worker<NotificationJob> | undefined;

async function bootstrap(): Promise<void> {
  await connectRedis();

  eventWorker = createEventWorker();

  OutboxDispatcherService.start();

  logger.info(
    "Durable outbox worker running."
  );

  let shuttingDown = false;

  const shutdown = async () => {
    if (shuttingDown) {
      return;
    }

    shuttingDown = true;

    try {
      await OutboxDispatcherService.stop();
      await eventWorker?.close();
      await closeRedis();
    } catch (error) {
      logger.error(error);
      process.exit(1);
    }

    process.exit(0);
  };

  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

void bootstrap();
