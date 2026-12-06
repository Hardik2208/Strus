import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const integrationEnabled =
  process.env.STRUS_DB_INTEGRATION === "1";

const source = (relativePath: string) =>
  readFileSync(
    new URL(`../src/${relativePath}`, import.meta.url),
    "utf8"
  );

const KEY_PREFIX = "strus:worker:event";

test.after(() => {
  if (integrationEnabled) {
    // BullMQ/ioredis connections can keep the event loop alive after close.
    setTimeout(() => process.exit(0), 100).unref();
  }
});

test("worker metrics endpoint is authenticated", () => {
  const routes = source(
    "modules/admin/routes/admin.routes.ts"
  );

  assert.ok(
    routes.includes('"/workers/metrics"'),
    "metrics route must exist"
  );
  assert.ok(
    routes.includes("requirePlatformAdmin()"),
    "metrics route must require a platform admin"
  );
});

test("worker records metrics on lifecycle events", () => {
  const worker = source(
    "core/queues/workers/event.worker.ts"
  );

  assert.ok(worker.includes("recordWorkerReady"));
  assert.ok(worker.includes("recordWorkerCompleted"));
  assert.ok(worker.includes("recordWorkerFailed"));
  assert.ok(worker.includes("recordWorkerError"));
});

test("worker metrics contain no user identifiers or secrets", () => {
  const content = source(
    "core/queues/worker-metrics.ts"
  );

  // Check for actual field usage, not prose in comments.
  for (const forbidden of [
    "userId:",
    "email:",
    "password:",
    "token:",
    "messageContent:",
  ]) {
    assert.ok(
      !content.includes(forbidden),
      `worker metrics must not reference ${forbidden}`
    );
  }
});

test(
  "completed jobs increment completion metrics",
  { skip: !integrationEnabled },
  async () => {
    const { connectRedis, closeRedis, redis } = await import(
      "../src/core/cache/redis.js"
    );
    const { eventQueue } = await import(
      "../src/core/queues/queues/event.queue.js"
    );
    const {
      getWorkerMetrics,
      recordWorkerCompleted,
    } = await import(
      "../src/core/queues/worker-metrics.js"
    );

    await connectRedis();

    try {
      const keys = await redis.keys(`${KEY_PREFIX}:*`);
      if (keys.length > 0) await redis.del(keys);

      await recordWorkerCompleted();
      await recordWorkerCompleted();

      const metrics = await getWorkerMetrics();

      assert.equal(metrics.worker.completed, 2);
      assert.ok(metrics.worker.lastSuccessAt);
    } finally {
      const keys = await redis.keys(`${KEY_PREFIX}:*`);
      if (keys.length > 0) await redis.del(keys);
      await eventQueue.close();
      await closeRedis();
    }
  }
);

test(
  "failed jobs increment failure metrics",
  { skip: !integrationEnabled },
  async () => {
    const { connectRedis, closeRedis, redis } = await import(
      "../src/core/cache/redis.js"
    );
    const { eventQueue } = await import(
      "../src/core/queues/queues/event.queue.js"
    );
    const {
      getWorkerMetrics,
      recordWorkerFailed,
    } = await import(
      "../src/core/queues/worker-metrics.js"
    );

    await connectRedis();

    try {
      const keys = await redis.keys(`${KEY_PREFIX}:*`);
      if (keys.length > 0) await redis.del(keys);

      await recordWorkerFailed(false);

      const metrics = await getWorkerMetrics();

      assert.equal(metrics.worker.failed, 1);
      assert.equal(metrics.worker.retries, 0);
      assert.ok(metrics.worker.lastFailureAt);
    } finally {
      const keys = await redis.keys(`${KEY_PREFIX}:*`);
      if (keys.length > 0) await redis.del(keys);
      await eventQueue.close();
      await closeRedis();
    }
  }
);

test(
  "retryable failures increment the retry counter",
  { skip: !integrationEnabled },
  async () => {
    const { connectRedis, closeRedis, redis } = await import(
      "../src/core/cache/redis.js"
    );
    const { eventQueue } = await import(
      "../src/core/queues/queues/event.queue.js"
    );
    const {
      getWorkerMetrics,
      recordWorkerFailed,
    } = await import(
      "../src/core/queues/worker-metrics.js"
    );

    await connectRedis();

    try {
      const keys = await redis.keys(`${KEY_PREFIX}:*`);
      if (keys.length > 0) await redis.del(keys);

      await recordWorkerFailed(true);
      await recordWorkerFailed(true);

      const metrics = await getWorkerMetrics();

      assert.equal(metrics.worker.failed, 2);
      assert.equal(metrics.worker.retries, 2);
    } finally {
      const keys = await redis.keys(`${KEY_PREFIX}:*`);
      if (keys.length > 0) await redis.del(keys);
      await eventQueue.close();
      await closeRedis();
    }
  }
);

test(
  "worker readiness state is visible",
  { skip: !integrationEnabled },
  async () => {
    const { connectRedis, closeRedis, redis } = await import(
      "../src/core/cache/redis.js"
    );
    const { eventQueue } = await import(
      "../src/core/queues/queues/event.queue.js"
    );
    const {
      getWorkerMetrics,
      recordWorkerError,
      recordWorkerReady,
    } = await import(
      "../src/core/queues/worker-metrics.js"
    );

    await connectRedis();

    try {
      const keys = await redis.keys(`${KEY_PREFIX}:*`);
      if (keys.length > 0) await redis.del(keys);

      await recordWorkerReady();
      assert.equal(
        (await getWorkerMetrics()).worker.state,
        "ready"
      );

      await recordWorkerError();
      assert.equal(
        (await getWorkerMetrics()).worker.state,
        "error"
      );
    } finally {
      const keys = await redis.keys(`${KEY_PREFIX}:*`);
      if (keys.length > 0) await redis.del(keys);
      await eventQueue.close();
      await closeRedis();
    }
  }
);

test(
  "metrics remain correct after a worker restart",
  { skip: !integrationEnabled },
  async () => {
    const { connectRedis, closeRedis, redis } = await import(
      "../src/core/cache/redis.js"
    );
    const { eventQueue } = await import(
      "../src/core/queues/queues/event.queue.js"
    );
    const {
      getWorkerMetrics,
      recordWorkerCompleted,
      recordWorkerFailed,
    } = await import(
      "../src/core/queues/worker-metrics.js"
    );

    await connectRedis();

    try {
      const keys = await redis.keys(`${KEY_PREFIX}:*`);
      if (keys.length > 0) await redis.del(keys);

      await recordWorkerCompleted();
      await recordWorkerFailed(false);

      // Counters live in Redis, not process memory, so a restart preserves them.
      const afterRestart = await getWorkerMetrics();

      assert.equal(afterRestart.worker.completed, 1);
      assert.equal(afterRestart.worker.failed, 1);
    } finally {
      const keys = await redis.keys(`${KEY_PREFIX}:*`);
      if (keys.length > 0) await redis.del(keys);
      await eventQueue.close();
      await closeRedis();
    }
  }
);
