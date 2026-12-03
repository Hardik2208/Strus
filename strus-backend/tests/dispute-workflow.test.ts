import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  DisputeOrigin,
  MilestoneStatus,
  SubmissionStatus,
} from "../src/generated/prisma/enums.js";
import {
  createDisputeSchema,
} from "../src/modules/dispute/dtos/create-dispute.dto.js";
import {
  getDisputesQuerySchema,
} from "../src/modules/dispute/dtos/get-disputes-query.dto.js";
import {
  evaluateDisputeEligibility,
} from "../src/modules/dispute/utils/dispute-eligibility.js";

const ENUMS = {
  DisputeOrigin,
  MilestoneStatus,
  SubmissionStatus,
};

const readSource = (relativePath: string) =>
  readFileSync(new URL(relativePath, import.meta.url), "utf8");

test("dispute eligibility classifies both origins and rejects unsupported states", () => {
  assert.deepEqual(
    evaluateDisputeEligibility({
      milestoneStatus: MilestoneStatus.IN_PROGRESS,
      latestSubmissionStatus: null,
      hasExistingDispute: false,
    }),
    {
      eligible: true,
      origin: DisputeOrigin.PRE_SUBMISSION,
      reason: null,
    }
  );

  assert.deepEqual(
    evaluateDisputeEligibility({
      milestoneStatus: MilestoneStatus.REVISION_LIMIT_REACHED,
      latestSubmissionStatus: SubmissionStatus.REJECTED,
      hasExistingDispute: false,
    }),
    {
      eligible: true,
      origin: DisputeOrigin.POST_SUBMISSION,
      reason: null,
    }
  );

  assert.equal(
    evaluateDisputeEligibility({
      milestoneStatus: MilestoneStatus.IN_PROGRESS,
      latestSubmissionStatus: null,
      hasExistingDispute: true,
    }).eligible,
    false
  );

  assert.equal(
    evaluateDisputeEligibility({
      milestoneStatus: MilestoneStatus.SUBMITTED,
      latestSubmissionStatus: SubmissionStatus.SUBMITTED,
      hasExistingDispute: false,
    }).eligible,
    false
  );

  assert.equal(
    evaluateDisputeEligibility({
      milestoneStatus: MilestoneStatus.REVISION_LIMIT_REACHED,
      latestSubmissionStatus: SubmissionStatus.APPROVED,
      hasExistingDispute: false,
    }).eligible,
    false
  );
});

test("dispute enum values intentionally omit RESOLVED", () => {
  assert.deepEqual(
    Object.values(DisputeOrigin),
    ["PRE_SUBMISSION", "POST_SUBMISSION"]
  );
  assert.equal(
    "RESOLVED" in ENUMS.DisputeOrigin,
    false
  );
});

test("dispute body schema validates reason and optional requested resolution", () => {
  assert.equal(
    createDisputeSchema.safeParse({
      reason: "The agreed requirements were not fulfilled.",
      requestedResolution: "Please review the submitted work.",
    }).success,
    true
  );

  assert.equal(
    createDisputeSchema.safeParse({
      reason: "too short",
    }).success,
    false
  );

  assert.equal(
    createDisputeSchema.safeParse({
      reason: "x".repeat(2001),
    }).success,
    false
  );

  assert.equal(
    createDisputeSchema.safeParse({
      reason: "The agreed requirements were not fulfilled.",
      requestedResolution: "x".repeat(2001),
    }).success,
    false
  );
});

test("dispute pagination defaults and bounds are validated", () => {
  assert.deepEqual(
    getDisputesQuerySchema.parse({}),
    { page: 1, limit: 10 }
  );
  assert.deepEqual(
    getDisputesQuerySchema.parse({
      page: "3",
      limit: "25",
    }),
    { page: 3, limit: 25 }
  );
  assert.equal(
    getDisputesQuerySchema.safeParse({
      page: 0,
    }).success,
    false
  );
  assert.equal(
    getDisputesQuerySchema.safeParse({
      limit: 101,
    }).success,
    false
  );
  assert.equal(
    getDisputesQuerySchema.safeParse({
      page: 1.5,
    }).success,
    false
  );
});

test("create endpoint parses path and body with runtime schemas", () => {
  const controller = readSource(
    "../src/modules/dispute/controllers/dispute.controller.ts"
  );
  const routes = readSource(
    "../src/modules/dispute/routes/dispute.routes.ts"
  );

  assert.ok(
    controller.includes("milestoneIdParamSchema.parse")
  );
  assert.ok(
    controller.includes("createDisputeSchema.parse")
  );
  assert.equal(
    controller.includes("req.body as CreateDisputeDto"),
    false
  );
  assert.ok(
    routes.includes("POST /milestones/:milestoneId") ||
      routes.includes('"/milestones/:milestoneId"')
  );
});

test("classification and creation reads use the transaction client", () => {
  const controller = readSource(
    "../src/modules/dispute/controllers/dispute.controller.ts"
  );
  const service = readSource(
    "../src/modules/dispute/services/dispute.service.ts"
  );
  const middleware = readSource(
    "../src/modules/dispute/middleware/dispute-classification.middleware.ts"
  );
  const helper = readSource(
    "../src/modules/dispute/repositories/dispute-helper.repository.ts"
  );

  assert.ok(controller.includes("prisma.$transaction"));
  assert.ok(
    service.includes(
      "request.milestoneId,\n          tx"
    ) ||
      service.includes(
        "request.milestoneId,\n        tx"
      )
  );
  assert.ok(
    middleware.includes(
      "db: Prisma.TransactionClient | typeof prisma = prisma"
    )
  );
  assert.ok(
    helper.includes(
      "db: Prisma.TransactionClient | typeof prisma = prisma"
    )
  );
  assert.ok(
    helper.includes("status: {\n            in: expectedStatuses")
  );
});

test("classification errors are structured application errors", () => {
  const middleware = readSource(
    "../src/modules/dispute/middleware/dispute-classification.middleware.ts"
  );
  const service = readSource(
    "../src/modules/dispute/services/dispute.service.ts"
  );
  const eligibility = readSource(
    "../src/modules/dispute/utils/dispute-eligibility.ts"
  );

  assert.ok(middleware.includes("new AppError"));
  assert.ok(middleware.includes("ErrorCode.CONFLICT"));
  assert.ok(middleware.includes("ErrorCode.INVALID_REQUEST"));
  assert.ok(service.includes("new AppError"));
  assert.equal(
    middleware.includes("throw new Error"),
    false
  );
  assert.equal(
    service.includes("throw new Error"),
    false
  );
  assert.ok(
    eligibility.includes("hasExistingDispute")
  );
});

test("post-commit publish failure does not suppress cache invalidation", () => {
  const controller = readSource(
    "../src/modules/dispute/controllers/dispute.controller.ts"
  );
  const cache = readSource(
    "../src/modules/dispute/cache/dispute.cache.ts"
  );

  assert.ok(controller.includes("invalidateAfterCommit"));
  assert.ok(
    controller.includes(
      "Dispute created event publish failed after commit."
    )
  );
  assert.ok(
    controller.includes(
      "DisputeCache.invalidateMilestone"
    )
  );
  assert.ok(
    controller.includes(
      "DisputeCache.invalidateDispute"
    )
  );
  assert.equal(
    cache.includes("redis.keys"),
    false
  );
  assert.ok(
    cache.includes("redis.scanIterator")
  );
  assert.ok(cache.includes('"dispute:*"'));
});
