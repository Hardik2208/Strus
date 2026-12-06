import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const runbook = readFileSync(
  fileURLToPath(
    new URL(
      "../../docs/operations/runbook.md",
      import.meta.url
    )
  ),
  "utf8"
);

test("runbook documents required environment variables", () => {
  for (const variable of [
    "DATABASE_URL",
    "REDIS_URL",
    "JWT_ACCESS_SECRET",
    "DATABASE_POOL_MAX",
    "MIGRATION_DATABASE_URL",
  ]) {
    assert.ok(
      runbook.includes(variable),
      `runbook must document ${variable}`
    );
  }
});

test("runbook documents health endpoint semantics", () => {
  assert.ok(runbook.includes("/api/v1/health/live"));
  assert.ok(runbook.includes("/api/v1/health/ready"));
  assert.ok(runbook.includes("Liveness"));
  assert.ok(runbook.includes("Readiness"));
});

test("runbook documents worker startup and shutdown", () => {
  assert.ok(runbook.includes("npm run worker"));
  assert.ok(runbook.includes("SIGINT"));
  assert.ok(runbook.includes("SIGTERM"));
});

test("runbook documents dependency outage behavior", () => {
  assert.ok(runbook.includes("PostgreSQL unavailable"));
  assert.ok(runbook.includes("Redis unavailable"));
  assert.ok(runbook.includes("authoritative"));
});

test("runbook documents logging and correlation fields", () => {
  for (const field of [
    "requestId",
    "route",
    "durationMs",
    "dbQueryCount",
    "redisOpCount",
    "errorClass",
  ]) {
    assert.ok(
      runbook.includes(field),
      `runbook must document ${field}`
    );
  }
});

test("runbook documents backup and restore", () => {
  assert.ok(runbook.includes("pg_dump"));
  assert.ok(runbook.includes("pg_restore"));
});

test("runbook documents migration procedure", () => {
  assert.ok(runbook.includes("db:migrate:deploy:migrator"));
  assert.ok(runbook.includes("forward-only"));
});

test("runbook documents dead-letter recovery", () => {
  assert.ok(runbook.includes("DEAD"));
  assert.ok(runbook.includes("outbox_messages"));
  assert.ok(runbook.includes("PENDING"));
});

test("runbook documents deployment rollback", () => {
  assert.ok(runbook.includes("Deployment rollback"));
  assert.ok(runbook.includes("Do not roll back migrations"));
});

test("runbook does not invent infrastructure", () => {
  // The repository has no Kubernetes or Prometheus configuration. The
  // runbook may mention them only to state they are not used.
  assert.ok(!runbook.includes("kubectl apply"));
  assert.ok(!runbook.includes("prometheus.yml"));
  assert.ok(!runbook.includes("grafana.ini"));
  assert.ok(!runbook.includes("helm install"));
});
