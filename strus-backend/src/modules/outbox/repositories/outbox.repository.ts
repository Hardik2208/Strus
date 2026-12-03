import { prisma } from "../../../core/database/prisma.js";
import { logger } from "../../../core/logger/index.js";
import type { Prisma } from "../../../generated/prisma/client.js";
import {
  OutboxMessageKind,
  OutboxMessageStatus,
} from "../../../generated/prisma/enums.js";

export interface ClaimedOutboxMessage {
  id: string;
  kind: OutboxMessageKind;
  aggregateType: string;
  aggregateId: string;
  payload: Prisma.JsonValue;
  attempts: number;
  maxAttempts: number;
}

export interface EnqueueOutboxMessageInput {
  dedupeKey: string;
  kind: OutboxMessageKind;
  aggregateType: string;
  aggregateId: string;
  payload: Prisma.InputJsonValue;
  availableAt?: Date;
  maxAttempts?: number;
}

type DbClient = Prisma.TransactionClient | typeof prisma;

let cachedOutboxSchemaAvailable: boolean | null = null;
let outboxSchemaCheck: Promise<boolean> | null = null;
let missingSchemaWarned = false;

/** Returns whether the outbox tables exist in the connected database. */
export async function isOutboxSchemaAvailable(): Promise<boolean> {
  if (cachedOutboxSchemaAvailable !== null) {
    return cachedOutboxSchemaAvailable;
  }

  if (!outboxSchemaCheck) {
    outboxSchemaCheck = prisma.$queryRaw<
      Array<{ table_name: string }>
    >`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = current_schema()
        AND table_name = 'outbox_messages'
    `
      .then((rows) => {
        cachedOutboxSchemaAvailable = rows.length > 0;
        return cachedOutboxSchemaAvailable;
      })
      .catch(() => {
        cachedOutboxSchemaAvailable = false;
        return false;
      })
      .finally(() => {
        outboxSchemaCheck = null;
      });
  }

  return outboxSchemaCheck;
}

function warnMissingOutboxSchema(): void {
  if (missingSchemaWarned) {
    return;
  }

  missingSchemaWarned = true;
  logger.warn(
    "Outbox schema is missing; durable event processing is disabled until migrations are applied."
  );
}

/**
 * Writes an outbox row with a stable dedupe key. A replayed enqueue is a
 * no-op, which lets callers safely retry the producing operation.
 *
 * When the outbox schema has not been adopted yet, enqueue is skipped rather
 * than failing the business request. Callers degrade to no notification
 * instead of returning a 500 after the domain write has committed.
 */
export async function enqueueOutboxMessage(
  client: DbClient,
  input: EnqueueOutboxMessageInput
): Promise<void> {
  if (!(await isOutboxSchemaAvailable())) {
    warnMissingOutboxSchema();
    return;
  }

  await client.outboxMessage.upsert({
    where: {
      dedupeKey: input.dedupeKey,
    },
    create: {
      dedupeKey: input.dedupeKey,
      kind: input.kind,
      aggregateType: input.aggregateType,
      aggregateId: input.aggregateId,
      payload: input.payload,
      status: OutboxMessageStatus.PENDING,
      attempts: 0,
      maxAttempts: input.maxAttempts ?? 8,
      nextAttemptAt:
        input.availableAt ?? new Date(),
    },
    update: {},
  });
}

/**
 * Atomically claims a bounded batch of due messages. Stale PROCESSING rows are
 * reclaimed so a worker crash cannot strand durable work forever.
 */
export async function claimOutboxBatch(
  limit: number,
  workerId: string
): Promise<ClaimedOutboxMessage[]> {
  return prisma.$queryRaw<ClaimedOutboxMessage[]>`
    WITH claimed AS (
      SELECT "id"
      FROM "outbox_messages"
      WHERE (
          "status" = 'PENDING'::"OutboxMessageStatus"
          OR (
            "status" = 'FAILED'::"OutboxMessageStatus"
            AND "next_attempt_at" <= NOW()
          )
          OR (
            "status" = 'PROCESSING'::"OutboxMessageStatus"
            AND "locked_at" < NOW() - INTERVAL '5 minutes'
          )
        )
        AND "next_attempt_at" <= NOW()
      ORDER BY "next_attempt_at" ASC, "created_at" ASC
      LIMIT ${limit}
      FOR UPDATE SKIP LOCKED
    )
    UPDATE "outbox_messages" AS o
    SET
      "status" = 'PROCESSING'::"OutboxMessageStatus",
      "attempts" = o."attempts" + 1,
      "locked_at" = NOW(),
      "lockedBy" = ${workerId}
    FROM claimed
    WHERE o."id" = claimed."id"
    RETURNING
      o."id" AS "id",
      o."kind" AS "kind",
      o."aggregateType" AS "aggregateType",
      o."aggregateId" AS "aggregateId",
      o."payload" AS "payload",
      o."attempts" AS "attempts",
      o."maxAttempts" AS "maxAttempts"
  `;
}

export async function markOutboxCompleted(
  id: string
): Promise<void> {
  await prisma.outboxMessage.update({
    where: { id },
    data: {
      status: OutboxMessageStatus.COMPLETED,
      processedAt: new Date(),
      lockedAt: null,
      lockedBy: null,
      lastError: null,
    },
  });
}

export async function markOutboxFailed(
  id: string,
  attempts: number,
  maxAttempts: number,
  error: unknown,
  retryAt: Date
): Promise<void> {
  const terminal = attempts >= maxAttempts;

  await prisma.outboxMessage.update({
    where: { id },
    data: {
      status: terminal
        ? OutboxMessageStatus.DEAD
        : OutboxMessageStatus.FAILED,
      nextAttemptAt: retryAt,
      lockedAt: null,
      lockedBy: null,
      lastError:
        error instanceof Error
          ? `${error.name}: ${error.message}`.slice(0, 4000)
          : String(error).slice(0, 4000),
    },
  });
}

export function computeRetryDelaySeconds(
  attempts: number
): number {
  return Math.min(
    15 * 2 ** Math.max(0, attempts - 1),
    900
  );
}
