import { hostname } from "node:os";

import type { Prisma } from "../../../generated/prisma/client.js";
import {
  ActionRequestStatus,
  OutboxMessageKind,
} from "../../../generated/prisma/enums.js";

import { prisma } from "../../../core/database/prisma.js";
import { logger } from "../../../core/logger/index.js";

import { EventProcessor } from "../../event/processor/event.processor.js";
import type {
  NotificationJob,
} from "../../event/types/notification.types.js";
import {
  NegotiationContinuationService,
} from "../../action-request/services/negotiation-continuation.service.js";

import {
  claimOutboxBatch,
  computeRetryDelaySeconds,
  isOutboxSchemaAvailable,
  markOutboxCompleted,
  markOutboxFailed,
} from "../repositories/outbox.repository.js";

function parsePayload(
  payload: Prisma.JsonValue
): Record<string, unknown> {
  if (
    payload === null ||
    typeof payload !== "object" ||
    Array.isArray(payload)
  ) {
    throw new Error(
      "Outbox message payload is not an object."
    );
  }

  return payload as Record<string, unknown>;
}

/**
 * Durable outbox poller. It claims work with SKIP LOCKED, processes it
 * at-least-once, and records retry/dead-letter state in Postgres.
 */
export class OutboxDispatcherService {
  private static timer: NodeJS.Timeout | null = null;
  private static currentTick: Promise<void> | null = null;
  private static stopped = true;
  private static schemaCheckStarted = false;

  private static get workerId(): string {
    return `${hostname()}:${process.pid}`;
  }

  static start(intervalMs = 1500): void {
    if (this.timer || this.schemaCheckStarted) {
      return;
    }

    this.stopped = false;
    this.schemaCheckStarted = true;

    void this.startWhenReady(intervalMs);
  }

  private static async startWhenReady(
    intervalMs: number
  ): Promise<void> {
    try {
      if (!(await isOutboxSchemaAvailable()) || this.stopped) {
        if (!this.stopped) {
          logger.warn(
            "Durable outbox dispatcher not started because outbox schema is missing."
          );
        }
        return;
      }
    } catch (error) {
      logger.error(
        { err: error },
        "Could not verify outbox schema."
      );
      return;
    }

    if (this.stopped || this.timer) {
      return;
    }

    this.timer = setInterval(() => {
      void this.tick();
    }, intervalMs);

    this.timer.unref?.();

    logger.info(
      { intervalMs },
      "Durable outbox dispatcher started."
    );

    void this.tick();
  }

  static async stop(): Promise<void> {
    this.stopped = true;
    this.schemaCheckStarted = false;

    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }

    if (this.currentTick) {
      await this.currentTick;
    }

    logger.info(
      "Durable outbox dispatcher stopped."
    );
  }

  static async tick(
    batchSize = 25
  ): Promise<void> {
    if (this.currentTick) {
      return this.currentTick;
    }

    const tick = this.processBatch(batchSize);

    this.currentTick = tick;

    try {
      await tick;
    } finally {
      this.currentTick = null;
    }
  }

  private static async processBatch(
    batchSize: number
  ): Promise<void> {
    if (this.stopped) {
      return;
    }

    let messages;

    try {
      messages = await claimOutboxBatch(
        batchSize,
        this.workerId
      );
    } catch (error) {
      logger.error(
        { err: error },
        "Failed to claim outbox batch."
      );
      return;
    }

    for (const message of messages) {
      if (this.stopped) {
        return;
      }

      try {
        await this.processMessage(message);

        await markOutboxCompleted(message.id);
      } catch (error) {
        // claimOutboxBatch already incremented and returned attempts.
        const attempts = message.attempts;

        const retryAt = new Date(
          Date.now() +
            computeRetryDelaySeconds(attempts) *
              1000
        );

        await markOutboxFailed(
          message.id,
          attempts,
          message.maxAttempts,
          error,
          retryAt
        );

        logger.error(
          {
            err: error,
            outboxMessageId: message.id,
            kind: message.kind,
            attempts,
          },
          "Outbox message processing failed."
        );
      }
    }
  }

  private static async processMessage(
    message: Awaited<
      ReturnType<typeof claimOutboxBatch>
    >[number]
  ): Promise<void> {
    const payload = parsePayload(
      message.payload
    );

    if (
      message.kind ===
      OutboxMessageKind.EVENT_NOTIFICATION
    ) {
      const job = payload.job as
        | NotificationJob
        | undefined;

      if (!job?.type || !job.payload) {
        throw new Error(
          "Event outbox payload is missing its notification job."
        );
      }

      await EventProcessor.process(job);
      return;
    }

    if (
      message.kind ===
      OutboxMessageKind.ACTION_REQUEST_DOMAIN_OUTCOME
    ) {
      const actionRequestId =
        payload.actionRequestId;

      if (
        typeof actionRequestId !== "string"
      ) {
        throw new Error(
          "Domain outcome payload is missing actionRequestId."
        );
      }

      const actionRequest =
        await prisma.actionRequest.findUnique({
          where: {
            id: actionRequestId,
          },
          include: {
            participants: true,
          },
        });

      if (!actionRequest) {
        throw new Error(
          "Action request for domain outcome was not found."
        );
      }

      if (
        actionRequest.status !==
        ActionRequestStatus.COMPLETED
      ) {
        return;
      }

      await NegotiationContinuationService
        .applyCompletedRequest(actionRequest);

      return;
    }

    throw new Error(
      `Unsupported outbox message kind: ${message.kind}`
    );
  }
}
