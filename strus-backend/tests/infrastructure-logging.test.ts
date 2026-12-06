import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const redisPath = fileURLToPath(
  new URL("../src/core/cache/redis.ts", import.meta.url)
);

const bullPath = fileURLToPath(
  new URL("../src/core/queues/bull.ts", import.meta.url)
);

const workerPath = fileURLToPath(
  new URL(
    "../src/core/queues/workers/event.worker.ts",
    import.meta.url
  )
);

function read(path: string): string {
  return readFileSync(path, "utf-8");
}

test("redis.ts uses structured logger, not console", () => {
  const source = read(redisPath);

  assert.ok(
    !source.includes("console.log"),
    "redis.ts must not use console.log"
  );
  assert.ok(
    !source.includes("console.error"),
    "redis.ts must not use console.error"
  );
  assert.ok(
    !source.includes("console.warn"),
    "redis.ts must not use console.warn"
  );

  assert.ok(
    source.includes("logger.info"),
    "redis.ts must use logger.info"
  );
  assert.ok(
    source.includes("logger.error"),
    "redis.ts must use logger.error"
  );
  assert.ok(
    source.includes("logger.warn"),
    "redis.ts must use logger.warn"
  );

  assert.ok(
    source.includes('component: "redis"'),
    "redis.ts must include a component field"
  );
  assert.ok(
    source.includes("operation:"),
    "redis.ts must include an operation field"
  );
});

test("bull.ts uses structured logger, not console", () => {
  const source = read(bullPath);

  assert.ok(
    !source.includes("console.log"),
    "bull.ts must not use console.log"
  );
  assert.ok(
    !source.includes("console.error"),
    "bull.ts must not use console.error"
  );

  assert.ok(
    source.includes("logger.info"),
    "bull.ts must use logger.info"
  );
  assert.ok(
    source.includes("logger.error"),
    "bull.ts must use logger.error"
  );

  assert.ok(
    source.includes('component: "bullmq"'),
    "bull.ts must include a component field"
  );
});

test("event.worker.ts uses structured logger, not console", () => {
  const source = read(workerPath);

  assert.ok(
    !source.includes("console.log"),
    "event.worker.ts must not use console.log"
  );
  assert.ok(
    !source.includes("console.error"),
    "event.worker.ts must not use console.error"
  );

  assert.ok(
    source.includes("logger.info"),
    "event.worker.ts must use logger.info"
  );
  assert.ok(
    source.includes("logger.error"),
    "event.worker.ts must use logger.error"
  );

  assert.ok(
    source.includes('component: "event-worker"'),
    "event.worker.ts must include a component field"
  );

  assert.ok(
    source.includes("jobId"),
    "event.worker.ts must include a jobId field"
  );
  assert.ok(
    source.includes("jobName"),
    "event.worker.ts must include a jobName field"
  );
});

test("infrastructure logs do not include secrets or sensitive payloads", () => {
  for (const path of [redisPath, bullPath, workerPath]) {
    const source = read(path);

    // No credential or token fields should be logged.
    assert.ok(
      !/password/i.test(source),
      `${path} must not log passwords`
    );
    assert.ok(
      !/refreshToken/i.test(source),
      `${path} must not log refresh tokens`
    );
    assert.ok(
      !/accessToken/i.test(source),
      `${path} must not log access tokens`
    );
    assert.ok(
      !/apiSecret/i.test(source),
      `${path} must not log API secrets`
    );
    assert.ok(
      !/signedUrl/i.test(source),
      `${path} must not log signed URLs`
    );
  }
});

test("worker failures remain observable at error level", () => {
  const source = read(workerPath);

  // The failed and error handlers must log at error level.
  assert.ok(
    source.includes('operation: "failed"'),
    "worker must log failed jobs"
  );
  assert.ok(
    source.includes('operation: "error"'),
    "worker must log worker errors"
  );
});
