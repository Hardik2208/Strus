/**
 * PURE/STATIC CHECKS ONLY.
 *
 * This file tests pure helpers, DTO contract parsing, and static source wiring.
 * It is NOT a DB, Redis, or Cloudinary integration test: no migration, database
 * write, cache connection, upload, or signed-delivery call is performed.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { ErrorCode } from "../src/core/errors/ErrorCodes.js";
import {
  ExecutionAuditAction,
  WorkspaceRole,
} from "../src/generated/prisma/enums.js";
import { createMilestoneExtensionSchema } from "../src/modules/execution/dtos/create-milestone-extension.dto.js";
import { MilestoneMapper } from "../src/modules/execution/mappers/milestone.mapper.js";
import { MilestoneExtensionValidator } from "../src/modules/execution/validators/milestone-extension.validator.js";
import { isProjectClient } from "../src/modules/execution/utils/execution-access.js";
import {
  buildExecutionViewerScope,
  canReadMilestone,
} from "../src/modules/execution/utils/milestone-progression.js";
import {
  buildEffectiveDeadlineInfo,
  buildExtensionAuditPayload,
  buildMilestoneExtensionUpdate,
  collectExtensionCacheKeys,
  determineSubmissionTiming,
  isMilestoneInProject,
  normalizeExtensionReason,
} from "../src/modules/execution/utils/milestone-extension-workflow.js";
import { MilestoneDeadlineUtil } from "../src/modules/execution/utils/milestone-deadline.util.js";

const source = (path: string) =>
  readFileSync(path, "utf8").replace(/\s+/g, " ");

const projectId = "11111111-1111-4111-8111-111111111111";
const milestoneId = "22222222-2222-4222-8222-222222222222";
const clientId = "client_1";
const otherUserId = "professional-a";
const startedAt = new Date("2026-11-01T00:00:00.000Z");

const expectAppError = (fn: () => void, code: ErrorCode) => {
  assert.throws(
    fn,
    (error: any) => error?.code === code,
    `Expected ${code}`
  );
};

const fakeMilestone = (overrides: Record<string, unknown> = {}) =>
  ({
    id: milestoneId,
    projectId,
    agreementParticipantId: "participant-a",
    order: 1,
    allocatedDays: 10,
    extensionDays: 7,
    status: "IN_PROGRESS",
    startedAt,
    submittedAt: null,
    completedAt: null,
    createdAt: startedAt,
    updatedAt: startedAt,
    ...overrides,
  }) as any;

test("positive extension accepted by DTO and validator", () => {
  const parsed = createMilestoneExtensionSchema.safeParse({
    milestoneId,
    daysAdded: 3,
    reason: "Additional client review time",
  });

  assert.equal(parsed.success, true);
  assert.doesNotThrow(() =>
    MilestoneExtensionValidator.validateDays(3)
  );
  assert.doesNotThrow(() =>
    MilestoneExtensionValidator.validateReason(
      "Additional client review time"
    )
  );
});

test("zero, negative, and non-integer days are rejected", () => {
  for (const daysAdded of [0, -1, 1.5]) {
    assert.equal(
      createMilestoneExtensionSchema.safeParse({
        milestoneId,
        daysAdded,
        reason: "Additional client review time",
      }).success,
      false
    );
  }

  for (const days of [0, -1, 1.5]) {
    expectAppError(
      () => MilestoneExtensionValidator.validateDays(days),
      ErrorCode.INVALID_EXTENSION_DAYS
    );
  }
});

test("empty, short, oversized, and non-string reasons are rejected", () => {
  for (const reason of ["", "short", "x".repeat(5001), 123]) {
    assert.equal(
      createMilestoneExtensionSchema.safeParse({
        milestoneId,
        daysAdded: 3,
        reason,
      }).success,
      false
    );
  }

  expectAppError(
    () => MilestoneExtensionValidator.validateReason("short"),
    ErrorCode.INVALID_EXTENSION_REASON
  );
  assert.throws(
    () => normalizeExtensionReason(123),
    TypeError
  );
  assert.equal(
    normalizeExtensionReason("  normalized reason  "),
    "normalized reason"
  );
});

test("only the project client passes the grant guard", () => {
  assert.equal(isProjectClient(clientId, clientId), true);
  assert.equal(isProjectClient(clientId, otherUserId), false);

  const ownerScope = buildExecutionViewerScope({
    projectCreatedById: clientId,
    userId: otherUserId,
    workspaceRole: WorkspaceRole.OWNER,
    participantId: null,
  });

  assert.equal(ownerScope.canViewAll, true);
  assert.equal(canReadMilestone(ownerScope, "participant-a"), true);
  assert.equal(isProjectClient(clientId, otherUserId), false);

  const service = source(
    "src/modules/execution/services/milestone-extension.service.ts"
  );
  assert.ok(
    service.includes(
      "if (!isProjectClient(project.createdById, userId))"
    )
  );
  assert.doesNotMatch(service, /milestone\.status/);
});

test("extension records are immutable and routes are wired once", () => {
  const repository = source(
    "src/modules/execution/repositories/milestone-extension.repository.ts"
  );
  const mapper = source(
    "src/modules/execution/mappers/milestone-extension.mapper.ts"
  );
  const executionRoutes = source(
    "src/modules/execution/routes/execution.routes.ts"
  );
  const submissionRoutes = source(
    "src/modules/execution/routes/submission.routes.ts"
  );

  assert.ok(repository.includes("static create("));
  assert.ok(repository.includes("static findByMilestone("));
  assert.ok(
    repository.includes("static findByMilestoneForProject(")
  );
  assert.doesNotMatch(
    repository,
    /static (update|delete|remove|upsert)\(/
  );
  assert.doesNotMatch(
    repository,
    /\.milestoneExtension\.(update|delete|upsert)/
  );
  assert.doesNotMatch(mapper, /updatedAt/);
  assert.doesNotMatch(mapper, /status/);

  assert.ok(
    executionRoutes.includes(
      '"/projects/:projectId/milestone-extensions"'
    )
  );
  assert.ok(
    executionRoutes.includes(
      "MilestoneExtensionController.create"
    )
  );
  assert.ok(
    executionRoutes.includes(
      '"/projects/:projectId/milestones/:milestoneId/extensions"'
    )
  );
  assert.ok(
    executionRoutes.includes(
      "MilestoneExtensionController.listByMilestone"
    )
  );
  assert.equal(
    submissionRoutes.includes("milestone-extensions"),
    false
  );
  assert.ok(
    submissionRoutes.includes(
      "/submissions/:submissionId/attachments/:attachmentId"
    )
  );
});

test("multiple grants accumulate extensionDays via increment", () => {
  const first = buildMilestoneExtensionUpdate(3, clientId);
  const second = buildMilestoneExtensionUpdate(4, clientId);

  assert.deepEqual(first.extensionDays, { increment: 3 });
  assert.deepEqual(second.extensionDays, { increment: 4 });
  assert.equal(
    first.extensionDays.increment + second.extensionDays.increment,
    7
  );
  assert.deepEqual(first.updatedBy, {
    connect: { id: clientId },
  });

  const repository = source(
    "src/modules/execution/repositories/execution.repository.ts"
  );
  const service = source(
    "src/modules/execution/services/milestone-extension.service.ts"
  );
  assert.match(
    repository,
    /data:\s*buildMilestoneExtensionUpdate\(\s*daysAdded,\s*userId\s*\)/
  );
  assert.match(
    service,
    /ExecutionRepository\.incrementExtensionDays\(\s*tx,\s*dto\.milestoneId,\s*dto\.daysAdded,\s*userId\s*\)/
  );
});

test("allocatedDays remains unchanged in updates and responses", () => {
  const update = buildMilestoneExtensionUpdate(3, clientId);

  assert.equal("allocatedDays" in update, false);
  assert.doesNotMatch(
    source(
      "src/modules/execution/repositories/execution.repository.ts"
    ),
    /allocatedDays/
  );

  const mapped = MilestoneMapper.toResponse(fakeMilestone());
  assert.equal(mapped.allocatedDays, 10);
  assert.equal(mapped.extensionDays, 7);
  assert.equal(mapped.effectiveTotalDays, 17);
});

test("effective deadline is cumulative and backend-owned", () => {
  const expected = MilestoneDeadlineUtil.calculateDeadline(
    startedAt,
    10,
    7
  );

  assert.equal(
    expected.getTime(),
    startedAt.getTime() + 17 * 24 * 60 * 60 * 1000
  );
  assert.equal(
    buildEffectiveDeadlineInfo(startedAt, 10, 7)
      .effectiveDeadline?.toISOString(),
    expected.toISOString()
  );
  assert.equal(
    buildEffectiveDeadlineInfo(null, 10, 7).effectiveDeadline,
    null
  );

  const mapped = MilestoneMapper.toResponse(fakeMilestone());
  assert.ok(mapped.effectiveDeadline instanceof Date);
  assert.equal(
    mapped.effectiveDeadline.getTime(),
    expected.getTime()
  );
  assert.equal(mapped.effectiveTotalDays, 17);

  const mapper = source(
    "src/modules/execution/mappers/milestone.mapper.ts"
  );
  assert.ok(mapper.includes("buildEffectiveDeadlineInfo("));
  assert.ok(mapper.includes("effectiveDeadline:"));
  assert.ok(mapper.includes("effectiveTotalDays:"));
});

test("submission timing helper treats the deadline as on time", () => {
  const deadline = MilestoneDeadlineUtil.calculateDeadline(
    startedAt,
    10,
    0
  );

  assert.equal(
    determineSubmissionTiming(
      new Date(deadline.getTime() - 1),
      startedAt,
      10,
      0
    ),
    "ON_TIME"
  );
  assert.equal(
    determineSubmissionTiming(
      new Date(deadline),
      startedAt,
      10,
      0
    ),
    "ON_TIME"
  );
  assert.equal(
    determineSubmissionTiming(
      new Date(deadline.getTime() + 1),
      startedAt,
      10,
      0
    ),
    "LATE"
  );
});

test("historical submission timing is computed only on create", () => {
  const submitService = source(
    "src/modules/execution/services/submission.service.ts"
  );
  const submissionRepository = source(
    "src/modules/execution/repositories/submission.repository.ts"
  );

  assert.ok(
    submitService.includes(
      "const timing = determineSubmissionTiming("
    )
  );
  const timingUses = submitService.match(/timing,/g) ?? [];
  assert.equal(
    timingUses.length,
    2,
    "timing is used only in the create payload and audit metadata"
  );

  const createIndex = submitService.indexOf(
    "SubmissionRepository.create("
  );
  const milestoneUpdateIndex = submitService.indexOf(
    "ExecutionRepository.updateMilestone("
  );
  const auditIndex = submitService.indexOf(
    "ExecutionAuditRepository.create("
  );
  const firstTimingIndex = submitService.indexOf("timing,");
  const secondTimingIndex = submitService.indexOf(
    "timing,",
    firstTimingIndex + 1
  );

  assert.ok(createIndex >= 0);
  assert.ok(
    milestoneUpdateIndex > 0 && milestoneUpdateIndex < createIndex
  );
  assert.ok(firstTimingIndex > milestoneUpdateIndex);
  assert.ok(firstTimingIndex > createIndex);
  assert.ok(firstTimingIndex < auditIndex);
  assert.ok(auditIndex > createIndex);
  assert.ok(secondTimingIndex > auditIndex);
  assert.doesNotMatch(submissionRepository, /timing/);
});

test("cache keys cover plan and milestone; invalidation follows commit", () => {
  assert.deepEqual(
    collectExtensionCacheKeys(projectId, milestoneId),
    [
      `project:${projectId}:execution-plan`,
      `milestone:${milestoneId}`,
    ]
  );
  assert.equal(
    isMilestoneInProject(projectId, projectId),
    true
  );
  assert.equal(
    isMilestoneInProject(otherUserId, projectId),
    false
  );

  const controller = source(
    "src/modules/execution/controllers/milestone-extension.controller.ts"
  );
  const transactionIndex = controller.indexOf(
    "await prisma.$transaction("
  );
  const invalidationIndex = controller.indexOf(
    "await invalidateAfterCommit("
  );

  assert.ok(transactionIndex >= 0);
  assert.ok(invalidationIndex > transactionIndex);
  assert.match(
    controller,
    /createMilestoneExtensionSchema\.parse\(\s*req\.body\s*\)/
  );
  assert.match(
    controller,
    /MilestoneCache\.invalidateExecutionPlan\(\s*projectId\s*\)/
  );
  assert.match(
    controller,
    /MilestoneCache\.invalidateMilestone\(\s*dto\.milestoneId\s*\)/
  );
});

test("audit payload records the grant in the extension transaction", () => {
  const payload = buildExtensionAuditPayload(
    projectId,
    clientId,
    milestoneId,
    3,
    7,
    "  Additional client review time  "
  );

  assert.equal(
    payload.action,
    ExecutionAuditAction.EXTENSION_GRANTED
  );
  assert.deepEqual(payload.project, {
    connect: { id: projectId },
  });
  assert.deepEqual(payload.actor, {
    connect: { id: clientId },
  });
  assert.deepEqual(payload.milestone, {
    connect: { id: milestoneId },
  });
  assert.deepEqual(payload.metadata, {
    daysAdded: 3,
    totalExtensionDays: 7,
    reason: "Additional client review time",
  });

  const service = source(
    "src/modules/execution/services/milestone-extension.service.ts"
  );
  assert.match(
    service,
    /ExecutionRepository\.incrementExtensionDays\(\s*tx,/
  );
  assert.match(
    service,
    /MilestoneExtensionRepository\.create\(\s*tx,/
  );
  assert.match(
    service,
    /ExecutionAuditRepository\.create\(\s*tx,\s*buildExtensionAuditPayload\(/
  );
  assert.ok(
    service.includes("updatedMilestone.extensionDays")
  );
});
