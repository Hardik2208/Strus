import { prisma } from "../../../core/database/prisma.js";
import { AppError } from "../../../core/errors/AppError.js";
import { ErrorCode } from "../../../core/errors/ErrorCodes.js";

import type {
  Milestone,
  Prisma,
  Project,
} from "../../../generated/prisma/client.js";

import {
  ProjectSetupStage,
  MilestoneStatus,
} from "../../../generated/prisma/enums.js";

import {
  buildFirstMilestonesWhere,
  buildIncompleteMilestonesWhere,
  buildNextMilestoneWhere,
  buildStartedFirstMilestonesWhere,
  buildStartedMilestoneUpdate,
  buildVisibleMilestonesWhere,
  type ExecutionViewerScope,
} from "../utils/milestone-progression.js";
import { buildMilestoneExtensionUpdate } from "../utils/milestone-extension-workflow.js";
import {
  buildMilestoneStateClaimWhere,
  buildSetupStageClaimWhere,
} from "../utils/execution-lifecycle.js";

export class ExecutionRepository {
  // ==================================================
  // Project
  // ==================================================

  static findProjectById(
    tx: Prisma.TransactionClient,
    projectId: string
  ): Promise<Project | null> {
    return tx.project.findUnique({
      where: {
        id: projectId,
      },
    });
  }

  // ==================================================
  // Agreement Participants
  // ==================================================

  static findAgreementParticipants(
    tx: Prisma.TransactionClient,
    projectId: string
  ) {
    return tx.agreementParticipant.findMany({
      where: {
        agreement: {
          projectId,
        },
      },
    });
  }

  // ==================================================
  // Milestones
  // ==================================================

  static createMilestones(
    tx: Prisma.TransactionClient,
    data: Prisma.MilestoneCreateManyInput[]
  ) {
    return tx.milestone.createMany({
      data,
    });
  }



  // ==================================================
  // Project Setup Stage
  // ==================================================

  static updateSetupStage(
    tx: Prisma.TransactionClient,
    projectId: string,
    setupStage: ProjectSetupStage
  ) {
    return tx.project.update({
      where: {
        id: projectId,
      },
      data: {
        setupStage,
      },
    });
  }

  static async claimSetupStage(
    tx: Prisma.TransactionClient,
    projectId: string,
    expectedStage: ProjectSetupStage,
    nextStage: ProjectSetupStage
  ): Promise<void> {
    const result = await tx.project.updateMany({
      where: buildSetupStageClaimWhere(
        projectId,
        expectedStage
      ),
      data: {
        setupStage: nextStage,
      },
    });

    if (result.count !== 1) {
      throw new AppError(
        "Project setup stage changed before the plan could be created.",
        409,
        ErrorCode.CONFLICT
      );
    }
  }

  // ==================================================
// Agreement
// ==================================================

static findAgreementByProjectId(
  tx: Prisma.TransactionClient,
  projectId: string
) {
  return tx.agreement.findUnique({
    where: {
      projectId,
    },
    include: {
      participants: true,
    },
  });
}

// ==================================================
// Project Milestones
// ==================================================

static findProjectMilestones(
  tx: Prisma.TransactionClient,
  projectId: string,
  scope: ExecutionViewerScope = {
    canViewAll: true,
    participantId: null,
  }
): Promise<Milestone[]> {
  return tx.milestone.findMany({
    where: buildVisibleMilestonesWhere(projectId, scope),
    orderBy: [
      {
        agreementParticipantId: "asc",
      },
      {
        order: "asc",
      },
    ],
    include: {
      requirements: {
        orderBy: { order: "asc" },
      },
      deliverables: {
        orderBy: { order: "asc" },
      },
      acceptanceCriteria: {
        orderBy: { order: "asc" },
      },
    },
  });
}

// ==================================================
// Soft Delete Project Milestones
// ==================================================

static softDeleteProjectMilestones(
  tx: Prisma.TransactionClient,
  projectId: string
) {
  return tx.milestone.updateMany({
    where: {
      projectId,
      deletedAt: null,
    },
    data: {
      deletedAt: new Date(),
    },
  });
}

/**
 * Clear the current plan before a DRAFT plan rebuild. Rows are marked deleted
 * first, then the exact rows claimed by this transaction are removed so the
 * (agreementParticipantId, order) key can be reused immediately. This works
 * with the current unique key and with the partial unique index that excludes
 * soft-deleted rows.
 */
static async hardDeleteProjectMilestonesForReplacement(
  tx: Prisma.TransactionClient,
  projectId: string
): Promise<void> {
  const current = await tx.milestone.findMany({
    where: {
      projectId,
      deletedAt: null,
    },
    select: {
      id: true,
    },
  });

  await this.softDeleteProjectMilestones(tx, projectId);

  if (current.length === 0) {
    return;
  }

  await tx.milestone.deleteMany({
    where: {
      id: {
        in: current.map((milestone) => milestone.id),
      },
    },
  });
}

// ==================================================
// Milestone
// ==================================================

static findMilestoneById(
  tx: Prisma.TransactionClient,
  milestoneId: string
) {
  return tx.milestone.findFirst({
    where: {
      id: milestoneId,
      deletedAt: null,
    },
  });
}

static incrementExtensionDays(
  tx: Prisma.TransactionClient,
  milestoneId: string,
  daysAdded: number,
  userId: string
) {
  return tx.milestone.update({
    where: {
      id: milestoneId,
    },

    data: buildMilestoneExtensionUpdate(
      daysAdded,
      userId
    ),
  });
}

static findMilestoneInProject(
  milestoneId: string,
  projectId: string
) {
  return prisma.milestone.findFirst({
    where: {
      id: milestoneId,
      projectId,
      deletedAt: null,
    },
  });
}

// ==================================================
// Agreement Participants
// ==================================================

static findAgreementParticipantsByIds(
  tx: Prisma.TransactionClient,
  projectId: string,
  participantIds: string[]
) {
  return tx.agreementParticipant.findMany({
    where: {
      id: {
        in: participantIds,
      },

      agreement: {
        projectId,
      },
    },
  });
}

static async updateMilestone(
  tx: Prisma.TransactionClient,
  milestoneId: string,
  data: Prisma.MilestoneUncheckedUpdateInput,
  expectedStatuses?: MilestoneStatus[]
) {
  if (!expectedStatuses) {
    return tx.milestone.update({
      where: {
        id: milestoneId,
      },

      data,
    });
  }

  const result =
    await tx.milestone.updateMany({
      where: buildMilestoneStateClaimWhere(
        milestoneId,
        expectedStatuses
      ),

      data,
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
// Next Milestone
// ==================================================

static findNextMilestone(
  tx: Prisma.TransactionClient,
  projectId: string,
  agreementParticipantId: string,
  order: number
) {
  return tx.milestone.findFirst({
    where: buildNextMilestoneWhere(
      projectId,
      agreementParticipantId,
      order
    ),
  });
}

static async findFirstMilestones(
  tx: Prisma.TransactionClient,
  projectId: string
) {
  return tx.milestone.findMany({
    where: buildFirstMilestonesWhere(projectId),
  });
}


static async startFirstMilestones(
  tx: Prisma.TransactionClient,
  projectId: string,
  actorId: string,
  startedAt: Date
) {
  const claimed = await tx.milestone.updateMany({
    where: buildFirstMilestonesWhere(projectId),
    data: buildStartedMilestoneUpdate(actorId, startedAt),
  });

  if (claimed.count === 0) {
    return [];
  }

  // Re-read only rows claimed by this transaction so audits never describe
  // a milestone that a concurrent activation already started.
  return tx.milestone.findMany({
    where: buildStartedFirstMilestonesWhere(
      projectId,
      actorId,
      startedAt
    ),
  });
}

// ==================================================
// Start Next Milestone
// ==================================================

static async startNextMilestone(
  tx: Prisma.TransactionClient,
  projectId: string,
  agreementParticipantId: string,
  currentOrder: number,
  actorId: string,
  startedAt: Date
) {
  return tx.milestone.updateMany({
    where: buildNextMilestoneWhere(
      projectId,
      agreementParticipantId,
      currentOrder
    ),
    data: buildStartedMilestoneUpdate(actorId, startedAt),
  });
}

static async isAgreementParticipant(
  tx: Prisma.TransactionClient,
  projectId: string,
  userId: string
): Promise<boolean> {
  const participant =
    await tx.agreementParticipant.findFirst({
      where: {
        agreement: {
          projectId,
        },

        userId,

        invitationStatus: "ACCEPTED",
      },

      select: {
        id: true,
      },
    });

  return participant !== null;
}

static async hasIncompleteMilestones(
  tx: Prisma.TransactionClient,
  projectId: string
): Promise<boolean> {
  const count = await tx.milestone.count({
    where: buildIncompleteMilestonesWhere(projectId),
  });

  return count > 0;
}

// ==================================================
// Agreement Participant By User
// ==================================================

static findAgreementParticipantByUser(
  tx: Prisma.TransactionClient,
  projectId: string,
  userId: string
) {
  return tx.agreementParticipant.findFirst({
    where: {
      agreement: {
        projectId,
      },

      userId,

      invitationStatus: "ACCEPTED",
    },
  });
}
}