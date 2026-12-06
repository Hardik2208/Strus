import { Router } from "express";

import { redis } from "../core/cache/redis.js";
import { prisma } from "../core/database/prisma.js";
import {
  checkReadiness,
  DEFAULT_READINESS_TIMEOUT_MS,
} from "../core/health/readiness.js";

const router = Router();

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
  const result = await checkReadiness({
    checkDatabase: () => prisma.$queryRaw`SELECT 1`,
    checkRedis: () => redis.ping(),
    timeoutMs: DEFAULT_READINESS_TIMEOUT_MS,
  });

  res.status(result.ready ? 200 : 503).json({
    status: result.status,
    service: "Strus Backend",
    checks: result.checks,
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  });
});

export default router;
