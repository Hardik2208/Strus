/**
 * Part 5 pure/static regression checks.
 *
 * These tests exercise mappers and DTOs with in-memory objects, plus source
 * wiring assertions. They are NOT DB/Redis/Cloudinary integration tests.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  MilestoneMapper,
} from "../src/modules/execution/mappers/milestone.mapper.js";
import {
  SubmissionMapper,
} from "../src/modules/execution/mappers/submission.mapper.js";
import {
  createExecutionPlanSchema,
} from "../src/modules/execution/dtos/create-execution-plan.dto.js";

const source = (relativePath: string) =>
  readFileSync(
    new URL(`../src/${relativePath}`, import.meta.url),
    "utf8"
  );

const startedAt = new Date("2026-11-01T10:00:00.000Z");

const fakeMilestone = () =>
  ({
    id: "milestone_1",
    projectId: "project_1",
    agreementParticipantId: "participant_1",
    order: 1,
    allocatedDays: 10,
    extensionDays: 3,
    paymentAllocation: "25000",
    revisionLimit: 2,
    revisionCount: 0,
    status: "IN_PROGRESS",
    startedAt,
    submittedAt: null,
    completedAt: null,
    createdAt: startedAt,
    updatedAt: startedAt,
    requirements: [
      { id: "req_1", content: "First requirement", order: 1 },
    ],
    deliverables: [
      {
        id: "del_1",
        content: "First deliverable",
        isMandatory: true,
        order: 1,
      },
    ],
    acceptanceCriteria: [
      { id: "ac_1", content: "First criterion", order: 1 },
    ],
  }) as any;

const fakeUser = () =>
  ({
    id: "user_1",
    profile: {
      firstName: "Ada",
      lastName: "Lovelace",
      username: "ada",
    },
  }) as any;

const fakeAttachment = () =>
  ({
    id: "attachment_1",
    originalName: "proof.pdf",
    mimeType: "application/pdf",
    extension: "pdf",
    attachmentType: "DOCUMENT",
    size: BigInt(2048),
    url: "https://res.cloudinary.com/example/permanent.pdf",
    publicId: "strus/projects/assets/legacy",
  }) as any;

test("execution plan DTO rejects missing professionals at the boundary", () => {
  assert.throws(() =>
    createExecutionPlanSchema.parse({
      milestones: [],
    })
  );

  assert.doesNotThrow(() =>
    createExecutionPlanSchema.parse({
      professionals: [
        {
          agreementParticipantId:
            "11111111-1111-4111-8111-111111111111",
          milestones: [
            {
              allocatedDays: 1,
              paymentAllocation: 100,
              revisionLimit: 0,
              requirements: [{ content: "Requirement" }],
              deliverables: [],
              acceptanceCriteria: [],
            },
          ],
        },
      ],
    })
  );
});

test("milestone mapper returns backend deadline fields and preserves ordered specs", () => {
  const mapped = MilestoneMapper.toResponse(fakeMilestone());

  assert.equal(mapped.effectiveTotalDays, 13);
  assert.equal(
    mapped.effectiveDeadline instanceof Date,
    true
  );
  assert.equal(
    (mapped.effectiveDeadline as Date).getTime(),
    startedAt.getTime() + 13 * 24 * 60 * 60 * 1000
  );
  assert.deepEqual(
    mapped.requirements?.map((item) => item.content),
    ["First requirement"]
  );
  assert.deepEqual(
    mapped.deliverables?.map((item) => item.content),
    ["First deliverable"]
  );
  assert.deepEqual(
    mapped.acceptanceCriteria?.map((item) => item.content),
    ["First criterion"]
  );
});

test("submission mapper exposes persisted timing and never exposes permanent URL fields", () => {
  const mapped = SubmissionMapper.toResponse({
    id: "submission_1",
    submissionNumber: 1,
    content: "Delivered",
    status: "APPROVED",
    timing: "LATE",
    submittedAt: startedAt,
    reviewedAt: null,
    createdAt: startedAt,
    updatedAt: startedAt,
    attachments: [fakeAttachment()],
    submittedBy: fakeUser(),
    reviewedBy: null,
  } as any);

  assert.equal(mapped.timing, "LATE");
  assert.equal(mapped.attachments[0]!.size, 2048);

  const json = JSON.stringify(mapped);
  assert.equal(json.includes("publicId"), false);
  assert.equal(json.includes("secure_url"), false);
  assert.equal(json.includes("cloudinary.com"), false);
});

test("pending-review mapper is JSON-safe and omits permanent Cloudinary fields", () => {
  const mapped =
    SubmissionMapper.toPendingReviewResponseList([
      {
        id: "submission_1",
        submissionNumber: 1,
        content: "Delivered",
        status: "SUBMITTED",
        timing: "ON_TIME",
        submittedAt: startedAt,
        reviewedAt: null,
        milestone: fakeMilestone(),
        attachments: [fakeAttachment()],
        submittedBy: fakeUser(),
      } as any,
    ])[0]!;

  assert.equal(typeof mapped.attachments[0]!.size, "number");
  assert.equal(mapped.attachments[0]!.size, 2048);
  assert.equal(mapped.milestone.effectiveTotalDays, 13);

  const json = JSON.stringify(mapped);
  assert.equal(json.includes("publicId"), false);
  assert.equal(json.includes("cloudinary.com"), false);
});

test("Part 5 backend source wiring fixes are present", () => {
  const milestoneController = source(
    "modules/execution/controllers/milestone.controller.ts"
  );
  assert.ok(
    milestoneController.includes(
      "createExecutionPlanSchema.parse("
    )
  );
  assert.ok(
    milestoneController.includes("MilestoneMapper.toResponseList(")
  );

  const projectService = source(
    "modules/project/services/project.service.ts"
  );
  assert.ok(
    projectService.includes("hasIncompleteMilestones(")
  );
  assert.ok(
    projectService.includes(
      "All milestones must be completed before completing the project."
    )
  );

  const reviewService = source(
    "modules/execution/services/submission-review.service.ts"
  );
  assert.ok(
    reviewService.includes("ProjectCache.syncProject(")
  );
  assert.ok(
    reviewService.includes(
      "ExecutionPublisher.publishMilestoneCompleted("
    )
  );
  assert.ok(
    reviewService.includes(
      "ProjectPublisher.publishProjectCompleted("
    )
  );
  assert.ok(
    reviewService.includes(
      "ErrorCode.INTERNAL_SERVER_ERROR"
    )
  );

  const reviewController = source(
    "modules/execution/controllers/submission-review.controller.ts"
  );
  assert.ok(
    reviewController.includes(
      "SubmissionMapper.toPendingReviewResponseList("
    )
  );
  // Approval publishing is centralized in the service after commit so the
  // controller cannot enqueue a second copy of the same notification. The
  // revision-requested publish remains a separate controller concern.
  assert.ok(
    !reviewController.includes("publishMilestoneCompleted(")
  );
  assert.ok(
    !reviewController.includes("publishMilestoneStarted(")
  );
  assert.ok(
    !reviewController.includes("publishProjectCompleted(")
  );
  assert.ok(
    reviewController.includes("publishRevisionRequested(")
  );

  const cloudinary = source(
    "core/storage/cloudinary.service.ts"
  );
  assert.ok(
    cloudinary.includes(
      "Cloudinary upload returned no result."
    )
  );
});
