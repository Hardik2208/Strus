import { prisma } from "../../../core/database/prisma.js";
import { AppError } from "../../../core/errors/AppError.js";
import { ErrorCode } from "../../../core/errors/ErrorCodes.js";

import type { Prisma } from "../../../generated/prisma/client.js";

import {
  MilestoneStatus,
} from "../../../generated/prisma/enums.js";

import { SubmissionRepository } from "../../execution/repositories/submission.repository.js";
import { MilestoneExtensionRepository } from "../../execution/repositories/milestone-extension.repository.js";

export class NegotiationHelperRepository {

  // ==================================================
  // Milestone
  // ==================================================

  static async findMilestoneForNegotiation(
    milestoneId: string,
    db: Prisma.TransactionClient | typeof prisma = prisma
  ) {
    return db.milestone.findFirst({

      where: {
        id: milestoneId,
        deletedAt: null,
      },

      include: {

        project: {

          select: {

            id: true,

            createdById: true,

            title: true,

            status: true,

          },

        },

        agreementParticipant: {

          include: {

            agreement: {

              select: {

                id: true,

                projectId: true,

              },

            },

            user: {

              include: {

                profile: true,

              },

            },

          },

        },

      },

    });

  }

  // ==================================================
  // Update Milestone Status
  // ==================================================

  static async updateMilestoneStatus(
    tx: Prisma.TransactionClient,
    milestoneId: string,
    status: MilestoneStatus,
    expectedStatuses?: MilestoneStatus[]
  ) {

    if (!expectedStatuses) {
      return tx.milestone.update({

        where: {
          id: milestoneId,
          deletedAt: null,
        },

        data: {
          status,
        },

      });
    }

    const result =
      await tx.milestone.updateMany({

        where: {
          id: milestoneId,
          deletedAt: null,
          status: {
            in: expectedStatuses,
          },
        },

        data: {
          status,
        },

      });

    if (result.count !== 1) {
      throw new AppError(
        "Milestone is no longer in the expected state.",
        409,
        ErrorCode.CONFLICT
      );
    }

    return tx.milestone.findFirstOrThrow({
      where: {
        id: milestoneId,
        deletedAt: null,
      },
    });

  }

  // ==================================================
  // Latest Submission
  // ==================================================

  static async findLatestSubmission(
    milestoneId: string,
    db: Prisma.TransactionClient | typeof prisma = prisma
  ) {

    return SubmissionRepository.findLatestSubmission(
      milestoneId,
      db
    );

  }

  // ==================================================
  // Latest Approved Extension
  // ==================================================

  static async findLatestApprovedExtension(
    milestoneId: string
  ) {

    return MilestoneExtensionRepository.findLatestApproved(
      milestoneId
    );

  }

  // ==================================================
  // Project Client
  // ==================================================

  static async findProjectClient(
    projectId: string
  ) {

    return prisma.project.findUnique({

      where: {
        id: projectId,
      },

      select: {

        id: true,

        createdById: true,

      },

    });

  }

  // ==================================================
  // Agreement Participant By User
  // ==================================================

  static async findParticipantByUser(
    agreementId: string,
    userId: string
  ) {

    return prisma.agreementParticipant.findFirst({

      where: {

        agreementId,

        userId,

      },

    });

  }

  // ==================================================
  // Find Negotiation Owner
  // ==================================================

  static async isNegotiationProfessional(
    milestoneId: string,
    userId: string
  ) {

    const milestone =
      await prisma.milestone.findFirst({

        where: {
          id: milestoneId,
          deletedAt: null,
        },

        select: {

          agreementParticipant: {

            select: {

              userId: true,

            },

          },

        },

      });

    return (
      milestone?.agreementParticipant.userId ===
      userId
    );

  }

  // ==================================================
// Find Milestone
// ==================================================

static async findMilestone(
  milestoneId: string,
  db: Prisma.TransactionClient | typeof prisma = prisma
) {

  return db.milestone.findFirst({

    where: {
      id: milestoneId,
      deletedAt: null,
    },

  });

}

// ==================================================
// Find Milestone For Party Authorization
// ==================================================

static async findMilestoneForPartyCheck(
  milestoneId: string,
  db: Prisma.TransactionClient | typeof prisma = prisma
) {

  return db.milestone.findFirst({

    where: {
      id: milestoneId,
      deletedAt: null,
    },

    include: {

      project: {
        select: {
          id: true,
          createdById: true,
        },
      },

      agreementParticipant: {
        select: {
          userId: true,
        },
      },

    },

  });

}

// ==================================================
// Find Negotiation For Response
// ==================================================

static async findNegotiationForResponse(
  negotiationId: string,
  db: Prisma.TransactionClient | typeof prisma = prisma
) {

  return db.negotiation.findUnique({

    where: {
      id: negotiationId,
    },

    include: {

      project: {

        select: {

          id: true,

          createdById: true,

        },

      },

      milestone: {

        include: {

          agreementParticipant: {

            select: {

              id: true,

              userId: true,

              agreement: {

                select: {

                  projectId: true,

                },

              },

            },

          },

        },

      },

    },

  });

}
}