import { prisma } from "../../../core/database/prisma.js";

import type { Prisma } from "../../../generated/prisma/client.js";

export class MilestoneExtensionRepository {
  // ==================================================
  // Create
  // ==================================================

  static create(
    tx: Prisma.TransactionClient,
    data: Prisma.MilestoneExtensionCreateInput
  ) {
    return tx.milestoneExtension.create({
      data,
    });
  }

  // ==================================================
  // Find By Milestone
  // ==================================================

  static findByMilestone(
    milestoneId: string
  ) {
    return prisma.milestoneExtension.findMany({
      where: {
        milestoneId,
      },
      orderBy: {
        createdAt: "desc",
      },
    });
  }

  /**
   * Every persisted extension is approved when it is granted; the model has
   * no status column. The old `status: "APPROVED"` filter was invalid against
   * the generated Prisma types.
   */
  static async findLatestApproved(
    milestoneId: string
  ) {
    return prisma.milestoneExtension.findFirst({
      where: {
        milestoneId,
      },

      orderBy: {
        createdAt: "desc",
      },
    });
  }

  // ==================================================
  // Project-Scoped History
  // ==================================================

  static findByMilestoneForProject(
    milestoneId: string,
    projectId: string
  ) {
    return prisma.milestoneExtension.findMany({
      where: {
        milestoneId,
        milestone: {
          projectId,
        },
      },

      include: {
        approvedBy: {
          select: {
            id: true,
            profile: {
              select: {
                username: true,
                firstName: true,
                lastName: true,
              },
            },
          },
        },
      },

      orderBy: {
        createdAt: "asc",
      },
    });
  }
}