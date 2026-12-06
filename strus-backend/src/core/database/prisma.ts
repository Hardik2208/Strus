import { PrismaClient } from "../../generated/prisma/client.js";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

import { env } from "../config/env.js";
import { logger } from "../logger/logger.js";
import { recordDbQuery } from "../observability/request-context.js";

/**
 * Connection pool sizing rationale.
 *
 * PostgreSQL default max_connections is typically 100. We reserve capacity
 * for migrations, administrative tooling, monitoring, and other database
 * clients so the application pool never starves the system.
 *
 * Calculation (per backend instance):
 *   - PostgreSQL max_connections:          100
 *   - Reserved for migrations/admin/etc.:   20
 *   - Available to application pool:         80
 *   - Per-instance max (single instance):   ~20-30 (headroom for bursts)
 *   - Per-instance max (multiple instances): 80 / instanceCount
 *
 * The runtime pool max should be set via DATABASE_POOL_MAX (default 20).
 * If running multiple API instances, divide the available budget accordingly
 * and set DATABASE_POOL_MAX per instance.
 *
 * Environment variables:
 *   DATABASE_POOL_MAX        - Maximum connections (default: 20)
 *   DATABASE_POOL_MIN        - Minimum idle connections (default: 5)
 *   DATABASE_POOL_IDLE_TIMEOUT - ms before idle connection closes (default: 30000)
 *   DATABASE_POOL_CONNECTION_TIMEOUT - ms to wait for a connection (default: 5000)
 */

const poolMax =
  parseInt(
    process.env.DATABASE_POOL_MAX ?? "20",
    10
  ) || 20;

const poolMin =
  parseInt(
    process.env.DATABASE_POOL_MIN ?? "5",
    10
  ) || 5;

const poolIdleTimeoutMs =
  parseInt(
    process.env.DATABASE_POOL_IDLE_TIMEOUT ?? "30000",
    10
  ) || 30000;

const poolConnectionTimeoutMs =
  parseInt(
    process.env.DATABASE_POOL_CONNECTION_TIMEOUT ?? "5000",
    10
  ) || 5000;

const pool = new Pool({
  connectionString: env.DATABASE_URL,

  max: poolMax,

  min: poolMin,

  idleTimeoutMillis: poolIdleTimeoutMs,

  connectionTimeoutMillis: poolConnectionTimeoutMs,

  // Log connection acquisition warnings to help detect pool exhaustion.
  // Only log in development to avoid production noise.
  log:
    env.NODE_ENV === "development"
      ? (...messages: unknown[]) => {
          const msg = messages.join(" ");
          if (
            msg.includes("connect") ||
            msg.includes("disconnect") ||
            msg.includes("idle")
          ) {
            logger.debug({ msg }, "pg-pool");
          }
        }
      : undefined,
});

pool.on(
  "connect",
  () => {
    logger.debug(
      {},
      "pg-pool: new connection established"
    );
  }
);

pool.on(
  "acquire",
  () => {
    logger.debug(
      {},
      "pg-pool: connection acquired"
    );
  }
);

pool.on(
  "error",
  (err: Error) => {
    logger.error(
      { err },
      "pg-pool: unexpected error"
    );
  }
);

const adapter = new PrismaPg(pool);

const basePrisma = new PrismaClient({
  adapter,
});

/**
 * Query-timing extension.
 *
 * Records the duration of every Prisma operation into the current request
 * context so the request logger can emit aggregate `dbQueryCount` and
 * `dbDurationMs` without per-query log lines. The extension is cast back to
 * the base client type so existing `Prisma.TransactionClient` signatures are
 * unchanged.
 */
const extendedPrisma = basePrisma.$extends({
  query: {
    async $allOperations({ args, query }) {
      const start = performance.now();

      try {
        return await query(args);
      } finally {
        recordDbQuery(performance.now() - start);
      }
    },
  },
});

export const prisma =
  extendedPrisma as unknown as typeof basePrisma;
