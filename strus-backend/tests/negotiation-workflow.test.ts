import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  MilestoneStatus,
  SubmissionStatus,
} from "../src/generated/prisma/enums.js";
import { createNegotiationSchema } from "../src/modules/negotiation/dtos/create-negotiation.dto.js";
import { evaluateNegotiationEligibility } from "../src/modules/negotiation/utils/negotiation-eligibility.js";
import { addCalendarDays } from "../src/modules/negotiation/constants.js";
import { buildNegotiationExpiredRecipients } from "../src/modules/event/utils/negotiation-recipient-pairs.js";
import { interpretNegotiationContinuation } from "../src/modules/action-request/utils/negotiation-continuation.js";
import { buildRevisionLimitRejectionUpdates } from "../src/modules/execution/utils/submission-workflow.js";

const readSource = (relativePath: string) =>
  readFileSync(new URL(relativePath, import.meta.url), "utf8");

const eligibleInput = {
  isClient: true,
  milestoneStatus:
    MilestoneStatus.REVISION_LIMIT_REACHED,
  latestSubmissionStatus:
    SubmissionStatus.REJECTED,
  hasPendingNegotiation: false,
  latestNegotiationNumber: 0,
};

test("negotiation eligibility enforces sequencing, ownership and maximum count", () => {
  assert.deepEqual(
    evaluateNegotiationEligibility(eligibleInput),
    {
      eligible: true,
      reason: null,
      maxNegotiations: 2,
      negotiationNumber: 1,
    }
  );

  assert.equal(
    evaluateNegotiationEligibility({
      ...eligibleInput,
      isClient: false,
    }).eligible,
    false
  );
  assert.equal(
    evaluateNegotiationEligibility({
      ...eligibleInput,
      milestoneStatus:
        MilestoneStatus.IN_PROGRESS,
    }).eligible,
    false
  );
  assert.equal(
    evaluateNegotiationEligibility({
      ...eligibleInput,
      latestSubmissionStatus:
        SubmissionStatus.SUBMITTED,
    }).eligible,
    false
  );
  assert.equal(
    evaluateNegotiationEligibility({
      ...eligibleInput,
      hasPendingNegotiation: true,
    }).eligible,
    false
  );
  assert.equal(
    evaluateNegotiationEligibility({
      ...eligibleInput,
      latestNegotiationNumber: 2,
    }).eligible,
    false
  );
  assert.equal(
    evaluateNegotiationEligibility({
      ...eligibleInput,
      latestNegotiationNumber: 1,
    }).negotiationNumber,
    2
  );
});

test("negotiation DTO rejects inconsistent payment proposals", () => {
  assert.equal(
    createNegotiationSchema.safeParse({
      proposedPercentage: 0,
      proposedAmount: null,
      reason: "No payment",
    }).success,
    true
  );
  assert.equal(
    createNegotiationSchema.safeParse({
      proposedPercentage: 50,
      proposedAmount: 2500,
      reason: "Partial settlement",
    }).success,
    true
  );
  assert.equal(
    createNegotiationSchema.safeParse({
      proposedPercentage: 0,
      proposedAmount: 2500,
      reason: "Invalid",
    }).success,
    false
  );
  assert.equal(
    createNegotiationSchema.safeParse({
      proposedPercentage: 50,
      reason: "Missing amount",
    }).success,
    false
  );
  assert.equal(
    createNegotiationSchema.safeParse({
      proposedPercentage: 101,
      proposedAmount: 1,
      reason: "Invalid",
    }).success,
    false
  );
});

test("deadlines remain seven calendar days without configuration", () => {
  const start = new Date("2026-11-28T10:00:00.000Z");
  const result = addCalendarDays(start, 7);

  assert.equal(
    result.toISOString(),
    "2026-12-05T10:00:00.000Z"
  );
  assert.equal(start.getDate(), 28);
});

test("expired negotiations notify client and professional", () => {
  assert.deepEqual(
    buildNegotiationExpiredRecipients("client-1", "professional-1"),
    {
      clientRecipientIds: ["client-1"],
      professionalRecipientIds: ["professional-1"],
    }
  );
  assert.deepEqual(
    buildNegotiationExpiredRecipients("same-user", "same-user"),
    {
      clientRecipientIds: [],
      professionalRecipientIds: [],
    }
  );
});

test("continuation requires unanimous CONTINUE; any TERMINATE ends engagement", () => {
  assert.deepEqual(
    interpretNegotiationContinuation([
      { userId: "client", decision: "CONTINUE" },
      { userId: "professional", decision: "CONTINUE" },
    ]),
    { shouldContinue: true, shouldTerminate: false }
  );
  assert.deepEqual(
    interpretNegotiationContinuation([
      { userId: "client", decision: "TERMINATE" },
      { userId: "professional", decision: "CONTINUE" },
    ]),
    { shouldContinue: false, shouldTerminate: true }
  );
  assert.deepEqual(
    interpretNegotiationContinuation([
      { userId: "client", decision: "CONTINUE" },
      { userId: "professional", decision: null },
    ]),
    { shouldContinue: false, shouldTerminate: false }
  );
});

test("revision exhaustion persists a rejected submission and eligible milestone", () => {
  const updates = buildRevisionLimitRejectionUpdates(
    new Date("2026-11-28T10:00:00.000Z"),
    "client-1"
  );

  assert.equal(
    updates.submission.status,
    SubmissionStatus.REJECTED
  );
  assert.equal(
    updates.milestone.status,
    MilestoneStatus.REVISION_LIMIT_REACHED
  );
});

test("creation service validates inside the transaction using authenticated user", () => {
  const service = readSource(
    "../src/modules/negotiation/services/negotiation.service.ts"
  );

  assert.ok(service.includes("getNegotiationEligibility"));
  assert.ok(service.includes("findMilestoneForNegotiation("));
  assert.ok(service.includes("request.milestoneId,\n      tx"));
  assert.ok(service.includes("findLatestSubmission("));
  assert.ok(service.includes("findPendingByMilestone("));
  assert.ok(service.includes("findLatestByMilestone("));
  assert.ok(service.includes("eligibility.reason"));

  const eligibilitySource = readSource(
    "../src/modules/negotiation/utils/negotiation-eligibility.ts"
  );
  assert.ok(
    eligibilitySource.includes("MAX_NEGOTIATIONS_PER_MILESTONE")
  );
});

test("create endpoint parses DTO and never trusts body identity", () => {
  const controller = readSource(
    "../src/modules/negotiation/controllers/negotiation.controller.ts"
  );
  const service = readSource(
    "../src/modules/negotiation/services/negotiation.service.ts"
  );
  const routes = readSource(
    "../src/modules/negotiation/routes/negotiation.routes.ts"
  );

  assert.ok(controller.includes("createNegotiationSchema.parse"));
  assert.ok(controller.includes("userId:\n        req.user.id"));
  assert.equal(controller.includes("req.body.userId"), false);

  // ARCH-01: orchestration (transaction + post-commit publication) moved to
  // the service flow; the controller only parses and maps.
  assert.ok(service.includes("publishActionRequestCreated"));
  assert.ok(controller.includes("createNegotiationFlow"));
  assert.ok(routes.includes("/milestones/:milestoneId/eligibility"));
});

test("expiration invalidates caches, emits sockets and scheduler isolates failures", () => {
  const job = readSource(
    "../src/modules/execution/jobs/negotiation-expiration.job.ts"
  );
  const scheduler = readSource(
    "../src/modules/execution/jobs/execution.scheduler.ts"
  );

  assert.ok(job.includes("NegotiationCache.invalidateNegotiation"));
  assert.ok(job.includes("NegotiationCache.invalidateMilestone"));
  assert.ok(job.includes("emitNegotiationExpired"));
  assert.ok(scheduler.includes("Negotiation expiry scheduler job failed."));
});

test("dispute creation is client-only at the controller boundary", () => {
  const controller = readSource(
    "../src/modules/dispute/controllers/dispute.controller.ts"
  );

  assert.ok(controller.includes("if (!isClient)"));
  assert.ok(
    controller.includes(
      "Only the project client can create a dispute for this milestone."
    )
  );
  assert.equal(
    controller.includes("isAcceptedAgreementParticipant"),
    false
  );
});

test("completed action request delegates domain interpretation", () => {
  const controller = readSource(
    "../src/modules/action-request/controllers/action-request.controller.ts"
  );
  const service = readSource(
    "../src/modules/action-request/services/negotiation-continuation.service.ts"
  );

  assert.ok(controller.includes("NegotiationContinuationService"));
  assert.ok(service.includes("MUTUALLY_TERMINATED"));
  assert.ok(service.includes("MilestoneStatus.IN_PROGRESS"));
  assert.ok(service.includes("ExecutionAuditAction.NEGOTIATION_CONTINUED"));
});
