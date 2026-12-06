/**
 * Readiness evaluation.
 *
 * Liveness answers "is the process alive?". Readiness answers "can this
 * process safely receive traffic?" — which requires the dependencies the
 * application needs to serve requests.
 *
 * The evaluation is pure and dependency-injected so it can be tested without
 * a live PostgreSQL or Redis instance.
 */

export type DependencyState = "up" | "down";

export interface ReadinessChecks {
  database: DependencyState;
  redis: DependencyState;
}

export interface ReadinessResult {
  ready: boolean;
  status: "ready" | "not_ready";
  checks: ReadinessChecks;
}

export const DEFAULT_READINESS_TIMEOUT_MS = 2000;

export async function withTimeout<T>(
  operation: Promise<T>,
  timeoutMs: number
): Promise<T> {
  let timeout: NodeJS.Timeout | undefined;

  try {
    return await Promise.race([
      operation,
      new Promise<T>((_, reject) => {
        timeout = setTimeout(
          () =>
            reject(
              new Error(
                "Readiness dependency timed out."
              )
            ),
          timeoutMs
        );
      }),
    ]);
  } finally {
    if (timeout) {
      clearTimeout(timeout);
    }
  }
}

export interface ReadinessDependencies {
  checkDatabase: () => Promise<unknown>;
  checkRedis: () => Promise<unknown>;
  timeoutMs?: number;
}

/**
 * Runs both dependency checks concurrently with a short timeout. A rejected
 * or timed-out check marks that dependency "down". No error details are
 * returned, so connection strings and internal errors never leak.
 */
export async function checkReadiness(
  dependencies: ReadinessDependencies
): Promise<ReadinessResult> {
  const timeoutMs =
    dependencies.timeoutMs ??
    DEFAULT_READINESS_TIMEOUT_MS;

  const [database, redisResult] =
    await Promise.allSettled([
      withTimeout(
        dependencies.checkDatabase(),
        timeoutMs
      ),
      withTimeout(
        dependencies.checkRedis(),
        timeoutMs
      ),
    ]);

  const checks: ReadinessChecks = {
    database:
      database.status === "fulfilled"
        ? "up"
        : "down",
    redis:
      redisResult.status === "fulfilled"
        ? "up"
        : "down",
  };

  const ready =
    checks.database === "up" &&
    checks.redis === "up";

  return {
    ready,
    status: ready ? "ready" : "not_ready",
    checks,
  };
}
