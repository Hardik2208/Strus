import { randomUUID } from "node:crypto";
import type { JobsOptions } from "bullmq";

import type { Prisma } from "../../../generated/prisma/client.js";
import { prisma } from "../../../core/database/prisma.js";
import {
  OutboxMessageKind,
} from "../../../generated/prisma/enums.js";

import {
  enqueueOutboxMessage,
} from "../../outbox/repositories/outbox.repository.js";

import type {
  NotificationJob,
} from "../types/notification.types.js";

import {
  buildEventJobId,
  isOneShotEventType,
} from "./event-job-dedupe.js";

type DbClient = Prisma.TransactionClient | typeof prisma;

function resolveAggregateId(
  job: NotificationJob
): string {
  const payload = job.payload as unknown as Record<
    string,
    unknown
  >;

  for (const key of [
    "actionRequestId",
    "agreementId",
    "conversationId",
    "disputeId",
    "milestoneId",
    "negotiationId",
    "projectId",
    "submissionId",
    "workspaceId",
    "createdById",
  ]) {
    const value = payload[key];

    if (
      typeof value === "string" &&
      value.length > 0
    ) {
      return value;
    }
  }

  return job.type;
}

function resolveDedupeKey(
  job: NotificationJob,
  options?: JobsOptions
): string {
  if (options?.jobId) {
    return options.jobId;
  }

  if (isOneShotEventType(job.type)) {
    return buildEventJobId(job);
  }

  return `evt_repeat_${randomUUID()}`;
}

/**
 * Durable event enqueue. The row is committed to Postgres before any delivery
 * work starts, so a Redis outage or process restart cannot lose the job.
 */
export async function enqueueEventJob(
  client: DbClient,
  job: NotificationJob,
  options?: JobsOptions
): Promise<void> {
  const dedupeKey =
    resolveDedupeKey(job, options);

  const delayMs = options?.delay ?? 0;

  await enqueueOutboxMessage(client, {
    dedupeKey,
    kind:
      OutboxMessageKind.EVENT_NOTIFICATION,
    aggregateType: job.type,
    aggregateId: resolveAggregateId(job),
    payload: JSON.parse(
      JSON.stringify({ job, options })
    ) as Prisma.InputJsonValue,
    availableAt: new Date(
      Date.now() + delayMs
    ),
    maxAttempts: options?.attempts ?? 8,
  });
}

/** Compatibility chokepoint for post-commit publishers. */
export async function addEventJob(
  job: NotificationJob,
  options?: JobsOptions
): Promise<void> {
  await enqueueEventJob(prisma, job, options);
}
