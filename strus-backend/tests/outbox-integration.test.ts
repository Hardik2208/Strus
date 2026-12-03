import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";

import { prisma } from "../src/core/database/prisma.js";
import {
  EventAudience,
  EventResourceType,
  EventType,
  NotificationDeliveryChannel,
  OutboxMessageKind,
  OutboxMessageStatus,
} from "../src/generated/prisma/enums.js";
import {
  claimOutboxBatch,
  enqueueOutboxMessage,
  markOutboxCompleted,
  markOutboxFailed,
} from "../src/modules/outbox/repositories/outbox.repository.js";
import { EventService } from "../src/modules/event/services/event.service.js";
import type { CreateEventDto } from "../src/modules/event/dtos/create-event.dto.js";
import { EventProcessor } from "../src/modules/event/processor/event.processor.js";
import {
  OutboxDispatcherService,
} from "../src/modules/outbox/services/outbox-dispatcher.service.js";
import {
  NotificationJobType,
  type NotificationJob,
} from "../src/modules/event/types/notification.types.js";

function replaceStatic<T extends object>(
  target: T,
  key: keyof T,
  replacement: unknown
): () => void {
  const record = target as unknown as Record<
    string,
    unknown
  >;
  const property = key as string;
  const original = record[property];
  record[property] = replacement;

  return () => record[property] = original;
}

const integrationEnabled =
  process.env.STRUS_DB_INTEGRATION === "1";

test(
  "outbox enqueue is idempotent and claims recover from failure and stale locks",
  { skip: !integrationEnabled },
  async () => {
    const dedupeKey =
      `integration-${randomUUID()}`;
    const workerA = `worker-a-${randomUUID()}`;
    const workerB = `worker-b-${randomUUID()}`;

    try {
      await prisma.$transaction(async (tx) => {
        await enqueueOutboxMessage(tx, {
          dedupeKey,
          kind:
            OutboxMessageKind.EVENT_NOTIFICATION,
          aggregateType: "Integration",
          aggregateId: dedupeKey,
          payload: {
            marker: dedupeKey,
          },
        });

        await enqueueOutboxMessage(tx, {
          dedupeKey,
          kind:
            OutboxMessageKind.EVENT_NOTIFICATION,
          aggregateType: "Integration",
          aggregateId: dedupeKey,
          payload: {
            marker: "should-not-overwrite",
          },
        });
      });

      const rows =
        await prisma.outboxMessage.findMany({
          where: {
            dedupeKey,
          },
        });

      assert.equal(rows.length, 1);
      assert.deepEqual(rows[0].payload, {
        marker: dedupeKey,
      });

      const claimed =
        await claimOutboxBatch(100, workerA);
      const message = claimed.find(
        (item) => item.aggregateType === "Integration"
      );

      assert.ok(message);
      assert.equal(message.attempts, 1);

      await markOutboxFailed(
        message.id,
        message.attempts,
        message.maxAttempts,
        new Error("temporary failure"),
        new Date()
      );

      const retried =
        await claimOutboxBatch(100, workerB);
      const retryMessage = retried.find(
        (item) => item.id === message.id
      );

      assert.ok(retryMessage);
      assert.equal(retryMessage.attempts, 2);

      await markOutboxCompleted(retryMessage.id);

      const completed =
        await prisma.outboxMessage.findUniqueOrThrow({
          where: {
            id: retryMessage.id,
          },
        });

      assert.equal(
        completed.status,
        OutboxMessageStatus.COMPLETED
      );
      assert.equal(completed.lockedBy, null);
    } finally {
      await prisma.outboxMessage.deleteMany({
        where: {
          dedupeKey,
        },
      });
    }
  }
);

test(
  "event creation is replay-safe and creates one durable delivery per channel",
  { skip: !integrationEnabled },
  async () => {
    const suffix = randomUUID().replace(/-/g, "").slice(0, 12);
    const creatorEmail = `creator-${suffix}@example.com`;
    const recipientEmail = `recipient-${suffix}@example.com`;
    const resourceId = randomUUID();

    let creatorId = "";
    let recipientId = "";

    try {
      const creator = await prisma.user.create({
        data: {
          email: creatorEmail,
          profile: {
            create: {
              username: `creator_${suffix}`,
              firstName: "Event",
              lastName: "Creator",
              countryCode: "US",
              timezone: "UTC",
            },
          },
        },
      });

      const recipient = await prisma.user.create({
        data: {
          email: recipientEmail,
          profile: {
            create: {
              username: `recipient_${suffix}`,
              firstName: "Event",
              lastName: "Recipient",
              countryCode: "US",
              timezone: "UTC",
            },
          },
        },
      });

      creatorId = creator.id;
      recipientId = recipient.id;

      const dto: CreateEventDto = {
        type: EventType.PROJECT_ACTIVATED,
        audience: EventAudience.BOTH,
        createdById: creatorId,
        resourceType: EventResourceType.PROJECT,
        resourceId,
        title: "Integration event",
        description: "Replay-safe event integration test",
        metadata: {
          integration: true,
        },
        recipientIds: [
          recipientId,
          recipientId,
        ],
      };

      const first = await prisma.$transaction((tx) =>
        EventService.create(tx, dto)
      );
      const second = await prisma.$transaction((tx) =>
        EventService.create(tx, dto)
      );

      assert.equal(first.id, second.id);

      const events = await prisma.event.findMany({
        where: {
          resourceId,
        },
      });

      assert.equal(events.length, 1);

      const recipients =
        await prisma.eventRecipient.findMany({
          where: {
            eventId: first.id,
          },
        });

      assert.equal(recipients.length, 1);
      assert.equal(recipients[0].userId, recipientId);

      const deliveries =
        await prisma.notificationDelivery.findMany({
          where: {
            eventId: first.id,
          },
          orderBy: {
            channel: "asc",
          },
        });

      assert.equal(deliveries.length, 2);
      assert.deepEqual(
        deliveries.map((item) => item.channel).sort(),
        [
          NotificationDeliveryChannel.EMAIL,
          NotificationDeliveryChannel.SOCKET,
        ].sort()
      );
    } finally {
      await prisma.event.deleteMany({
        where: {
          resourceId,
        },
      });

      await prisma.user.deleteMany({
        where: {
          id: {
            in: [creatorId, recipientId].filter(
              Boolean
            ),
          },
        },
      });
    }
  }
);

test(
  "outbox dispatcher records retries and completes recovered work",
  { skip: !integrationEnabled },
  async () => {
    const dedupeKey =
      `dispatcher-${randomUUID()}`;
    const dispatcherState =
      OutboxDispatcherService as unknown as {
        stopped: boolean;
      };
    const previousStopped =
      dispatcherState.stopped;

    let processCalls = 0;

    const restoreProcessor = replaceStatic(
      EventProcessor,
      "process",
      async (_job: NotificationJob) => {
        processCalls += 1;
        if (processCalls === 1) {
          throw new Error(
            "temporary dispatcher failure"
          );
        }
      }
    );

    try {
      await prisma.$transaction((tx) =>
        enqueueOutboxMessage(tx, {
          dedupeKey,
          kind:
            OutboxMessageKind.EVENT_NOTIFICATION,
          aggregateType: "Integration",
          aggregateId: dedupeKey,
          payload: {
            job: {
              type:
                NotificationJobType.WORKSPACE_CREATED,
              payload: {},
            },
          },
        })
      );

      dispatcherState.stopped = false;

      await OutboxDispatcherService.tick(50);

      const afterFailure =
        await prisma.outboxMessage.findUniqueOrThrow({
          where: {
            dedupeKey,
          },
        });

      assert.equal(
        afterFailure.status,
        OutboxMessageStatus.FAILED
      );
      assert.equal(afterFailure.attempts, 1);
      assert.match(
        afterFailure.lastError ?? "",
        /temporary dispatcher failure/
      );

      await prisma.$executeRaw`
        UPDATE "outbox_messages"
        SET "next_attempt_at" = NOW()
        WHERE "dedupeKey" = ${dedupeKey}
      `;

      await OutboxDispatcherService.tick(50);

      const afterRecovery =
        await prisma.outboxMessage.findUniqueOrThrow({
          where: {
            dedupeKey,
          },
        });

      assert.equal(
        afterRecovery.status,
        OutboxMessageStatus.COMPLETED
      );
      assert.equal(afterRecovery.attempts, 2);
      assert.equal(processCalls, 2);
    } finally {
      dispatcherState.stopped = previousStopped;
      restoreProcessor();

      await prisma.outboxMessage.deleteMany({
        where: {
          dedupeKey,
        },
      });
    }
  }
);

test(
  "stale PROCESSING rows are reclaimed by another worker",
  { skip: !integrationEnabled },
  async () => {
    const dedupeKey = `stale-${randomUUID()}`;
    const staleWorker = `crashed-${randomUUID()}`;
    const newWorker = `replacement-${randomUUID()}`;

    try {
      await prisma.$transaction((tx) =>
        enqueueOutboxMessage(tx, {
          dedupeKey,
          kind: OutboxMessageKind.EVENT_NOTIFICATION,
          aggregateType: "Integration",
          aggregateId: dedupeKey,
          payload: { marker: dedupeKey },
        })
      );

      await prisma.$executeRaw`
        UPDATE "outbox_messages"
        SET
          "status" = 'PROCESSING'::"OutboxMessageStatus",
          "locked_at" = NOW() - INTERVAL '10 minutes',
          "lockedBy" = ${staleWorker},
          "next_attempt_at" = NOW()
        WHERE "dedupeKey" = ${dedupeKey}
      `;

      const claimed = await claimOutboxBatch(100, newWorker);
      const message = claimed.find(
        (item) => item.aggregateType === "Integration"
      );

      assert.ok(message);
      assert.equal(message.attempts, 1);

      const stored = await prisma.outboxMessage.findUniqueOrThrow({
        where: { dedupeKey },
      });

      assert.equal(stored.lockedBy, newWorker);
      assert.equal(stored.status, OutboxMessageStatus.PROCESSING);

      await markOutboxCompleted(message.id);
    } finally {
      await prisma.outboxMessage.deleteMany({
        where: { dedupeKey },
      });
    }
  }
);

test(
  "exhausted outbox messages are dead-lettered",
  { skip: !integrationEnabled },
  async () => {
    const dedupeKey = `dead-${randomUUID()}`;

    try {
      await prisma.$transaction((tx) =>
        enqueueOutboxMessage(tx, {
          dedupeKey,
          kind: OutboxMessageKind.EVENT_NOTIFICATION,
          aggregateType: "Integration",
          aggregateId: dedupeKey,
          payload: { marker: dedupeKey },
          maxAttempts: 1,
        })
      );

      const claimed = await claimOutboxBatch(100, `dead-${randomUUID()}`);
      const message = claimed.find(
        (item) => item.aggregateType === "Integration"
      );

      assert.ok(message);
      assert.equal(message.attempts, 1);

      await markOutboxFailed(
        message.id,
        message.attempts,
        message.maxAttempts,
        new Error("permanent failure"),
        new Date()
      );

      const stored = await prisma.outboxMessage.findUniqueOrThrow({
        where: { dedupeKey },
      });

      assert.equal(stored.status, OutboxMessageStatus.DEAD);
      assert.match(stored.lastError ?? "", /permanent failure/);
    } finally {
      await prisma.outboxMessage.deleteMany({
        where: { dedupeKey },
      });
    }
  }
);
