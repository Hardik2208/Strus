import { randomUUID } from "node:crypto";

import { prisma } from "../../../core/database/prisma.js";
import { Prisma } from "../../../generated/prisma/client.js";

import {
  ExecutionAuditAction,
  ProjectStatus,
  SubmissionAttachmentType,
  SubmissionStatus,
} from "../../../generated/prisma/enums.js";

import {
  MilestoneStatus,
} from "../../../generated/prisma/enums.js";

import { AppError } from "../../../core/errors/AppError.js";
import { ErrorCode } from "../../../core/errors/ErrorCodes.js";

import { CloudinaryService } from "../../../core/storage/cloudinary.service.js";

import type { CreateMilestoneSubmissionDto } from "../dtos/create-milestone-submission.dto.js";

import { SubmissionRepository } from "../repositories/submission.repository.js";
import { ExecutionRepository } from "../repositories/execution.repository.js";
import { ExecutionAuditRepository } from "../repositories/execution-audit.repository.js";
import { determineSubmissionTiming } from "../utils/milestone-extension-workflow.js";
import { canReadMilestone } from "../utils/milestone-progression.js";
import {
  getSubmissionAttachmentDeliveryMode,
  isAssignedSubmissionProfessional,
  isBlockingSubmissionStatus,
  isMilestoneAcceptingSubmissions,
  isSubmissionNumberConstraintTarget,
  nextSubmissionNumber,
  normalizeUploadExtension,
  SUBMISSION_AUTHENTICATED_FOLDER,
} from "../utils/submission-workflow.js";
import { sanitizeAssetFileName } from "../utils/asset-workflow.js";
import { ExecutionPermissionService } from "./execution-permission.service.js";
import { RevisionRequestRepository } from "../repositories/revision-request.repository.js";

import { ProjectRepository } from "../../project/repositories/project.repository.js";
import { SubmissionValidator } from "../validators/submission.validator.js";

import { SubmissionCache } from "../cache/submission.cache.js";
import { SubmissionReviewCache } from "../cache/submission-review.cache.js";
import { MilestoneCache } from "../cache/milestone.cache.js";
import { ProjectCache } from "../../project/cache/project.cache.js";
import { invalidateAfterCommit } from "../../../core/cache/invalidate-after-commit.js";
import {
  DEFAULT_UPLOAD_CONCURRENCY,
  withConcurrency,
} from "../../../core/utils/concurrency.js";

export class SubmissionService {
  // ==================================================
  // Upload Attachments
  // ==================================================

  private static async uploadAttachments(
  files?: Express.Multer.File[]
) {
  const attachments = files ?? [];

  if (attachments.length === 0) {
    return [];
  }

  const uploaded: Array<{
    upload: Awaited<
      ReturnType<typeof CloudinaryService.upload>
    >;
    file: Express.Multer.File;
  }> = [];

  try {
    const results = await withConcurrency(
      attachments,
      async (file) => {
        const upload =
          await CloudinaryService.upload(file.buffer, {
            folder: SUBMISSION_AUTHENTICATED_FOLDER,
            // Server-generated public ID; never trust a client filename.
            publicId: randomUUID(),
            resourceType: this.determineResourceType(
              file.mimetype
            ),
            // Authenticated resources cannot be fetched by permanent URL.
            type: "authenticated",
          });

        return { upload, file };
      },
      DEFAULT_UPLOAD_CONCURRENCY
    );

    // Collect successful uploads in input order for cleanup on failure.
    for (const result of results) {
      if (result.error === null && result.value) {
        uploaded.push(result.value);
      }
    }

    const firstError = results.find((r) => r.error !== null);

    if (firstError) {
      await this.cleanupUploads(uploaded);
      throw firstError.error;
    }

    return uploaded;
  } catch (error) {
    await this.cleanupUploads(uploaded);
    throw error;
  }
}

  // ==================================================
  // Cleanup Uploads
  // ==================================================

  private static async cleanupUploads(
  uploads: Array<{
    upload: Awaited<
      ReturnType<typeof CloudinaryService.upload>
    >;
  }>
): Promise<void> {
  await Promise.all(
    uploads.map(async ({ upload }) => {
      if (!upload.publicId) {
        return;
      }

      await CloudinaryService.delete(
        upload.publicId,
        this.normalizeCloudinaryResourceType(
          upload.resourceType
        ),
        "authenticated"
      );
    })
  );
}

  // ==================================================
  // Resource Type
  // ==================================================

  private static determineResourceType(
    mimeType: string
  ): "image" | "video" | "raw" {
    if (
      mimeType.startsWith(
        "image/"
      )
    ) {
      return "image";
    }

    if (
      mimeType.startsWith(
        "video/"
      )
    ) {
      return "video";
    }

    return "raw";
  }

  private static normalizeCloudinaryResourceType(
    resourceType: string
  ): "image" | "video" | "raw" {
    if (
      resourceType === "image" ||
      resourceType === "video"
    ) {
      return resourceType;
    }

    return "raw";
  }

  // ==================================================
  // Attachment Type
  // ==================================================

  private static determineAttachmentType(
    mimeType: string
  ): SubmissionAttachmentType {
    if (
      mimeType.startsWith(
        "image/"
      )
    ) {
      return SubmissionAttachmentType.IMAGE;
    }

    if (
      mimeType.startsWith(
        "video/"
      )
    ) {
      return SubmissionAttachmentType.VIDEO;
    }

    if (
      mimeType.includes(
        "zip"
      ) ||
      mimeType.includes(
        "rar"
      ) ||
      mimeType.includes(
        "7z"
      )
    ) {
      return SubmissionAttachmentType.ARCHIVE;
    }

    if (
      mimeType.includes(
        "pdf"
      ) ||
      mimeType.includes(
        "word"
      ) ||
      mimeType.includes(
        "excel"
      ) ||
      mimeType.includes(
        "presentation"
      ) ||
      mimeType.startsWith(
        "text/"
      )
    ) {
      return SubmissionAttachmentType.DOCUMENT;
    }

    return SubmissionAttachmentType.OTHER;
  }

    // ==================================================
  // Create Submission
  // ==================================================

  static async create(
  milestoneId: string,
  userId: string,
  dto: CreateMilestoneSubmissionDto,
  files: Express.Multer.File[]
) {
  const milestone =
    await SubmissionRepository.findMilestone(
      milestoneId
    );

  if (!milestone) {
    throw new AppError(
      "Milestone not found.",
      404,
      ErrorCode.MILESTONE_NOT_FOUND
    );
  }

  await ExecutionPermissionService.ensureExecutionAccess(
    milestone.projectId,
    userId
  );

  SubmissionValidator.validate(
    dto.content,
    files
  );

  if (
    !isAssignedSubmissionProfessional(
      milestone.agreementParticipant.userId,
      userId
    )
  ) {
    throw new AppError(
      "Only the assigned professional can submit work.",
      403,
      ErrorCode.FORBIDDEN
    );
  }

  if (
    !isMilestoneAcceptingSubmissions(
      milestone.status,
      milestone.startedAt
    )
  ) {
    throw new AppError(
      "Milestone is not accepting submissions.",
      400,
      ErrorCode.INVALID_SUBMISSION
    );
  }

  const startedAt = milestone.startedAt;

  if (!startedAt) {
    throw new AppError(
      "Milestone has not started.",
      400,
      ErrorCode.INVALID_SUBMISSION
    );
  }

  const latestSubmission =
    await SubmissionRepository.findLatestSubmission(
      milestoneId
    );

  if (
    latestSubmission &&
    isBlockingSubmissionStatus(
      latestSubmission.status
    )
  ) {
    throw new AppError(
      "The previous submission is still under review.",
      400,
      ErrorCode.SUBMISSION_UNDER_REVIEW
    );
  }

  const uploadedAttachments =
    await this.uploadAttachments(
      files
    );
  const submittedAt = new Date();

  let submissionCommitted = false;

  try {
    const result = await prisma.$transaction(
      async (tx) => {
        // No-op status claim: only an ACTIVE project may accept a submission.
        // A terminal status change wins the same conditional update.
        await ProjectRepository.updateStatus(
          tx,
          milestone.projectId,
          ProjectStatus.ACTIVE,
          [ProjectStatus.ACTIVE]
        );

        const claimedMilestone =
          await ExecutionRepository.updateMilestone(
            tx,
            milestoneId,
            {
              status:
                MilestoneStatus.SUBMITTED,
              submittedAt,
              updatedById: userId,
            },
            [MilestoneStatus.IN_PROGRESS]
          );

        if (!claimedMilestone.startedAt) {
          throw new AppError(
            "Milestone has not started.",
            400,
            ErrorCode.INVALID_SUBMISSION
          );
        }

        const latestSubmissionInTransaction =
          await SubmissionRepository.findLatestSubmission(
            milestoneId,
            tx
          );

        if (
          isBlockingSubmissionStatus(
            latestSubmissionInTransaction?.status
          )
        ) {
          throw new AppError(
            "The previous submission is still under review.",
            409,
            ErrorCode.SUBMISSION_UNDER_REVIEW
          );
        }

        const timing =
          determineSubmissionTiming(
            submittedAt,
            claimedMilestone.startedAt,
            claimedMilestone.allocatedDays,
            claimedMilestone.extensionDays
          );

        const submission =
          await SubmissionRepository.create(
            tx,
            {
              milestone: {
                connect: {
                  id: milestoneId,
                },
              },

              submittedBy: {
                connect: {
                  id: userId,
                },
              },

              submissionNumber:
                nextSubmissionNumber(
                  latestSubmissionInTransaction?.submissionNumber
                ),

              content:
                dto.content?.trim(),

              status:
                SubmissionStatus.SUBMITTED,

              timing,

              submittedAt,
            }
          );

        if (
          uploadedAttachments.length >
          0
        ) {
          await SubmissionRepository.createAttachments(
            tx,
            uploadedAttachments.map(
              ({
                upload,
                file,
              }) => ({
                submissionId:
                  submission.id,

                publicId:
                  upload.publicId,

                url:
                  upload.url,

                originalName:
                  sanitizeAssetFileName(
                    file.originalname
                  ),

                mimeType:
                  file.mimetype,

                extension:
                  normalizeUploadExtension(
                    upload.format
                  ),

                attachmentType:
                  this.determineAttachmentType(
                    file.mimetype
                  ),

                size: BigInt(
                  upload.bytes
                ),
              })
            )
          );
        }

        await ExecutionAuditRepository.create(
          tx,
          {
            project: {
              connect: {
                id: milestone.projectId,
              },
            },

            actor: {
              connect: {
                id: userId,
              },
            },

            milestone: {
              connect: {
                id: milestoneId,
              },
            },

            action:
              ExecutionAuditAction.MILESTONE_SUBMITTED,

            metadata: {
              submissionId:
                submission.id,

              submissionNumber:
                submission.submissionNumber,

              attachments:
                uploadedAttachments.length,

              timing,

              extensionDays:
                claimedMilestone.extensionDays,
            },
          }
        );

        return {
          submission,
          projectId: milestone.projectId,
          agreementParticipantId:
            milestone.agreementParticipantId,
          workspaceId: milestone.project.workspaceId,
        };
      }
    );

    submissionCommitted = true;

    const hydratedSubmission =
      await SubmissionRepository.findById(
        result.submission.id
      );

    if (!hydratedSubmission) {
      throw new AppError(
        "Submission could not be retrieved.",
        500,
        ErrorCode.SUBMISSION_NOT_FOUND
      );
    }

    const response = {
      ...result,
      submission: hydratedSubmission,
    };

    await invalidateAfterCommit(
      "submission.invalidate",
      [
        () =>
          SubmissionCache.invalidate(
            response.submission.id,
            milestoneId
          ),
        () =>
          SubmissionReviewCache.invalidate(
            response.submission.id,
            response.workspaceId
          ),
        () =>
          MilestoneCache.invalidateMilestone(
            milestoneId
          ),
        () =>
          MilestoneCache.invalidateExecutionPlan(
            response.projectId
          ),
        () =>
          ProjectCache.invalidate(
            response.projectId
          ),
        () =>
          ProjectCache.invalidateRelatedDashboards(
            response.projectId
          ),
      ]
    );

    return response;
  } catch (error) {
    if (!submissionCommitted) {
      await this.cleanupUploads(
        uploadedAttachments
      );
    }

    if (
      error instanceof
        Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002" &&
      isSubmissionNumberConstraintTarget(
        error.meta?.target
      )
    ) {
      throw new AppError(
        "The previous submission is still under review.",
        409,
        ErrorCode.SUBMISSION_UNDER_REVIEW
      );
    }

    throw error;
  }
}

    // ==================================================
  // Get Submission
  // ==================================================

  static async getSubmission(
    submissionId: string,
    userId: string
  ) {
    const submission =
      await SubmissionRepository.findById(
        submissionId
      );

    if (!submission) {
      throw new AppError(
        "Submission not found.",
        404,
        ErrorCode.SUBMISSION_NOT_FOUND
      );
    }

    const { scope } =
      await ExecutionPermissionService.getExecutionViewerScope(
        submission.milestone.projectId,
        userId
      );

    if (
      !canReadMilestone(
        scope,
        submission.milestone.agreementParticipantId
      )
    ) {
      throw new AppError(
        "Access denied.",
        403,
        ErrorCode.INSUFFICIENT_PERMISSIONS
      );
    }

    return submission;
  }

  // ==================================================
  // List Milestone Submissions
  // ==================================================

  static async listMilestoneSubmissions(
    milestoneId: string,
    userId: string
  ) {
    const milestone =
      await SubmissionRepository.findMilestone(
        milestoneId
      );

    if (!milestone) {
      throw new AppError(
        "Milestone not found.",
        404,
        ErrorCode.MILESTONE_NOT_FOUND
      );
    }

    const { scope } =
      await ExecutionPermissionService.getExecutionViewerScope(
        milestone.projectId,
        userId
      );

    if (
      !canReadMilestone(
        scope,
        milestone.agreementParticipantId
      )
    ) {
      throw new AppError(
        "Access denied.",
        403,
        ErrorCode.INSUFFICIENT_PERMISSIONS
      );
    }

    return SubmissionRepository.findMilestoneSubmissions(
      milestoneId
    );
  }

  // ==================================================
  // List Milestone Revision Requests
  // ==================================================

  static async listMilestoneRevisions(
    milestoneId: string,
    userId: string
  ) {
    const milestone =
      await SubmissionRepository.findMilestone(
        milestoneId
      );

    if (!milestone) {
      throw new AppError(
        "Milestone not found.",
        404,
        ErrorCode.MILESTONE_NOT_FOUND
      );
    }

    const { scope } =
      await ExecutionPermissionService.getExecutionViewerScope(
        milestone.projectId,
        userId
      );

    if (
      !canReadMilestone(
        scope,
        milestone.agreementParticipantId
      )
    ) {
      throw new AppError(
        "Access denied.",
        403,
        ErrorCode.INSUFFICIENT_PERMISSIONS
      );
    }

    return RevisionRequestRepository.findMilestoneRevisions(
      milestoneId
    );
  }

  // ==================================================
  // Authorized Attachment URL
  // ==================================================

  static async getAttachmentAccessUrl(
    submissionId: string,
    attachmentId: string,
    userId: string
  ) {
    const submission =
      await this.getSubmission(
        submissionId,
        userId
      );

    const attachment =
      submission.attachments.find(
        (item) => item.id === attachmentId
      );

    if (!attachment) {
      throw new AppError(
        "Submission attachment not found.",
        404,
        ErrorCode.INVALID_SUBMISSION
      );
    }

    return CloudinaryService.createSignedAccessUrl(
      attachment.publicId,
      normalizeUploadExtension(attachment.extension),
      attachment.mimeType,
      getSubmissionAttachmentDeliveryMode(
        attachment.publicId
      )
    );
  }
}