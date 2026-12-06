import { redis } from "../cache/redis.js";
import { logger } from "../logger/logger.js";
import { eventQueue } from "./queues/event.queue.js";

/**
 * Worker health metrics.
 *
 * Queue-level counts come from BullMQ (stored in Redis). Process-local state
 * (readiness, last success/failure, retry counters) is written to Redis by the
 * worker so the API process can read it without sharing memory.
 *
 * No user IDs, secrets, or message content are stored. Keys are fixed and
 * low-cardinality.
 */

const KEY_PREFIX = "strus:worker:event";

const KEYS = {
  state: `${KEY_PREFIX}:state`,
  lastSuccessAt: `${KEY_PREFIX}:lastSuccessAt`,
  lastFailureAt: `${KEY_PREFIX}:lastFailureAt`,
  completed: `${KEY_PREFIX}:completed`,
  failed: `${KEY_PREFIX}:failed`,
  retries: `${KEY_PREFIX}:retries`,
} as const;

export type WorkerState = "ready" | "error" | "unknown";

export interface WorkerMetrics {
  queue: {
    waiting: number;
    active: number;
    completed: number;
    failed: number;
    delayed: number;
  };
  worker: {
    state: WorkerState;
    lastSuccessAt: string | null;
    lastFailureAt: string | null;
    completed: number;
    failed: number;
    retries: number;
  };
}

async function safeSet(
  key: string,
  value: string
): Promise<void> {
  try {
    await redis.set(key, value);
  } catch (error) {
    logger.error(
      { err: error, component: "worker-metrics", key },
      "Failed to write worker metric."
    );
  }
}

async function safeIncr(key: string): Promise<void> {
  try {
    await redis.incr(key);
  } catch (error) {
    logger.error(
      { err: error, component: "worker-metrics", key },
      "Failed to increment worker metric."
    );
  }
}

export async function recordWorkerReady(): Promise<void> {
  await safeSet(KEYS.state, "ready");
}

export async function recordWorkerError(): Promise<void> {
  await safeSet(KEYS.state, "error");
}

export async function recordWorkerCompleted(): Promise<void> {
  await Promise.all([
    safeIncr(KEYS.completed),
    safeSet(KEYS.lastSuccessAt, new Date().toISOString()),
  ]);
}

export async function recordWorkerFailed(
  retrying: boolean
): Promise<void> {
  await Promise.all([
    safeIncr(KEYS.failed),
    safeSet(KEYS.lastFailureAt, new Date().toISOString()),
    ...(retrying ? [safeIncr(KEYS.retries)] : []),
  ]);
}

async function safeGet(key: string): Promise<string | null> {
  try {
    return await redis.get(key);
  } catch (error) {
    logger.error(
      { err: error, component: "worker-metrics", key },
      "Failed to read worker metric."
    );
    return null;
  }
}

function toNumber(value: string | null): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function toState(value: string | null): WorkerState {
  return value === "ready" || value === "error"
    ? value
    : "unknown";
}

export async function getWorkerMetrics(): Promise<WorkerMetrics> {
  const [
    counts,
    state,
    lastSuccessAt,
    lastFailureAt,
    completed,
    failed,
    retries,
  ] = await Promise.all([
    eventQueue.getJobCounts(
      "waiting",
      "active",
      "completed",
      "failed",
      "delayed"
    ),
    safeGet(KEYS.state),
    safeGet(KEYS.lastSuccessAt),
    safeGet(KEYS.lastFailureAt),
    safeGet(KEYS.completed),
    safeGet(KEYS.failed),
    safeGet(KEYS.retries),
  ]);

  return {
    queue: {
      waiting: counts.waiting ?? 0,
      active: counts.active ?? 0,
      completed: counts.completed ?? 0,
      failed: counts.failed ?? 0,
      delayed: counts.delayed ?? 0,
    },
    worker: {
      state: toState(state),
      lastSuccessAt,
      lastFailureAt,
      completed: toNumber(completed),
      failed: toNumber(failed),
      retries: toNumber(retries),
    },
  };
}
