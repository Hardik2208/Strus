import { prisma } from "../../../core/database/prisma.js";

import type { Prisma } from "../../../generated/prisma/client.js";

import {
  DisputeStatus,
} from "../../../generated/prisma/enums.js";

import type { AdminCursor } from "../dtos/admin-cursor.dto.js";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const userSummarySelect = {
  id: true,
  email: true,
  profile: {
    select: {
      username: true,
      firstName: true,
      lastName: true,
    },
  },
} as const satisfies Prisma.UserSelect;

/**
 * Listing projection. It exposes the dispute lifecycle and just enough
 * context to triage the queue. No evidence URL or storage identifier is
 * selected here.
 */
export const ADMIN_DISPUTE_LIST_SELECT = {
  id: true,
  milestoneId: true,
  createdById: true,
  status: true,
  origin: true,
  reason: true,
  requestedResolution: true,
  holdStartedAt: true,
  resolvedAt: true,
  closedAt: true,
  negotiationCount: true,
  createdAt: true,
  updatedAt: true,
  createdBy: {
    select: userSummarySelect,
  },
  milestone: {
    select: {
      id: true,
      order: true,
      status: true,
      project: {
        select: {
          id: true,
          title: true,
          status: true,
        },
      },
    },
  },
} as const satisfies Prisma.DisputeSelect;

/**
 * Detail projection. Evidence is returned as metadata plus an authorised
 * access path; permanent Cloudinary URLs and public ids are never exposed.
 */
export const ADMIN_DISPUTE_DETAIL_SELECT = {
  ...ADMIN_DISPUTE_LIST_SELECT,
  milestone: {
    select: {
      id: true,
      order: true,
      status: true,
      allocatedDays: true,
      extensionDays: true,
      revisionLimit: true,
      revisionCount: true,
      startedAt: true,
      submittedAt: true,
      completedAt: true,
      createdAt: true,
      updatedAt: true,
      project: {
        select: {
          id: true,
          title: true,
          status: true,
          createdAt: true,
        },
      },
      agreementParticipant: {
        select: {
          id: true,
          role: true,
          userId: true,
          user: {
            select: userSummarySelect,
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
        select: {
          id: true,
          submissionNumber: true,
          content: true,
          status: true,
          timing: true,
          submittedAt: true,
          reviewedAt: true,
          submittedBy: {
            select: userSummarySelect,
          },
          attachments: {
            select: {
              id: true,
              originalName: true,
              mimeType: true,
              extension: true,
              attachmentType: true,
              size: true,
              uploadedAt: true,
            },
          },
          revisionRequest: {
            select: {
              id: true,
              revisionNumber: true,
              content: true,
              createdAt: true,
              requestedById: true,
            },
          },
        },
      },
      negotiations: {
        orderBy: {
          negotiationNumber: "desc",
        },
        select: {
          id: true,
          negotiationNumber: true,
          proposedSettlement: true,
          proposedPercentage: true,
          proposedAmount: true,
          reason: true,
          status: true,
          waitingStatus: true,
          respondedAt: true,
          responseDeadline: true,
          createdAt: true,
          updatedAt: true,
          initiatedBy: {
            select: userSummarySelect,
          },
        },
      },
      executionAudits: {
        orderBy: {
          createdAt: "desc",
        },
        take: 50,
        select: {
          id: true,
          action: true,
          metadata: true,
          actorId: true,
          createdAt: true,
        },
      },
    },
  },
  result: {
    select: {
      id: true,
      decision: true,
      explanation: true,
      resultPublishedAt: true,
      createdAt: true,
      actionRequest: {
        select: {
          id: true,
          type: true,
          status: true,
          deadline: true,
          completedAt: true,
          createdAt: true,
          updatedAt: true,
          participants: {
            select: {
              id: true,
              userId: true,
              decision: true,
              status: true,
              respondedAt: true,
            },
          },
        },
      },
    },
  },
} as const satisfies Prisma.DisputeSelect;

export interface ListAdminDisputesInput {
  status?: DisputeStatus;
  origin?: Prisma.DisputeWhereInput["origin"];
  q?: string;
  cursor?: AdminCursor;
  limit: number;
}

function buildWhere(
  input: ListAdminDisputesInput
): Prisma.DisputeWhereInput {
  const search = input.q?.trim();

  const searchConditions: Prisma.DisputeWhereInput[] = [];

  if (search) {
    if (UUID_PATTERN.test(search)) {
      searchConditions.push({ id: search.toLowerCase() });
      searchConditions.push({ milestoneId: search.toLowerCase() });
    }

    searchConditions.push({
      reason: {
        contains: search,
        mode: "insensitive",
      },
    });

    searchConditions.push({
      requestedResolution: {
        contains: search,
        mode: "insensitive",
      },
    });

    searchConditions.push({
      createdBy: {
        email: {
          contains: search,
          mode: "insensitive",
        },
      },
    });

    searchConditions.push({
      milestone: {
        project: {
          title: {
            contains: search,
            mode: "insensitive",
          },
        },
      },
    });
  }

  return {
    ...(input.status ? { status: input.status } : {}),
    ...(input.origin ? { origin: input.origin } : {}),
    ...(searchConditions.length > 0
      ? { OR: searchConditions }
      : {}),
    ...(input.cursor
      ? {
          AND: [
            {
              OR: [
                {
                  createdAt: {
                    lt: input.cursor.createdAt,
                  },
                },
                {
                  createdAt: input.cursor.createdAt,
                  id: {
                    lt: input.cursor.id,
                  },
                },
              ],
            },
          ],
        }
      : {}),
  };
}

export class AdminDisputeRepository {
  static async list(input: ListAdminDisputesInput): Promise<{
    items: Prisma.DisputeGetPayload<{
      select: typeof ADMIN_DISPUTE_LIST_SELECT;
    }>[];
    nextCursor: AdminCursor | null;
    hasMore: boolean;
  }> {
    const rows = await prisma.dispute.findMany({
      where: buildWhere(input),
      select: ADMIN_DISPUTE_LIST_SELECT,
      orderBy: [
        {
          createdAt: "desc",
        },
        {
          id: "desc",
        },
      ],
      take: input.limit + 1,
    });

    const hasMore = rows.length > input.limit;
    const items = hasMore ? rows.slice(0, input.limit) : rows;
    const last = items[items.length - 1];

    return {
      items,
      hasMore,
      nextCursor:
        hasMore && last
          ? {
              createdAt: last.createdAt,
              id: last.id,
            }
          : null,
    };
  }

  static async counts() {
    const grouped = await prisma.dispute.groupBy({
      by: ["status"],
      _count: {
        _all: true,
      },
    });

    const counts: Record<DisputeStatus, number> = {
      OPEN: 0,
      UNDER_REVIEW: 0,
      RESOLUTION_PROPOSED: 0,
      CLOSED: 0,
    };

    for (const row of grouped) {
      counts[row.status] = row._count._all;
    }

    return {
      ...counts,
      total:
        counts.OPEN +
        counts.UNDER_REVIEW +
        counts.RESOLUTION_PROPOSED +
        counts.CLOSED,
    };
  }

  static async findDetail(disputeId: string) {
    return prisma.dispute.findUnique({
      where: {
        id: disputeId,
      },
      select: ADMIN_DISPUTE_DETAIL_SELECT,
    });
  }

  /**
   * Locks the dispute row so two administrators cannot race the same
   * lifecycle transition.
   */
  static async lockForUpdate(
    tx: Prisma.TransactionClient,
    disputeId: string
  ): Promise<{
    id: string;
    status: string;
    milestoneId: string;
    projectId: string;
  } | null> {
    const rows = await tx.$queryRaw<
      Array<{
        id: string;
        status: string;
        milestoneId: string;
        projectId: string;
      }>
    >`
      SELECT
        d."id" AS "id",
        d."status"::text AS "status",
        d."milestone_id" AS "milestoneId",
        m."project_id" AS "projectId"
      FROM "disputes" d
      INNER JOIN "milestones" m ON m."id" = d."milestone_id"
      WHERE d."id" = ${disputeId}::uuid
      FOR UPDATE OF d
    `;

    return rows[0] ?? null;
  }

  static async updateStatus(
    tx: Prisma.TransactionClient,
    disputeId: string,
    status: DisputeStatus
  ) {
    return tx.dispute.update({
      where: {
        id: disputeId,
      },
      data: {
        status,
      },
    });
  }

  /**
   * Resolves an attachment only when it belongs to a non-deleted submission
   * of the disputed milestone. This prevents an administrator from using the
   * evidence endpoint as a generic storage proxy.
   */
  static async findAttachmentForDispute(
    disputeId: string,
    submissionId: string,
    attachmentId: string
  ) {
    return prisma.submissionAttachment.findFirst({
      where: {
        id: attachmentId,
        submissionId,
        submission: {
          deletedAt: null,
          milestone: {
            dispute: {
              is: {
                id: disputeId,
              },
            },
          },
        },
      },
      select: {
        id: true,
        publicId: true,
        originalName: true,
        mimeType: true,
        extension: true,
      },
    });
  }
}
