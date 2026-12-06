/** Static source-wiring regressions for async, Redis and socket isolation. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = (relativePath: string) =>
  readFileSync(
    new URL(`../src/${relativePath}`, import.meta.url),
    "utf8"
  );

test("Redis subscriber is a dedicated connection", () => {
  const redisSource = source("core/cache/redis.ts");

  assert.ok(redisSource.includes("redis.duplicate()"));
  assert.ok(redisSource.includes("connectRedisSubscriber()"));
  assert.ok(redisSource.includes("closeRedis()"));
});

test("socket bridge publishes on the command client and subscribes separately", () => {
  const socketSource = source("core/socket/socket.ts");

  assert.ok(socketSource.includes("await redis.publish("));
  assert.ok(!socketSource.includes("await redis.subscribe("));
  assert.ok(socketSource.includes("await redisSubscriber.subscribe("));
  assert.ok(socketSource.includes("await connectRedisSubscriber()"));
});

test("socket session authorization is rechecked and leave is guarded", () => {
  const socketSource = source("core/socket/socket.ts");

  // BATCH 2 replaced the 60s per-socket poll with an event-driven revocation
  // plus a 5-minute fallback revalidation.
  assert.ok(
    socketSource.includes("SOCKET_SESSION_FALLBACK_RECHECK_MS")
  );
  assert.ok(
    socketSource.includes("setInterval(")
  );
  assert.ok(
    socketSource.includes("clearInterval(fallbackCheck)")
  );
  assert.ok(
    socketSource.includes("Unauthorized conversation leave.")
  );
  assert.ok(
    socketSource.includes(
      "ConversationRepository.findAccessibleConversation("
    )
  );
});

test("health routes distinguish liveness from readiness", () => {
  const health = source("routes/health.routes.ts");
  const app = source("app.ts");

  assert.ok(app.includes('app.use(`${apiPrefix}/health`, healthRoutes)'));
  assert.ok(health.includes('router.get("/live"'));
  assert.ok(health.includes('router.get("/ready"'));
  assert.ok(health.includes('router.get("/"'));
  assert.ok(health.includes("prisma.$queryRaw`SELECT 1`"));
  assert.ok(health.includes("redis.ping()"));
  assert.ok(!health.includes("mailer"));
  assert.ok(!health.includes("cloudinary"));
});

test("implemented read-only controllers are reachable", () => {
  const dashboardRoutes = source(
    "modules/dashboard/routes/client-dashboard.routes.ts"
  );
  const projectRoutes = source(
    "modules/project/routes/project.routes.ts"
  );

  assert.ok(
    dashboardRoutes.includes(
      "ClientDashboardController.getWorkspaces"
    )
  );
  assert.ok(
    projectRoutes.includes(
      "ProjectAuditController.getByProject"
    )
  );
});

test("workspace membership transitions publish durable events", () => {
  // ARCH-02 moved the post-commit publication into the service flow methods.
  const service = source(
    "modules/workspace/services/workspace.service.ts"
  );

  assert.ok(
    service.includes(
      "WorkspacePublisher.publishWorkspaceMemberJoined("
    )
  );
  assert.ok(
    service.includes(
      "WorkspacePublisher.publishWorkspaceMemberRemoved("
    )
  );
  assert.ok(
    service.includes(
      "WorkspacePublisher.publishWorkspaceMemberLeft("
    )
  );
});

test("BullMQ worker is created only by the standalone worker process", () => {
  const queueIndex = source("core/queues/index.ts");
  const eventWorker = source(
    "core/queues/workers/event.worker.ts"
  );
  const outboxWorker = source(
    "core/queues/workers/outbox.worker.ts"
  );
  const server = source("server.ts");

  assert.ok(
    !queueIndex.includes('import "./workers/event.worker.js"')
  );
  assert.ok(
    eventWorker.includes("export function createEventWorker()")
  );
  assert.ok(!outboxWorker.includes('import "./event.worker.js"'));
  assert.ok(
    outboxWorker.includes("eventWorker = createEventWorker()")
  );
  assert.ok(outboxWorker.includes("await eventWorker?.close()"));
  assert.ok(!server.includes("eventWorker"));
  assert.ok(!server.includes("initializeQueues()"));
  assert.ok(server.includes("await closeRedis()"));
});
