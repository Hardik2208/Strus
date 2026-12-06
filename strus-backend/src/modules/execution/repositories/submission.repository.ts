import { prisma } from "../../../core/database/prisma.js";
import { AppError } from "../../../core/errors/AppError.js";
import { ErrorCode } from "../../../core/errors/ErrorCodes.js";
import { buildPendingReviewsWhere } from "./pending-review-filter.js";

import type {
  Prisma,
  MilestoneSubmission,
} from "../../../generated/prisma/client.js";

export class SubmissionRepository {
  // ==================================================
  // Transaction Boundary
  // ==================================================

  /**
   * Opens a transaction for submission review orchestration. Keeping the
   * transaction boundary in the repository lets the service compose atomic
   * review operations without importing the global Prisma client.
   */
  static withTransaction<T>(
    callback: (tx: Prisma.TransactionClient) => Promise<T>
  ): Promise<T> {
    return prisma.$transaction(callback);
  }

  // ==================================================
  // Create Submission
  // ==================================================

  static create(
    tx: Prisma.TransactionClient,
    data: Prisma.MilestoneSubmissionCreateInput
  ): Promise<MilestoneSubmission> {
    return tx.milestoneSubmission.create({
      data,
    });
  }

  // ==================================================
  // Create Attachments
  // ==================================================

  static createAttachments(
    tx: Prisma.TransactionClient,
    data: Prisma.SubmissionAttachmentCreateManyInput[]
  ) {
    return tx.submissionAttachment.createMany({
      data,
    });
  }

  // ==================================================
  // Find Milestone
  // ==================================================

  static findMilestone(
    milestoneId: string
  ) {
    return prisma.milestone.findFirst({
      where: {
        id: milestoneId,
        deletedAt: null,
      },

      include: {
        agreementParticipant: true,

        project: {
          include: {
            agreement: {
              include: {
                participants: true,
              },
            },
          },
        },
      },
    });
  }

  // ==================================================
  // Latest Submission
  // ==================================================

  static findLatestSubmission(
    milestoneId: string,
    tx: Prisma.TransactionClient = prisma
  ) {
    return tx.milestoneSubmission.findFirst({
      where: {
        milestoneId,
        deletedAt: null,
      },

      orderBy: {
        submissionNumber: "desc",
      },
    });
  }

  // ==================================================
  // Find Submission
  // ==================================================

  static findById(
  submissionId: string
) {
  return prisma.milestoneSubmission.findFirst({
    where: {
      id: submissionId,

      deletedAt: null,
    },

    include: {
      milestone: true,

      attachments: true,

      submittedBy: {
        include: {
          profile: true,
        },
      },

      reviewedBy: {
        include: {
          profile: true,
        },
      },
    },
  });
}

  // ==================================================
  // Find Milestone Submissions
  // ==================================================

  static findMilestoneSubmissions(
    milestoneId: string
  ) {
    return prisma.milestoneSubmission.findMany({
      where: {
        milestoneId,
        deletedAt: null,
      },

      include: {
        attachments: true,

        submittedBy: {
          include: {
            profile: true,
          },
        },

        reviewedBy: {
          include: {
            profile: true,
          },
        },
      },

      orderBy: {
        submissionNumber: "desc",
      },
    });
  }

  // ==================================================
  // Find Attachments
  // ==================================================

  static findAttachments(
    submissionId: string
  ) {
    return prisma.submissionAttachment.findMany({
      where: {
        submissionId,
      },
    });
  }

  // ==================================================
  // Update Status
  // ==================================================

  static async updatePendingStatus(
    tx: Prisma.TransactionClient,
    submissionId: string,
    data: Prisma.MilestoneSubmissionUncheckedUpdateInput
  ): Promise<MilestoneSubmission> {
    const result =
      await tx.milestoneSubmission.updateMany({
        where: {
          id: submissionId,
          status: "SUBMITTED",
          reviewedAt: null,
          deletedAt: null,
        },
        data,
      });

    if (result.count !== 1) {
      throw new AppError(
        "Submission cannot be reviewed.",
        409,
        ErrorCode.CONFLICT
      );
    }

    return tx.milestoneSubmission.findUniqueOrThrow({
      where: {
        id: submissionId,
      },
    });
  }

  // ==================================================
  // Soft Delete
  // ==================================================

  static softDelete(
    tx: Prisma.TransactionClient,
    submissionId: string
  ) {
    return tx.milestoneSubmission.update({
      where: {
        id: submissionId,
      },

      data: {
        deletedAt: new Date(),
      },
    });
  }

  // ==================================================
// Pending Review
// ==================================================

static findPendingReview(
  submissionId: string
) {
  return prisma.milestoneSubmission.findFirst({
    where: {
      id: submissionId,

      deletedAt: null,
    },

    include: {
      milestone: {
        include: {
          project: {
            include: {
              workspace: true,
            },
          },

          agreementParticipant: true,
        },
      },

      submittedBy: {
        include: {
          profile: true,
        },
      },

      reviewedBy: {
        include: {
          profile: true,
        },
      },

      attachments: true,
    },
  });
}

// ==================================================
// Pending Workspace Reviews
// ==================================================

static findWorkspacePendingReviews(
  workspaceId: string,
  userId: string
) {
  return prisma.milestoneSubmission.findMany({
    where: buildPendingReviewsWhere(
      workspaceId,
      userId
    ),

    include: {
      milestone: true,

      submittedBy: {
        include: {
          profile: true,
        },
      },

      attachments: true,
    },

    orderBy: {
      submittedAt: "asc",
    },
  });
}
}