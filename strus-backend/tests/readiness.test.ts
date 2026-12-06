import assert from "node:assert/strict";
import test from "node:test";

import {
  checkReadiness,
  withTimeout,
} from "../src/core/health/readiness.js";

const healthy = async () => "ok";

const failing = async () => {
  throw new Error("dependency unavailable");
};

const hanging = () =>
  new Promise((resolve) => setTimeout(resolve, 10_000));

test("readiness is ready when both dependencies are up", async () => {
  const result = await checkReadiness({
    checkDatabase: healthy,
    checkRedis: healthy,
  });

  assert.equal(result.ready, true);
  assert.equal(result.status, "ready");
  assert.deepEqual(result.checks, {
    database: "up",
    redis: "up",
  });
});

test("readiness is not ready when the database is down", async () => {
  const result = await checkReadiness({
    checkDatabase: failing,
    checkRedis: healthy,
  });

  assert.equal(result.ready, false);
  assert.equal(result.status, "not_ready");
  assert.deepEqual(result.checks, {
    database: "down",
    redis: "up",
  });
});

test("readiness is not ready when Redis is down", async () => {
  const result = await checkReadiness({
    checkDatabase: healthy,
    checkRedis: failing,
  });

  assert.equal(result.ready, false);
  assert.equal(result.status, "not_ready");
  assert.deepEqual(result.checks, {
    database: "up",
    redis: "down",
  });
});

test("readiness is not ready when both dependencies are down", async () => {
  const result = await checkReadiness({
    checkDatabase: failing,
    checkRedis: failing,
  });

  assert.equal(result.ready, false);
  assert.deepEqual(result.checks, {
    database: "down",
    redis: "down",
  });
});

test("readiness recovers after a dependency returns", async () => {
  let databaseUp = false;

  const flakyDatabase = async () => {
    if (!databaseUp) {
      throw new Error("database down");
    }
    return "ok";
  };

  const down = await checkReadiness({
    checkDatabase: flakyDatabase,
    checkRedis: healthy,
  });

  assert.equal(down.ready, false);

  databaseUp = true;

  const recovered = await checkReadiness({
    checkDatabase: flakyDatabase,
    checkRedis: healthy,
  });

  assert.equal(recovered.ready, true);
  assert.equal(recovered.checks.database, "up");
});

test("a hanging dependency times out and marks readiness down", async () => {
  const result = await checkReadiness({
    checkDatabase: hanging,
    checkRedis: healthy,
    timeoutMs: 20,
  });

  assert.equal(result.ready, false);
  assert.equal(result.checks.database, "down");
  assert.equal(result.checks.redis, "up");
});

test("withTimeout rejects when the operation exceeds the timeout", async () => {
  await assert.rejects(
    () => withTimeout(hanging(), 10),
    /timed out/
  );
});

test("withTimeout resolves when the operation completes in time", async () => {
  const value = await withTimeout(
    Promise.resolve("done"),
    1000
  );

  assert.equal(value, "done");
});

test("readiness never returns internal error details", async () => {
  const result = await checkReadiness({
    checkDatabase: async () => {
      throw new Error(
        "postgresql://user:secret@host:5432/db"
      );
    },
    checkRedis: healthy,
  });

  const serialized = JSON.stringify(result);

  assert.ok(!serialized.includes("postgresql://"));
  assert.ok(!serialized.includes("secret"));
  assert.ok(!serialized.includes("host:5432"));
});
