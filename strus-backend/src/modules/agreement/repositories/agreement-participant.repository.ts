import type {
  AgreementParticipant,
  Prisma,
} from "../../../generated/prisma/client.js";

import {
  AgreementInvitationStatus,
} from "../../../generated/prisma/enums.js";

import { prisma } from "../../../core/database/prisma.js";
import type { ListPendingAgreementInvitationsDto } from "../dtos/list-pending-agreement-invitations.dto.js";
import { buildPendingInvitationClaimWhere } from "../utils/pending-invitation-claim.js";

export class AgreementParticipantRepository {
  // ==================================================
  // Create
  // ==================================================

  static async create(
    tx: Prisma.TransactionClient,
    data: Prisma.AgreementParticipantCreateInput
  ): Promise<AgreementParticipant> {
    return tx.agreementParticipant.create({
      data,
    });
  }

  // ==================================================
  // Update
  // ==================================================

  static async update(
    tx: Prisma.TransactionClient,
    id: string,
    data: Prisma.AgreementParticipantUpdateInput
  ): Promise<AgreementParticipant> {
    return tx.agreementParticipant.update({
      where: {
        id,
      },
      data,
    });
  }

  /**
   * Compare-and-swap a pending invitation to a terminal status. Only one
   * concurrent caller can claim the invitation because the write itself is
   * conditional on `invitationStatus = PENDING`.
   */
  static async claimPending(
    tx: Prisma.TransactionClient,
    id: string,
    data: Prisma.AgreementParticipantUpdateInput
  ): Promise<number> {
    const result = await tx.agreementParticipant.updateMany({
      where: buildPendingInvitationClaimWhere(id),
      data,
    });

    return result.count;
  }

  // ==================================================
  // Delete
  // ==================================================

  static async delete(
    tx: Prisma.TransactionClient,
    id: string
  ) {
    return tx.agreementParticipant.delete({
      where: {
        id,
      },
    });
  }

  /**
   * Count every milestone row that references the participant, including
   * soft-deleted rows. The FK is RESTRICT, so a hard delete must be blocked
   * before Prisma attempts to cascade anything.
   */
  static async countMilestonesByParticipant(
    agreementParticipantId: string,
    tx?: Prisma.TransactionClient
  ) {
    const db = tx ?? prisma;

    return db.milestone.count({
      where: {
        agreementParticipantId,
      },
    });
  }

  // ==================================================
  // Find By Id
  // ==================================================

  static async findById(
  id: string,
  tx?: Prisma.TransactionClient
) {
  const db = tx ?? prisma;

  return db.agreementParticipant.findUnique({
    where: {
      id,
    },
    include: {
      user: {
        include: {
          profile: true,
        },
      },
      agreement: {
        include: {
          project: true,
        },
      },
    },
  });
}

  // ==================================================
  // Find By Agreement
  // ==================================================

  static async findByAgreement(
    agreementId: string
  ) {
    return prisma.agreementParticipant.findMany({
      where: {
        agreementId,
      },
      include: {
        user: {
          include: {
            profile: true,
          },
        },
      },
      orderBy: {
        createdAt: "asc",
      },
    });
  }

  // ==================================================
  // Latest Invitation
  // ==================================================

  static async findLatestInvitation(
    agreementId: string,
    userId: string,
    tx?: Prisma.TransactionClient
  ) {
    const db = tx ?? prisma;

    return db.agreementParticipant.findFirst({
      where: {
        agreementId,
        userId,
      },
      orderBy: {
        invitedAt: "desc",
      },
    });
  }

  // ==================================================
  // Pending Invitation
  // ==================================================

  static async findPendingInvitation(
    agreementId: string,
    userId: string,
    tx?: Prisma.TransactionClient
  ) {
    const db = tx ?? prisma;

    return db.agreementParticipant.findFirst({
      where: {
        agreementId,
        userId,
        invitationStatus:
          AgreementInvitationStatus.PENDING,
      },
      orderBy: {
        invitedAt: "desc",
      },
    });
  }

  // ==================================================
  // Accepted Professional
  // ==================================================

  static async findAcceptedProfessional(
    agreementId: string,
    userId: string,
    tx?: Prisma.TransactionClient
  ) {
    const db = tx ?? prisma;

    return db.agreementParticipant.findFirst({
      where: {
        agreementId,
        userId,
        invitationStatus:
          AgreementInvitationStatus.ACCEPTED,
      },
      orderBy: {
        joinedAt: "desc",
      },
    });
  }

  // ==================================================
  // Count Accepted Professionals
  // ==================================================

  static async countAcceptedProfessionals(
  agreementId: string,
  tx?: Prisma.TransactionClient
) {
  const db = tx ?? prisma;

  return db.agreementParticipant.count({
    where: {
      agreementId,
      invitationStatus:
        AgreementInvitationStatus.ACCEPTED,
    },
  });
}

  // ==================================================
  // User Invitations
  // ==================================================

  static async findByUser(
    userId: string
  ) {
    return prisma.agreementParticipant.findMany({
      where: {
        userId,
      },
      include: {
        agreement: {
          include: {
            project: true,
          },
        },
      },
      orderBy: {
        invitedAt: "desc",
      },
    });
  }



static async findForConversationSync(
  tx: Prisma.TransactionClient,
  agreementId: string
) {
  return tx.agreement.findUnique({
    where: {
      id: agreementId,
    },
    include: {
      project: {
        select: {
          id: true,
          status: true,
        },
      },
      participants: {
        select: {
          userId: true,
          role: true,
          invitationStatus: true,
        },
      },
    },
  });
}

  static async findPendingInvitationsByUserId(
    userId: string,
    query: ListPendingAgreementInvitationsDto
  ) {
    const where: Prisma.AgreementParticipantWhereInput = {
      userId,

      role: "PROFESSIONAL",

      invitationStatus: "PENDING",
    };

    const [participants, total] =
      await prisma.$transaction([
        prisma.agreementParticipant.findMany({
          where,

          include: {
            agreement: {
              include: {
                project: {
                  select: {
                    id: true,
                    title: true,
                    description: true,
                    status: true,
                    setupStage: true,
                    workspaceId: true,
                  },
                },

                createdBy: {
                  select: {
                    id: true,

                    profile: {
                      select: {
                        username: true,
                        firstName: true,
                        lastName: true,
                        avatarUrl: true,
                      },
                    },
                  },
                },
              },
            },

            user: {
              select: {
                id: true,

                profile: {
                  select: {
                    username: true,
                    firstName: true,
                    lastName: true,
                    avatarUrl: true,
                  },
                },
              },
            },
          },

          skip:
            (query.page - 1) *
            query.limit,

          take: query.limit,

          orderBy: {
            invitedAt: "desc",
          },
        }),

        prisma.agreementParticipant.count({
          where,
        }),
      ]);

    return {
      participants,
      total,
    };
  }
}
