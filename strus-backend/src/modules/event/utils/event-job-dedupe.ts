import { createHash } from "node:crypto";
import type { JobsOptions } from "bullmq";

import {
  NotificationJobType,
  type NotificationJob,
} from "../types/notification.types.js";

/**
 * Completed notification jobs are retained for this window so that BullMQ's
 * job-id de-duplication can still recognise a replayed event after it has
 * been processed. This is a bounded queue-level guard, not a durable
 * business-level idempotency key (which still requires a schema decision).
 */
export const EVENT_DEDUPE_WINDOW_SECONDS = 24 * 60 * 60;

export const EVENT_JOB_RETENTION: Pick<JobsOptions, "removeOnComplete"> = {
  removeOnComplete: {
    age: EVENT_DEDUPE_WINDOW_SECONDS,
    count: 5000,
  },
};

/**
 * Event types that represent a single, terminal transition for a resource.
 * These are safe to de-duplicate by identity: a second emission of the same
 * job is a replay, not a distinct notification. Repeatable types (UPDATED
 * events and workspace membership changes over time) are intentionally
 * excluded so legitimate repeat notifications are never dropped.
 */
const ONE_SHOT_EVENT_TYPES = new Set<NotificationJobType>([
  NotificationJobType.WORKSPACE_CREATED,
  NotificationJobType.WORKSPACE_DELETED,
  NotificationJobType.WORKSPACE_OWNERSHIP_TRANSFERRED,
  NotificationJobType.PROJECT_CREATED,
  NotificationJobType.PROJECT_ACTIVATED,
  NotificationJobType.PROJECT_COMPLETED,
  NotificationJobType.PROJECT_DELETED,
  NotificationJobType.PROJECT_TRANSFERRED,
  NotificationJobType.AGREEMENT_CREATED,
  NotificationJobType.AGREEMENT_PROFESSIONAL_INVITED,
  NotificationJobType.AGREEMENT_INVITATION_ACCEPTED,
  NotificationJobType.AGREEMENT_INVITATION_DECLINED,
  NotificationJobType.AGREEMENT_INVITATION_WITHDRAWN,
  NotificationJobType.AGREEMENT_PROFESSIONAL_REMOVED,
  NotificationJobType.EXECUTION_PLAN_CREATED,
  NotificationJobType.PROJECT_ASSET_SHARED,
  NotificationJobType.MILESTONE_STARTED,
  NotificationJobType.MILESTONE_COMPLETED,
  NotificationJobType.SUBMISSION_CREATED,
  NotificationJobType.REVISION_REQUESTED,
  NotificationJobType.EXTENSION_GRANTED,
  NotificationJobType.NEGOTIATION_CREATED,
  NotificationJobType.NEGOTIATION_ACCEPTED,
  NotificationJobType.NEGOTIATION_DECLINED,
  NotificationJobType.NEGOTIATION_EXPIRED,
  NotificationJobType.DISPUTE_CREATED,
  NotificationJobType.DISPUTE_RESOLUTION_PROPOSED,
  NotificationJobType.DISPUTE_RESOLVED,
  NotificationJobType.DISPUTE_CLOSED,
  NotificationJobType.ACTION_REQUEST_CREATED,
  NotificationJobType.ACTION_REQUEST_RESPONDED,
  NotificationJobType.ACTION_REQUEST_EXPIRED,
]);

export function isOneShotEventType(type: NotificationJobType): boolean {
  return ONE_SHOT_EVENT_TYPES.has(type);
}

/** Stable serialization: object keys are sorted so field order is irrelevant. */
export function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }

  if (value !== null && typeof value === "object") {
    return Object.keys(value as Record<string, unknown>)
      .sort()
      .reduce<Record<string, unknown>>((result, key) => {
        result[key] = canonicalize((value as Record<string, unknown>)[key]);
        return result;
      }, {});
  }

  return value;
}

/** Deterministic, collision-resistant job id derived from the whole job. */
export function buildEventJobId(job: NotificationJob): string {
  const canonical = JSON.stringify(canonicalize(job));
  return `evt_${createHash("sha256").update(canonical).digest("hex")}`;
}

/** Options used to enqueue a notification job, with bounded de-duplication. */
export function buildEventJobOptions(
  job: NotificationJob,
  options?: JobsOptions
): JobsOptions {
  const merged: JobsOptions = { ...EVENT_JOB_RETENTION, ...options };

  if (!merged.jobId && isOneShotEventType(job.type)) {
    merged.jobId = buildEventJobId(job);
  }

  return merged;
}
