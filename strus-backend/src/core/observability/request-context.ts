import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Per-request observability context.
 *
 * Tracks lightweight aggregate timings for database and Redis operations so
 * the request logger can emit them without per-query log lines. The context
 * is propagated through async boundaries by AsyncLocalStorage.
 *
 * Overhead is a single `performance.now()` pair per operation plus a map
 * lookup. No query text, parameters, or results are captured.
 */
export interface RequestContext {
  requestId: string;

  dbQueryCount: number;

  dbDurationMs: number;

  redisOpCount: number;

  redisDurationMs: number;
}

const storage = new AsyncLocalStorage<RequestContext>();

export function createRequestContext(
  requestId: string
): RequestContext {
  return {
    requestId,
    dbQueryCount: 0,
    dbDurationMs: 0,
    redisOpCount: 0,
    redisDurationMs: 0,
  };
}

export function runWithRequestContext<T>(
  context: RequestContext,
  fn: () => T
): T {
  return storage.run(context, fn);
}

export function getRequestContext():
  | RequestContext
  | undefined {
  return storage.getStore();
}

export function recordDbQuery(
  durationMs: number
): void {
  const context = storage.getStore();

  if (!context) {
    return;
  }

  context.dbQueryCount += 1;
  context.dbDurationMs += durationMs;
}

export function recordRedisOp(
  durationMs: number
): void {
  const context = storage.getStore();

  if (!context) {
    return;
  }

  context.redisOpCount += 1;
  context.redisDurationMs += durationMs;
}

/**
 * Measures an async operation and records its duration in the current
 * request context. Returns the operation result unchanged.
 */
export async function measureDb<T>(
  operation: () => Promise<T>
): Promise<T> {
  const start = performance.now();

  try {
    return await operation();
  } finally {
    recordDbQuery(performance.now() - start);
  }
}

export async function measureRedis<T>(
  operation: () => Promise<T>
): Promise<T> {
  const start = performance.now();

  try {
    return await operation();
  } finally {
    recordRedisOp(performance.now() - start);
  }
}
