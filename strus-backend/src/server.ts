import { createServer } from "http";

import app from "./app.js";

import { initializeSocket } from "./core/socket/socket.js";

import { env } from "./core/config/env.js";
import {
  closeRedis,
  connectRedis,
} from "./core/cache/redis.js";
import { logger } from "./core/logger/index.js";

import { EventScheduler } from "./modules/execution/jobs/execution.scheduler.js";
import {
  OutboxDispatcherService,
} from "./modules/outbox/services/outbox-dispatcher.service.js";

async function bootstrap() {
  try {

    // ==================================================
    // Connect Redis
    // ==================================================

    await connectRedis();

    // Workers are started by their own process entrypoints. The API only
    // owns HTTP, sockets, schedulers and the in-process outbox dispatcher.

    // ==================================================
    // Create HTTP Server
    // ==================================================

    const httpServer =
      createServer(app);

    // ==================================================
    // Initialize Socket.IO
    // ==================================================

    initializeSocket(
      httpServer
    );

    // ==================================================
    // Start Centralized Event Scheduler
    // ==================================================

    EventScheduler.start();

    // ==================================================
    // Start Durable Outbox Dispatcher
    // ==================================================

    OutboxDispatcherService.start();

    // ==================================================
    // Start HTTP Server
    // ==================================================

    httpServer.listen(
      env.PORT,
      env.HOST,
      () => {

        logger.info(
          `🚀 ${env.APP_NAME} running at http://${env.HOST}:${env.PORT}`
        );

      }
    );

    // ==================================================
    // Graceful Shutdown
    // ==================================================

    let shuttingDown = false;

    const shutdown = async () => {
      if (shuttingDown) {
        return;
      }

      shuttingDown = true;

      try {
        logger.info(
          "Shutting down..."
        );

        // Stop centralized scheduler and durable dispatcher before draining
        // HTTP connections so no new work is accepted during shutdown.
        EventScheduler.stop();

        await OutboxDispatcherService.stop();

        await new Promise<void>(
          (resolve, reject) => {
            httpServer.close(
              (error) =>
                error ? reject(error) : resolve()
            );
          }
        );

        await closeRedis();
      } catch (error) {
        logger.error(error);
        process.exit(1);
      }

      process.exit(0);
    };

    process.once(
      "SIGINT",
      shutdown
    );

    process.once(
      "SIGTERM",
      shutdown
    );

  } catch (error) {

    logger.error(
      error
    );

    process.exit(1);

  }
}

bootstrap();