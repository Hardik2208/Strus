import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

import {
  buildEventJobId,
  buildEventJobOptions,
  isOneShotEventType,
} from "../src/modules/event/utils/event-job-dedupe.js";
import { NotificationJobType } from "../src/modules/event/types/notification.types.js";

const source = (relativePath: string) =>
  readFileSync(
    new URL(`../src/${relativePath}`, import.meta.url),
    "utf8"
  );

test("no BullMQ event producer remains", () => {
  const coreQueueService = source("core/queues/queue.service.ts");
  const eventQueueService = source(
    "modules/event/services/queue.service.ts"
  );

  // The dead producers must not be present as executable methods.
  assert.ok(
    !coreQueueService.includes("static async enqueueEvent"),
    "core queue.service must not expose enqueueEvent"
  );
  assert.ok(
    !eventQueueService.includes("static async enqueueEvent"),
    "event queue.service must not expose enqueueEvent"
  );

  // They should document the outbox as authoritative.
  assert.ok(
    coreQueueService.includes("outbox"),
    "core queue.service should document the outbox"
  );
});

test("all publishers use the durable outbox path", () => {
  const publishers = [
    "modules/event/publishers/workspace.publisher.ts",
    "modules/event/publishers/project.publisher.ts",
    "modules/event/publishers/agreement.publisher.ts",
    "modules/event/publishers/execution.publisher.ts",
    "modules/event/publishers/negotiation.publisher.ts",
    "modules/event/publishers/dispute.publisher.ts",
    "modules/event/publishers/action-request.publisher.ts",
  ];

  for (const path of publishers) {
    const content = source(path);

    assert.ok(
      content.includes("addEventJob"),
      `${path} must use addEventJob (outbox)`
    );
    assert.ok(
      !content.includes("QueueService"),
      `${path} must not use the BullMQ QueueService`
    );
  }
});

test("addEventJob writes to the outbox, not BullMQ", () => {
  const content = source("modules/event/utils/add-event-job.ts");

  assert.ok(
    content.includes("enqueueOutboxMessage"),
    "addEventJob must enqueue an outbox message"
  );
  assert.ok(
    !content.includes("eventQueue"),
    "addEventJob must not touch the BullMQ event queue"
  );
});

test("outbox enqueue is idempotent via upsert on dedupeKey", () => {
  const content = source(
    "modules/outbox/repositories/outbox.repository.ts"
  );

  assert.ok(
    content.includes("client.outboxMessage.upsert"),
    "outbox enqueue must upsert by dedupeKey"
  );
  assert.ok(
    content.includes("dedupeKey: input.dedupeKey"),
    "outbox enqueue must use the stable dedupeKey"
  );
});

test("outbox claim uses SKIP LOCKED for multi-instance safety", () => {
  const content = source(
    "modules/outbox/repositories/outbox.repository.ts"
  );

  assert.ok(
    content.includes("FOR UPDATE SKIP LOCKED"),
    "outbox claim must use FOR UPDATE SKIP LOCKED"
  );
  assert.ok(
    content.includes("PROCESSING"),
    "outbox claim must reclaim stale PROCESSING rows"
  );
});

test("event creation is idempotent via stable sourceKey upsert", () => {
  const content = source("modules/event/services/event.service.ts");

  assert.ok(
    content.includes("buildEventSourceKey"),
    "event service must build a stable source key"
  );
  assert.ok(
    content.includes("upsertBySourceKey"),
    "event service must upsert by source key"
  );
});

test("delivery ledger deduplicates per recipient and channel", () => {
  const content = source(
    "modules/event/repositories/notification-delivery.repository.ts"
  );

  assert.ok(
    content.includes("skipDuplicates: true"),
    "delivery rows must skip duplicates"
  );
  assert.ok(
    content.includes("updateMany"),
    "delivery claim must be atomic"
  );
});

test("one-shot event job ids are stable across retries", () => {
  const job = {
    type: NotificationJobType.WORKSPACE_CREATED,
    payload: {
      workspaceId: "11111111-1111-4111-8111-111111111111",
      createdById: "22222222-2222-4222-8222-222222222222",
      recipientIds: ["22222222-2222-4222-8222-222222222222"],
    },
  } as never;

  const first = buildEventJobId(job);
  const second = buildEventJobId(job);

  assert.equal(first, second, "job id must be stable");
  assert.ok(first.startsWith("evt_"));
});

test("one-shot event options carry the stable job id", () => {
  const job = {
    type: NotificationJobType.PROJECT_CREATED,
    payload: {
      projectId: "11111111-1111-4111-8111-111111111111",
      createdById: "22222222-2222-4222-8222-222222222222",
      recipientIds: ["22222222-2222-4222-8222-222222222222"],
    },
  } as never;

  const options = buildEventJobOptions(job);

  assert.ok(options.jobId);
  assert.equal(options.jobId, buildEventJobId(job));
});

test("repeatable event types are not deduplicated by identity", () => {
  // WORKSPACE_UPDATED is intentionally repeatable.
  assert.equal(
    isOneShotEventType(NotificationJobType.WORKSPACE_UPDATED),
    false
  );

  // WORKSPACE_CREATED is one-shot.
  assert.equal(
    isOneShotEventType(NotificationJobType.WORKSPACE_CREATED),
    true
  );
});

test("legacy BullMQ worker is retained for historical draining", () => {
  const worker = source("core/queues/workers/event.worker.ts");
  const outboxWorker = source(
    "core/queues/workers/outbox.worker.ts"
  );

  assert.ok(
    worker.includes("export function createEventWorker()"),
    "legacy worker must remain available"
  );
  assert.ok(
    outboxWorker.includes("createEventWorker()"),
    "outbox worker must still start the legacy worker"
  );
  assert.ok(
    worker.includes("authoritative"),
    "legacy worker must document the outbox as authoritative"
  );
});
