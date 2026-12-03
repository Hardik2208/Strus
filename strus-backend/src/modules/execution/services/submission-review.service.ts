import { prisma } from "../../../core/database/prisma.js";

import {
  ExecutionAuditAction,
  MilestoneStatus,
  SubmissionStatus,
} from "../../../generated/prisma/enums.js";
import { ProjectRepository } from "../../project/repositories/project.repository.js";
import { ProjectCache } from "../../project/cache/project.cache.js";
import { ProjectPermissionService } from "../../project/services/project-permission.service.js";

import {
  ProjectStatus,
} from "../../../generated/prisma/enums.js";
import { AppError } from "../../../core/errors/AppError.js";
import { ErrorCode } from "../../../core/errors/ErrorCodes.js";
import { SubmissionReviewSocket } from "../../../core/socket/submission-review.socket.js";
import { ExecutionPublisher } from "../../event/publishers/execution.publisher.js";
import { ProjectPublisher } from "../../event/publishers/project.publisher.js";
import type {
  ApproveSubmissionDto,
  RequestRevisionDto,
} from "../dtos/review-submission.dto.js";

import { SubmissionRepository } from "../repositories/submission.repository.js";
import { RevisionRequestRepository } from "../repositories/revision-request.repository.js";
import { ExecutionRepository } from "../repositories/execution.repository.js";
import { ExecutionAuditRepository } from "../repositories/execution-audit.repository.js";

import { SubmissionReviewValidator } from "../validators/submission-review.validator.js";

import { ExecutionPermissionService } from "./execution-permission.service.js";

import { SubmissionCache } from "../cache/submission.cache.js";
import { SubmissionReviewCache } from "../cache/submission-review.cache.js";
import { MilestoneCache } from "../cache/milestone.cache.js";
import { invalidateAfterCommit } from "../../../core/cache/invalidate-after-commit.js";
import {
  buildCompletedMilestoneUpdate,
  buildStartedMilestoneUpdate,
} from "../utils/milestone-progression.js";
import {
  buildRevisionLimitRejectionUpdates,
  buildRevisionRequestUpdates,
  nextRevisionNumber,
} from "../utils/submission-workflow.js";

export class SubmissionReviewService {
      // ==================================================
  // Get Reviewable Submission
  // ==================================================

  private static async getReviewableSubmission(
  submissionId: string,
  userId: string
) {
  const submission =
    await SubmissionRepository.findPendingReview(
      submissionId
    );

  if (!submission) {
    throw new AppError(
      "Submission not found.",
      404,
      ErrorCode.SUBMISSION_NOT_FOUND
    );
  }

  await ExecutionPermissionService.ensureExecutionAccess(
    submission.milestone.projectId,
    userId
  );

  // Approval and revision are Project Client-only operations. Workspace
  // roles and assigned professionals must not be able to review their own
  // submitted work.
  if (
    submission.milestone.project.createdById !== userId
  ) {
    throw new AppError(
      "Only the project client can review this submission.",
      403,
      ErrorCode.INSUFFICIENT_PERMISSIONS
    );
  }

  SubmissionReviewValidator.ensureReviewable(
    submission.reviewedAt
  );

  if (
  submission.status !==
  SubmissionStatus.SUBMITTED
) {
  throw new AppError(
    "Submission cannot be reviewed.",
    400,
    ErrorCode.INVALID_SUBMISSION_REVIEW
  );
}

  if (
    submission.milestone.status !==
    MilestoneStatus.SUBMITTED
  ) {
    throw new AppError(
      "Milestone is not awaiting review.",
      400,
      ErrorCode.INVALID_SUBMISSION_REVIEW
    );
  }

  return submission;
}

    // ==================================================
  // Approve Submission
  // ==================================================

  static async approve(
  submissionId: string,
  userId: string,
  dto: ApproveSubmissionDto
) {
  const submission =
    await this.getReviewableSubmission(
      submissionId,
      userId
    );

  SubmissionReviewValidator.validateApproval(
    dto
  );

  const result =
    await prisma.$transaction(
      async (tx) => {
        // No-op status claim: terminal projects cannot be reviewed or mutated.
        await ProjectRepository.updateStatus(
          tx,
          submission.milestone.projectId,
          ProjectStatus.ACTIVE,
          [ProjectStatus.ACTIVE]
        );

        const reviewedSubmission =
          await SubmissionRepository.updatePendingStatus(
            tx,
            submissionId,
            {
              status:
                SubmissionStatus.APPROVED,

              reviewedAt:
                new Date(),

              reviewedById: userId,
            }
          );

        await ExecutionRepository.updateMilestone(
          tx,
          submission.milestone.id,
          buildCompletedMilestoneUpdate(
            userId,
            new Date()
          ),
          [MilestoneStatus.SUBMITTED]
        );

        const hasIncompleteMilestones =
  await ExecutionRepository.hasIncompleteMilestones(
    tx,
    submission.milestone.projectId
  );

const projectCompleted =
  !hasIncompleteMilestones;

if (projectCompleted) {
  await ProjectRepository.updateStatus(
    tx,
    submission.milestone.projectId,
    ProjectStatus.COMPLETED,
    [ProjectStatus.ACTIVE]
  );
}

        let startedMilestone = null;

const nextMilestone =
  await ExecutionRepository.findNextMilestone(
    tx,
    submission.milestone.projectId,
    submission.milestone.agreementParticipantId,
    submission.milestone.order
  );

if (
  nextMilestone &&
  nextMilestone.status ===
    MilestoneStatus.NOT_STARTED
) {
  startedMilestone =
    await ExecutionRepository.updateMilestone(
      tx,
      nextMilestone.id,
      buildStartedMilestoneUpdate(
        userId,
        new Date()
      ),
      [MilestoneStatus.NOT_STARTED]
    );
}

        await ExecutionAuditRepository.create(
          tx,
          {
            project: {
              connect: {
                id:
                  submission.milestone.projectId,
              },
            },

            actor: {
              connect: {
                id: userId,
              },
            },

            milestone: {
              connect: {
                id:
                  submission.milestone.id,
              },
            },

            action:
              ExecutionAuditAction.MILESTONE_APPROVED,

            metadata: {
              submissionId,
            },
          }
        );

        if (startedMilestone) {
          await ExecutionAuditRepository.create(
            tx,
            {
              project: {
                connect: {
                  id: submission.milestone.projectId,
                },
              },

              actor: {
                connect: {
                  id: userId,
                },
              },

              milestone: {
                connect: {
                  id: startedMilestone.id,
                },
              },

              action:
                ExecutionAuditAction.MILESTONE_STARTED,

              metadata: {
                submissionId,
                previousMilestoneId:
                  submission.milestone.id,
              },
            }
          );
        }

        const hydratedSubmission =
  await SubmissionRepository.findById(
    reviewedSubmission.id
  );

if (!hydratedSubmission) {
  throw new AppError(
    "Submission not found.",
    404,
    ErrorCode.SUBMISSION_NOT_FOUND
  );
}

return {

  submission: hydratedSubmission,

  completedMilestone:
    submission.milestone,

  startedMilestone,

  projectCompleted,

};
      }
    );

  await invalidateAfterCommit(
    "submission-review.invalidate",
    [
      () =>
        SubmissionCache.invalidate(
          submission.id,
          submission.milestone.id
        ),
      () =>
        SubmissionReviewCache.invalidate(
          submission.id,
          submission.milestone.project.workspaceId
        ),
      () =>
        MilestoneCache.invalidateMilestone(
          submission.milestone.id
        ),
      () =>
        MilestoneCache.invalidateExecutionPlan(
          submission.milestone.projectId
        ),
      () =>
        ProjectCache.syncProject(
          submission.milestone.projectId
        ),
    ]
  );

  SubmissionReviewSocket.emitSubmissionApproved(
  submission.milestone.project.workspaceId,
  submission.id,
  submission.milestone.id
);

SubmissionReviewSocket.emitPendingReviewUpdated(
  submission.milestone.project.workspaceId
);

  await ExecutionPublisher.publishMilestoneCompleted({
    createdById: userId,
    projectId: result.completedMilestone.projectId,
    milestoneId: result.completedMilestone.id,
    agreementParticipantId:
      result.completedMilestone.agreementParticipantId,
  });

  if (result.startedMilestone) {
    await ExecutionPublisher.publishMilestoneStarted({
      createdById: userId,
      projectId: result.startedMilestone.projectId,
      milestoneId: result.startedMilestone.id,
      agreementParticipantId:
        result.startedMilestone.agreementParticipantId,
    });
  }

  if (result.projectCompleted) {
    await ProjectPublisher.publishProjectCompleted({
      createdById: userId,
      projectId: submission.milestone.projectId,
    });
  }

  return result;
}

    // ==================================================
  // Request Revision
  // ==================================================

  static async requestRevision(
    submissionId: string,
    userId: string,
    dto: RequestRevisionDto
  ) {
    const submission =
      await this.getReviewableSubmission(
        submissionId,
        userId
      );

    SubmissionReviewValidator.validateRevision(
      dto
    );

    const outcome = await prisma.$transaction(
      async (tx) => {
        // No-op status claim: terminal projects cannot request revisions.
        await ProjectRepository.updateStatus(
          tx,
          submission.milestone.projectId,
          ProjectStatus.ACTIVE,
          [ProjectStatus.ACTIVE]
        );

        const revisionLimitReached =
          submission.milestone.revisionCount >=
          submission.milestone.revisionLimit;

        if (revisionLimitReached) {
          const rejection =
            buildRevisionLimitRejectionUpdates(
              new Date(),
              userId
            );

          await SubmissionRepository.updatePendingStatus(
            tx,
            submission.id,
            rejection.submission
          );

          await ExecutionRepository.updateMilestone(
            tx,
            submission.milestone.id,
            rejection.milestone,
            [MilestoneStatus.SUBMITTED]
          );

          await ExecutionAuditRepository.create(
            tx,
            {
              project: {
                connect: {
                  id:
                    submission.milestone.projectId,
                },
              },
              actor: {
                connect: {
                  id: userId,
                },
              },
              milestone: {
                connect: {
                  id:
                    submission.milestone.id,
                },
              },
              action:
                ExecutionAuditAction.REVISION_LIMIT_REACHED,
              metadata: {
                submissionId:
                  submission.id,
                revisionCount:
                  submission.milestone.revisionCount,
                revisionLimit:
                  submission.milestone.revisionLimit,
              },
            }
          );

          await ExecutionAuditRepository.create(
            tx,
            {
              project: {
                connect: {
                  id:
                    submission.milestone.projectId,
                },
              },
              actor: {
                connect: {
                  id: userId,
                },
              },
              milestone: {
                connect: {
                  id:
                    submission.milestone.id,
                },
              },
              action:
                ExecutionAuditAction.MILESTONE_REJECTED,
              metadata: {
                submissionId:
                  submission.id,
                reason:
                  "Revision limit reached before a further revision could be requested.",
              },
            }
          );

          return {
            limitReached: true,
            revision: null,
          };
        }

        const latestRevision =
          await RevisionRequestRepository.findLatest(
            submission.milestone.id
          );

        const revisionNumber =
          nextRevisionNumber(
            latestRevision?.revisionNumber
          );

        await RevisionRequestRepository.create(
          tx,
          {
            submission: {
              connect: {
                id: submission.id,
              },
            },

            milestone: {
              connect: {
                id:
                  submission.milestone.id,
              },
            },

            requestedBy: {
              connect: {
                id: userId,
              },
            },

            content:
              dto.content.trim(),

            revisionNumber,
          }
        );

        const updates =
          buildRevisionRequestUpdates(
            new Date(),
            userId
          );

        await SubmissionRepository.updatePendingStatus(
          tx,
          submission.id,
          updates.submission
        );

        await ExecutionRepository.updateMilestone(
          tx,
          submission.milestone.id,
          updates.milestone,
          [MilestoneStatus.SUBMITTED]
        );

        await ExecutionAuditRepository.create(
          tx,
          {
            project: {
              connect: {
                id:
                  submission.milestone.projectId,
              },
            },

            actor: {
              connect: {
                id: userId,
              },
            },

            milestone: {
              connect: {
                id:
                  submission.milestone.id,
              },
            },

            action:
              ExecutionAuditAction.REVISION_REQUESTED,

            metadata: {
              submissionId:
                submission.id,

              revisionNumber,
            },
          }
        );

        const createdRevision =
          await RevisionRequestRepository.findBySubmission(
            tx,
            submission.id
          );

        if (!createdRevision) {
          throw new AppError(
            "Revision request could not be retrieved.",
            500,
            ErrorCode.INTERNAL_SERVER_ERROR
          );
        }

        return {
          limitReached: false,
          revision: createdRevision,
        };
      }
    );

    await invalidateAfterCommit(
      "submission-review.invalidate",
      [
        () =>
          SubmissionCache.invalidate(
            submission.id,
            submission.milestone.id
          ),
        () =>
          SubmissionReviewCache.invalidate(
            submission.id,
            submission.milestone.project.workspaceId
          ),
        () =>
          MilestoneCache.invalidateMilestone(
            submission.milestone.id
          ),
        () =>
          MilestoneCache.invalidateExecutionPlan(
            submission.milestone.projectId
          ),
        () =>
          ProjectCache.syncProject(
            submission.milestone.projectId
          ),
      ]
    );

    SubmissionReviewSocket.emitPendingReviewUpdated(
      submission.milestone.project.workspaceId
    );

    if (outcome.limitReached || !outcome.revision) {
      // The controller cannot publish after this 409, so the rejection
      // notification must be queued here after the transaction committed.
      await ExecutionPublisher.publishMilestoneRejected(
        {
          createdById: userId,
          projectId: submission.milestone.projectId,
          milestoneId: submission.milestone.id,
          agreementParticipantId:
            submission.milestone.agreementParticipantId,
        },
        {
          jobId: `evt_milestone_rejected_${submission.id}`,
        }
      );

      throw new AppError(
        "Revision limit has been reached. The submission was rejected and negotiation is now available.",
        409,
        ErrorCode.REVISION_LIMIT_REACHED
      );
    }

    const revision = outcome.revision;

    SubmissionReviewSocket.emitRevisionRequested(
      submission.milestone.project.workspaceId,
      submission.id,
      submission.milestone.id
    );

    return revision;
}

  // ==================================================
  // Pending Reviews
  // ==================================================

  static async getPendingReviews(
  workspaceId: string,
  userId: string
) {
  // Authorization must run before any cache or repository read. Pending
  // reviews contain attachment URLs and are client-scoped, so a workspace-wide
  // cache key would leak one client's submissions to every workspace member.
  await ProjectPermissionService.ensureWorkspaceMember(
    workspaceId,
    userId
  );

  return SubmissionRepository.findWorkspacePendingReviews(
    workspaceId,
    userId
  );
}

// ==================================================
// Auto Approve Submission
// ==================================================

static async autoApprove(
  submissionId: string
) {
  const submission =
    await SubmissionRepository.findPendingReview(
      submissionId
    );

  if (!submission) {
    return;
  }

  if (
    submission.reviewedAt ||
    submission.status !==
      SubmissionStatus.SUBMITTED
  ) {
    return;
  }

  const result =
    await prisma.$transaction(
      async (tx) => {
        // No-op status claim: terminal projects cannot be auto-approved.
        await ProjectRepository.updateStatus(
          tx,
          submission.milestone.projectId,
          ProjectStatus.ACTIVE,
          [ProjectStatus.ACTIVE]
        );

        const reviewedSubmission =
          await SubmissionRepository.updatePendingStatus(
            tx,
            submission.id,
            {
              status:
                SubmissionStatus.APPROVED,

              reviewedAt:
                new Date(),
            }
          );

        await ExecutionRepository.updateMilestone(
          tx,
          submission.milestone.id,
          buildCompletedMilestoneUpdate(
            submission.submittedBy.id,
            new Date()
          ),
          [MilestoneStatus.SUBMITTED]
        );

        const hasIncompleteMilestones =
  await ExecutionRepository.hasIncompleteMilestones(
    tx,
    submission.milestone.projectId
  );

const projectCompleted =
  !hasIncompleteMilestones;

if (projectCompleted) {
  await ProjectRepository.updateStatus(
    tx,
    submission.milestone.projectId,
    ProjectStatus.COMPLETED,
    [ProjectStatus.ACTIVE]
  );
}

        let startedMilestone = null;

        const nextMilestone =
          await ExecutionRepository.findNextMilestone(
            tx,
            submission.milestone.projectId,
            submission.milestone
              .agreementParticipantId,
            submission.milestone.order
          );

        if (
          nextMilestone &&
          nextMilestone.status ===
            MilestoneStatus.NOT_STARTED
        ) {
          startedMilestone =
            await ExecutionRepository.updateMilestone(
              tx,
              nextMilestone.id,
              buildStartedMilestoneUpdate(
                submission.submittedBy.id,
                new Date()
              ),
              [MilestoneStatus.NOT_STARTED]
            );
        }

        await ExecutionAuditRepository.create(
          tx,
          {
            project: {
              connect: {
                id:
                  submission.milestone.projectId,
              },
            },

            actor: {
              connect: {
                id: submission.submittedBy.id,
              },
            },

            milestone: {
              connect: {
                id:
                  submission.milestone.id,
              },
            },

            action:
              ExecutionAuditAction.MILESTONE_APPROVED,

            metadata: {
              submissionId:
                submission.id,

              autoApproved: true,
            },
          }
        );

        if (startedMilestone) {
          await ExecutionAuditRepository.create(
            tx,
            {
              project: {
                connect: {
                  id: submission.milestone.projectId,
                },
              },

              actor: {
                connect: {
                  id: submission.submittedBy.id,
                },
              },

              milestone: {
                connect: {
                  id: startedMilestone.id,
                },
              },

              action:
                ExecutionAuditAction.MILESTONE_STARTED,

              metadata: {
                submissionId: submission.id,
                previousMilestoneId:
                  submission.milestone.id,
                autoApproved: true,
              },
            }
          );
        }

        const hydratedSubmission =
          await SubmissionRepository.findById(
            reviewedSubmission.id
          );

        if (!hydratedSubmission) {
          throw new AppError(
            "Submission not found.",
            404,
            ErrorCode.SUBMISSION_NOT_FOUND
          );
        }

        return {
          submission: hydratedSubmission,

          completedMilestone:
            submission.milestone,

          startedMilestone,

          projectCompleted,
        };
      }
    );

  await invalidateAfterCommit(
    "submission-review.invalidate",
    [
      () =>
        SubmissionCache.invalidate(
          submission.id,
          submission.milestone.id
        ),
      () =>
        SubmissionReviewCache.invalidate(
          submission.id,
          submission.milestone.project.workspaceId
        ),
      () =>
        MilestoneCache.invalidateMilestone(
          submission.milestone.id
        ),
      () =>
        MilestoneCache.invalidateExecutionPlan(
          submission.milestone.projectId
        ),
      () =>
        ProjectCache.syncProject(
          submission.milestone.projectId
        ),
    ]
  );

  SubmissionReviewSocket.emitSubmissionApproved(
    submission.milestone.project.workspaceId,
    submission.id,
    submission.milestone.id
  );

  SubmissionReviewSocket.emitPendingReviewUpdated(
    submission.milestone.project.workspaceId
  );

  await ExecutionPublisher.publishMilestoneCompleted({
    createdById:
      submission.milestone.project.createdById,

    projectId:
      result.completedMilestone.projectId,

    milestoneId:
      result.completedMilestone.id,

    agreementParticipantId:
      result.completedMilestone
        .agreementParticipantId,
  });

  if (result.startedMilestone) {
    await ExecutionPublisher.publishMilestoneStarted({
      createdById:
        submission.milestone.project.createdById,

      projectId:
        result.startedMilestone.projectId,

      milestoneId:
        result.startedMilestone.id,

      agreementParticipantId:
        result.startedMilestone
          .agreementParticipantId,
    });
  }

  if (result.projectCompleted) {
    await ProjectPublisher.publishProjectCompleted({
      createdById:
        submission.milestone.project.createdById,

      projectId:
        submission.milestone.projectId,
    });
  }

  return result.submission;
}
}