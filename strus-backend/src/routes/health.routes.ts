import { Router } from "express";

import { redis } from "../core/cache/redis.js";
import { prisma } from "../core/database/prisma.js";

const router = Router();

const READINESS_TIMEOUT_MS = 2000;

async function withTimeout<T>(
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

function liveStatus() {
  return {
    status: "ok",
    service: "Strus Backend",
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  };
}

// Liveness: the process is alive. It must never depend on optional providers
// or on dependencies that can temporarily fail independently.
router.get("/live", (_, res) => {
  res.status(200).json(liveStatus());
});

// Backwards-compatible root for existing orchestration and smoke checks.
// With the router mounted at ${API_PREFIX}/health this serves /api/v1/health.
router.get("/", (_, res) => {
  res.status(200).json(liveStatus());
});

router.get("/health", (_, res) => {
  res.status(200).json(liveStatus());
});

// Readiness: only required runtime dependencies are checked. Optional
// providers (SMTP, Google, Cloudinary) are deliberately excluded.
router.get("/ready", async (_, res) => {
  const [database, redisResult] = await Promise.allSettled([
    withTimeout(
      prisma.$queryRaw`SELECT 1`,
      READINESS_TIMEOUT_MS
    ),
    withTimeout(
      redis.ping(),
      READINESS_TIMEOUT_MS
    ),
  ]);

  const checks = {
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
    checks.database === "up" && checks.redis === "up";

  res.status(ready ? 200 : 503).json({
    status: ready ? "ready" : "not_ready",
    service: "Strus Backend",
    checks,
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  });
});

export default router;
