import { prisma } from "../../../core/database/prisma.js";
import { AppError } from "../../../core/errors/AppError.js";
import { ErrorCode } from "../../../core/errors/ErrorCodes.js";

import type {
  Prisma,
} from "../../../generated/prisma/client.js";

import {
  MilestoneStatus,
} from "../../../generated/prisma/enums.js";

export class DisputeHelperRepository {

  // ==================================================
  // Find Milestone For Dispute
  // ==================================================

  static async findMilestoneForDispute(
    milestoneId: string,
    db: Prisma.TransactionClient | typeof prisma = prisma
  ) {

    return db.milestone.findUnique({

      where: {
        id: milestoneId,
      },

      include: {

        project: true,

        agreementParticipant: {

          include: {

            user: {

              include: {

                profile: true,

              },

            },

          },

        },

        submissions: {

          where: {

            deletedAt: null,

          },

          orderBy: {

            submissionNumber: "desc",

          },

          take: 1,

        },

        dispute: true,

      },

    });

  }

  // ==================================================
  // Find Existing Dispute
  // ==================================================

  static async findExistingDispute(
    milestoneId: string,
    db: Prisma.TransactionClient | typeof prisma = prisma
  ) {

    return db.dispute.findUnique({

      where: {

        milestoneId,

      },

    });

  }

  // ==================================================
  // Find Latest Negotiation
  // ==================================================

  static async findLatestNegotiation(
    milestoneId: string
  ) {

    return prisma.negotiation.findFirst({

      where: {

        milestoneId,

      },

      orderBy: {

        negotiationNumber: "desc",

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

    return tx.milestone.findUniqueOrThrow({
      where: {
        id: milestoneId,
      },
    });

  }

  // ==================================================
  // Increment Negotiation Count
  // ==================================================

  static async incrementNegotiationCount(
    tx: Prisma.TransactionClient,
    disputeId: string
  ) {

    return tx.dispute.update({

      where: {

        id: disputeId,

      },

      data: {

        negotiationCount: {

          increment: 1,

        },

      },

    });

  }

}