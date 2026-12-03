import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  MilestoneStatus,
  SubmissionStatus,
  WorkspaceRole,
} from "../src/generated/prisma/enums.js";
import { ErrorCode } from "../src/core/errors/ErrorCodes.js";
import {
  approveSubmissionSchema,
  requestRevisionSchema,
} from "../src/modules/execution/dtos/review-submission.dto.js";
import { createMilestoneSubmissionSchema } from "../src/modules/execution/dtos/create-milestone-submission.dto.js";
import {
  buildCompletedMilestoneUpdate,
  buildExecutionViewerScope,
  buildNextMilestoneWhere,
  buildStartedMilestoneUpdate,
  canReadMilestone,
} from "../src/modules/execution/utils/milestone-progression.js";
import {
  buildRevisionRequestUpdates,
  buildSubmissionHistoryQuery,
  getSubmissionAttachmentDeliveryMode,
  isAllowedSubmissionMimeType,
  isAssignedSubmissionProfessional,
  isBlockingSubmissionStatus,
  isMilestoneAcceptingSubmissions,
  isSubmissionNumberConstraintTarget,
  nextRevisionNumber,
  nextSubmissionNumber,
  normalizeUploadExtension,
  SUBMISSION_AUTHENTICATED_FOLDER,
  SUBMISSION_MAX_ATTACHMENTS,
  SUBMISSION_MAX_TOTAL_UPLOAD_BYTES,
} from "../src/modules/execution/utils/submission-workflow.js";
import { isWithinSubmissionUploadTotalLimit } from "../src/modules/execution/middleware/submission-upload.middleware.js";
import { SubmissionValidator } from "../src/modules/execution/validators/submission.validator.js";
import { SubmissionReviewValidator } from "../src/modules/execution/validators/submission-review.validator.js";

const reviewedAt = new Date("2026-11-28T12:00:00.000Z");
const userId = "client_1";

const professionalScope = (participantId: string) =>
  buildExecutionViewerScope({
    projectCreatedById: userId,
    userId: "professional-a",
    workspaceRole: WorkspaceRole.MEMBER,
    participantId,
  });

const clientScope = buildExecutionViewerScope({
  projectCreatedById: userId,
  userId,
  workspaceRole: undefined,
  participantId: null,
});

const file = (name: string, size: number) =>
  ({ originalname: name, size }) as Express.Multer.File;

const expectAppError = (fn: () => void, code: ErrorCode) => {
  assert.throws(
    fn,
    (error: any) => error?.code === code,
    `Expected ${code}`
  );
};

test("assigned professional can submit; unassigned professional is denied", () => {
  assert.equal(
    isAssignedSubmissionProfessional("participant-a-user", "participant-a-user"),
    true
  );
  assert.equal(
    isAssignedSubmissionProfessional("participant-a-user", "participant-b-user"),
    false
  );
  assert.equal(
    isMilestoneAcceptingSubmissions(
      MilestoneStatus.IN_PROGRESS,
      reviewedAt
    ),
    true
  );
  assert.equal(
    isMilestoneAcceptingSubmissions(
      MilestoneStatus.IN_PROGRESS,
      null
    ),
    false
  );
});

test("invalid attachment MIME types are rejected", () => {
  assert.equal(isAllowedSubmissionMimeType("application/pdf"), true);
  assert.equal(isAllowedSubmissionMimeType("video/mp4"), true);
  assert.equal(isAllowedSubmissionMimeType("application/x-msdownload"), false);
});

test("oversized and duplicate attachments are rejected by backend limits", () => {
  expectAppError(
    () =>
      SubmissionValidator.validate(
        "work",
        Array.from({ length: SUBMISSION_MAX_ATTACHMENTS + 1 }, (_, index) =>
          file(`file-${index}.txt`, 1)
        )
      ),
    ErrorCode.INVALID_SUBMISSION
  );

  expectAppError(
    () =>
      SubmissionValidator.validate("work", [
        file("large.bin", SUBMISSION_MAX_TOTAL_UPLOAD_BYTES + 1),
      ]),
    ErrorCode.INVALID_SUBMISSION
  );

  expectAppError(
    () =>
      SubmissionValidator.validate("work", [
        file("SAME.txt", 10),
        file("same.txt", 10),
      ]),
    ErrorCode.DUPLICATE_SUBMISSION_FILE
  );

  expectAppError(
    () => SubmissionValidator.validate("", []),
    ErrorCode.INVALID_SUBMISSION
  );
});

test("client can retrieve authorized submissions and professional cannot read another professional's", () => {
  assert.equal(canReadMilestone(clientScope, "participant-a"), true);
  assert.equal(
    canReadMilestone(professionalScope("participant-a"), "participant-a"),
    true
  );
  assert.equal(
    canReadMilestone(professionalScope("participant-a"), "participant-b"),
    false
  );
});

test("client can approve an eligible submission", () => {
  assert.doesNotThrow(() =>
    SubmissionReviewValidator.ensureReviewable(null)
  );
  expectAppError(
    () => SubmissionReviewValidator.ensureReviewable(reviewedAt),
    ErrorCode.SUBMISSION_ALREADY_REVIEWED
  );

  assert.deepEqual(
    buildCompletedMilestoneUpdate(userId, reviewedAt),
    {
      status: MilestoneStatus.COMPLETED,
      completedAt: reviewedAt,
      updatedById: userId,
    }
  );
});

test("client can request revisions with meaningful feedback", () => {
  assert.doesNotThrow(() =>
    SubmissionReviewValidator.validateRevision({ content: "Fix the logo" })
  );
  expectAppError(
    () => SubmissionReviewValidator.validateRevision({ content: "   " }),
    ErrorCode.INVALID_REVISION_REQUEST
  );

  assert.deepEqual(
    buildRevisionRequestUpdates(reviewedAt, userId),
    {
      submission: {
        status: SubmissionStatus.REVISION_REQUESTED,
        reviewedAt,
        reviewedById: userId,
      },
      milestone: {
        revisionCount: { increment: 1 },
        status: MilestoneStatus.IN_PROGRESS,
        updatedById: userId,
      },
    }
  );
});

test("professional can resubmit after a revision request", () => {
  assert.equal(
    isBlockingSubmissionStatus(SubmissionStatus.REVISION_REQUESTED),
    false
  );
  assert.equal(
    isBlockingSubmissionStatus(SubmissionStatus.SUBMITTED),
    true
  );
  assert.equal(
    isBlockingSubmissionStatus(SubmissionStatus.UNDER_REVIEW),
    true
  );
  assert.equal(nextSubmissionNumber(2), 3);
});

test("revision limits are enforced", () => {
  assert.doesNotThrow(() =>
    SubmissionReviewValidator.ensureRevisionLimit(1, 2)
  );
  expectAppError(
    () => SubmissionReviewValidator.ensureRevisionLimit(2, 2),
    ErrorCode.REVISION_LIMIT_REACHED
  );
  assert.equal(nextRevisionNumber(2), 3);
});

test("historical submissions are preserved and read newest first", () => {
  assert.deepEqual(buildSubmissionHistoryQuery("milestone_1"), {
    where: {
      milestoneId: "milestone_1",
      deletedAt: null,
    },
    orderBy: {
      submissionNumber: "desc",
    },
  });
  assert.equal(nextSubmissionNumber(undefined), 1);
});

test("approval completes the correct milestone and starts only the same professional's next milestone", () => {
  const next = buildNextMilestoneWhere(
    "project_1",
    "participant-a",
    1
  );

  assert.deepEqual(next, {
    projectId: "project_1",
    agreementParticipantId: "participant-a",
    order: 2,
    status: MilestoneStatus.NOT_STARTED,
    deletedAt: null,
  });
  assert.deepEqual(
    buildStartedMilestoneUpdate(userId, reviewedAt),
    {
      status: MilestoneStatus.IN_PROGRESS,
      startedAt: reviewedAt,
      updatedById: userId,
    }
  );
});

test("other professionals' milestones remain unchanged", () => {
  const nextForA = buildNextMilestoneWhere(
    "project_1",
    "participant-a",
    1
  );

  assert.notEqual(
    (nextForA as { agreementParticipantId?: string })
      .agreementParticipantId,
    "participant-b"
  );
  assert.equal(
    canReadMilestone(professionalScope("participant-b"), "participant-a"),
    false
  );
});

test("unauthorized users cannot access another professional's attachment URL", () => {
  assert.equal(
    canReadMilestone(professionalScope("participant-a"), "participant-b"),
    false
  );
  const routes = readFileSync(
    "src/modules/execution/routes/submission.routes.ts",
    "utf8"
  );
  assert.match(
    routes,
    /\/submissions\/:submissionId\/attachments\/:attachmentId/
  );
});

test("cache invalidation is wired after submission and review mutations", () => {
  const submitService = readFileSync(
    "src/modules/execution/services/submission.service.ts",
    "utf8"
  );
  const reviewService = readFileSync(
    "src/modules/execution/services/submission-review.service.ts",
    "utf8"
  );

  assert.match(submitService, /invalidateAfterCommit/);
  assert.match(submitService, /SubmissionReviewCache\.invalidate/);
  assert.match(submitService, /ProjectCache\.invalidateRelatedDashboards/);
  assert.match(reviewService, /invalidateAfterCommit/);
  assert.match(reviewService, /ProjectCache\.syncProject\(/);
});

test("DTO schemas validate real backend review contracts", () => {
  assert.deepEqual(createMilestoneSubmissionSchema.parse({}), {});
  assert.deepEqual(
    approveSubmissionSchema.parse({ content: "Looks good" }),
    { content: "Looks good" }
  );
  assert.throws(() =>
    requestRevisionSchema.parse({ content: "" })
  );
  assert.throws(() =>
    createMilestoneSubmissionSchema.parse({ content: 123 })
  );
});

test("upload extensions are normalized from server-reported format", () => {
  assert.equal(normalizeUploadExtension("PDF"), "pdf");
  assert.equal(
    normalizeUploadExtension("../../../evil.html"),
    ""
  );
  assert.equal(normalizeUploadExtension(undefined), "");
});

test("new submission attachments use authenticated delivery", () => {
  assert.equal(
    getSubmissionAttachmentDeliveryMode(
      `${SUBMISSION_AUTHENTICATED_FOLDER}/11111111-1111-4111-8111-111111111111`
    ),
    "authenticated"
  );
  assert.equal(
    getSubmissionAttachmentDeliveryMode(
      "strus/submissions/legacy-file"
    ),
    "upload"
  );
});

test("total upload guard rejects buffered payloads over the backend cap", () => {
  assert.equal(
    isWithinSubmissionUploadTotalLimit([
      { size: SUBMISSION_MAX_TOTAL_UPLOAD_BYTES - 1 },
      { size: 1 },
    ]),
    true
  );
  assert.equal(
    isWithinSubmissionUploadTotalLimit([
      { size: SUBMISSION_MAX_TOTAL_UPLOAD_BYTES },
      { size: 1 },
    ]),
    false
  );
});

test("only the submission-number unique conflict is remapped to 409", () => {
  assert.equal(
    isSubmissionNumberConstraintTarget([
      "milestoneId",
      "submissionNumber",
    ]),
    true
  );
  assert.equal(
    isSubmissionNumberConstraintTarget(
      "milestone_submissions_milestoneId_submissionNumber_key"
    ),
    true
  );
  assert.equal(
    isSubmissionNumberConstraintTarget([
      "agreementParticipantId",
      "order",
    ]),
    false
  );
  assert.equal(isSubmissionNumberConstraintTarget(undefined), false);
});
