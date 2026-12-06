import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

import {
  createRequestContext,
  getRequestContext,
  measureDb,
  measureRedis,
  recordDbQuery,
  recordRedisOp,
  runWithRequestContext,
} from "../src/core/observability/request-context.js";

const source = (relativePath: string) =>
  readFileSync(
    new URL(`../src/${relativePath}`, import.meta.url),
    "utf8"
  );

test("request context initializes counters to zero", () => {
  const context = createRequestContext("req-1");

  assert.equal(context.requestId, "req-1");
  assert.equal(context.dbQueryCount, 0);
  assert.equal(context.dbDurationMs, 0);
  assert.equal(context.redisOpCount, 0);
  assert.equal(context.redisDurationMs, 0);
});

test("request context propagates through async boundaries", async () => {
  const context = createRequestContext("req-async");

  await runWithRequestContext(context, async () => {
    await new Promise((resolve) => setTimeout(resolve, 1));

    assert.equal(getRequestContext()?.requestId, "req-async");
  });
});

test("recordDbQuery accumulates count and duration", () => {
  const context = createRequestContext("req-db");

  runWithRequestContext(context, () => {
    recordDbQuery(5);
    recordDbQuery(7);
  });

  assert.equal(context.dbQueryCount, 2);
  assert.equal(context.dbDurationMs, 12);
});

test("recordRedisOp accumulates count and duration", () => {
  const context = createRequestContext("req-redis");

  runWithRequestContext(context, () => {
    recordRedisOp(3);
    recordRedisOp(4);
  });

  assert.equal(context.redisOpCount, 2);
  assert.equal(context.redisDurationMs, 7);
});

test("measureDb records duration and returns the result", async () => {
  const context = createRequestContext("req-measure-db");

  const result = await runWithRequestContext(context, () =>
    measureDb(async () => {
      await new Promise((resolve) => setTimeout(resolve, 2));
      return "ok";
    })
  );

  assert.equal(result, "ok");
  assert.equal(context.dbQueryCount, 1);
  assert.ok(context.dbDurationMs >= 0);
});

test("measureRedis records duration and returns the result", async () => {
  const context = createRequestContext("req-measure-redis");

  const result = await runWithRequestContext(context, () =>
    measureRedis(async () => {
      await new Promise((resolve) => setTimeout(resolve, 2));
      return 42;
    })
  );

  assert.equal(result, 42);
  assert.equal(context.redisOpCount, 1);
  assert.ok(context.redisDurationMs >= 0);
});

test("recording outside a request context is a safe no-op", () => {
  // No context established.
  recordDbQuery(10);
  recordRedisOp(10);

  assert.equal(getRequestContext(), undefined);
});

test("request logger emits correlation and timing fields", () => {
  const content = source(
    "core/middleware/requestLogger.middleware.ts"
  );

  for (const field of [
    "requestId",
    "method",
    "route",
    "status",
    "durationMs",
    "dbQueryCount",
    "dbDurationMs",
    "redisOpCount",
    "redisDurationMs",
    "errorClass",
    "errorCode",
  ]) {
    assert.ok(
      content.includes(field),
      `request logger must emit ${field}`
    );
  }
});

test("request logger uses the route template, not the raw URL", () => {
  const content = source(
    "core/middleware/requestLogger.middleware.ts"
  );

  assert.ok(
    content.includes("req.route?.path"),
    "request logger must resolve the route template"
  );
});

test("error middleware classifies and correlates errors", () => {
  const content = source(
    "core/middleware/error.middleware.ts"
  );

  assert.ok(
    content.includes("classifyError"),
    "error middleware must classify errors"
  );
  assert.ok(
    content.includes("res.locals.errorClass"),
    "error middleware must expose the error class"
  );
  assert.ok(
    content.includes("res.locals.errorCode"),
    "error middleware must expose the error code"
  );
  assert.ok(
    content.includes("requestIdOf(req)"),
    "error middleware must correlate with the request id"
  );
});

test("request id middleware establishes the observability context", () => {
  const content = source(
    "core/middleware/requestId.middleware.ts"
  );

  assert.ok(
    content.includes("runWithRequestContext"),
    "request id middleware must establish the context"
  );
  assert.ok(
    content.includes("req.requestId"),
    "request id middleware must attach the id to the request"
  );
});

test("logging never includes secrets or sensitive headers", () => {
  const files = [
    "core/middleware/requestLogger.middleware.ts",
    "core/middleware/error.middleware.ts",
    "core/observability/request-context.ts",
  ];

  for (const path of files) {
    const content = source(path);

    for (const secret of [
      "authorization",
      "cookie",
      "password",
      "refreshToken",
      "accessToken",
      "signedUrl",
    ]) {
      assert.ok(
        !content.toLowerCase().includes(secret.toLowerCase()),
        `${path} must not reference ${secret}`
      );
    }
  }
});

test("prisma query timing is recorded via the extension", () => {
  const content = source("core/database/prisma.ts");

  assert.ok(
    content.includes("$allOperations"),
    "prisma must instrument all operations"
  );
  assert.ok(
    content.includes("recordDbQuery"),
    "prisma must record query duration"
  );
});

test("redis command timing is recorded", () => {
  const content = source("core/cache/redis.ts");

  assert.ok(
    content.includes("recordRedisOp"),
    "redis must record command duration"
  );
  assert.ok(
    content.includes("sendCommand"),
    "redis must wrap sendCommand"
  );
});
