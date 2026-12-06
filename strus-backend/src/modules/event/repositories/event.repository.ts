import { prisma } from "../../../core/database/prisma.js";

import type {
  Prisma,
} from "../../../generated/prisma/client.js";

import type {
  EventCursor,
} from "../types/event.types.js";

import type {
  EventDashboardPerspective,
} from "../utils/event-pagination.js";

import {
  getAudienceFilter,
} from "../utils/event-pagination.js";

// Explicit projection for dashboard reads. It avoids selecting columns that
// were added after this database was created (for example events.source_key),
// so recent activity keeps working while migrations are being adopted.
const dashboardActivitySelect = {
  readAt: true,
  event: {
    select: {
      id: true,
      type: true,
      audience: true,
      resourceType: true,
      resourceId: true,
      title: true,
      description: true,
      metadata: true,
      createdAt: true,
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
} satisfies Prisma.EventRecipientSelect;

export type DashboardActivityRecord =
  Prisma.EventRecipientGetPayload<{
    select: typeof dashboardActivitySelect;
  }>;

export class EventRepository {
  // ==================================================
  // Create Event
  // ==================================================

  static async create(
  tx: Prisma.TransactionClient,
  data: Prisma.EventCreateInput
) {
  return tx.event.create({
    data,

    include: {
      createdBy: {
        include: {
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

      recipientMappings: true,
    },
  });
}

  static async findBySourceKey(
    tx: Prisma.TransactionClient,
    sourceKey: string
  ) {
    return tx.event.findUnique({
      where: {
        sourceKey,
      },
      include: {
        createdBy: {
          include: {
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
        recipientMappings: true,
      },
    });
  }

  /**
   * Atomically resolves a replayed event to the existing row. This is the
   * database-level backstop for outbox retries and duplicate recipients.
   */
  static async upsertBySourceKey(
    tx: Prisma.TransactionClient,
    data: Prisma.EventCreateInput
  ) {
    return tx.event.upsert({
      where: {
        sourceKey: data.sourceKey!,
      },
      create: data,
      update: {},
      include: {
        createdBy: {
          include: {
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
        recipientMappings: true,
      },
    });
  }

  // ==================================================
  // Create Recipients
  // ==================================================

  static async createRecipients(
    tx: Prisma.TransactionClient,
    data: Prisma.EventRecipientCreateManyInput[]
  ): Promise<void> {
    await tx.eventRecipient.createMany({
      data,
      skipDuplicates: true,
    });
  }

  // ==================================================
  // Recipient Read State
  // ==================================================

  static async countUnread(
    userId: string,
    perspective: EventDashboardPerspective
  ): Promise<number> {
    return prisma.eventRecipient.count({
      where: {
        userId,
        readAt: null,
        event: {
          audience: {
            in: getAudienceFilter(perspective),
          },
        },
      },
    });
  }

  static async findRecipient(
    userId: string,
    eventId: string
  ) {
    return prisma.eventRecipient.findUnique({
      where: {
        eventId_userId: {
          eventId,
          userId,
        },
      },
      select: {
        eventId: true,
        userId: true,
        readAt: true,
        event: {
          select: {
            audience: true,
          },
        },
      },
    });
  }

  static async markRead(
    userId: string,
    eventId: string,
    readAt: Date
  ): Promise<number> {
    const result = await prisma.eventRecipient.updateMany({
      where: {
        userId,
        eventId,
        readAt: null,
      },
      data: {
        readAt,
      },
    });

    return result.count;
  }

  static async markAllRead(
    userId: string,
    perspective: EventDashboardPerspective,
    readAt: Date
  ): Promise<number> {
    const result = await prisma.eventRecipient.updateMany({
      where: {
        userId,
        readAt: null,
        event: {
          audience: {
            in: getAudienceFilter(perspective),
          },
        },
      },
      data: {
        readAt,
      },
    });

    return result.count;
  }

  // ==================================================
  // Client Dashboard Activities
  // ==================================================

  static async findClientDashboardActivities(
    userId: string,
    limit: number,
    cursor?: EventCursor
  ) {
    return prisma.eventRecipient.findMany({
      where: {
        userId,

        event: {
          audience: {
            in: getAudienceFilter("client"),
          },

          ...(cursor && {
            OR: [
              {
                createdAt: {
                  lt: cursor.createdAt,
                },
              },
              {
                createdAt: cursor.createdAt,
                id: {
                  lt: cursor.eventId,
                },
              },
            ],
          }),
        },
      },

      take: limit + 1,

      orderBy: [
        {
          event: {
            createdAt: "desc",
          },
        },
        {
          event: {
            id: "desc",
          },
        },
      ],

      select: dashboardActivitySelect,
    });
  }

  // ==================================================
  // Professional Dashboard Activities
  // ==================================================

  static async findProfessionalDashboardActivities(
    userId: string,
    limit: number,
    cursor?: EventCursor
  ) {
    return prisma.eventRecipient.findMany({
      where: {
        userId,

        event: {
          audience: {
            in: getAudienceFilter("professional"),
          },

          ...(cursor && {
            OR: [
              {
                createdAt: {
                  lt: cursor.createdAt,
                },
              },
              {
                createdAt: cursor.createdAt,
                id: {
                  lt: cursor.eventId,
                },
              },
            ],
          }),
        },
      },

      take: limit + 1,

      orderBy: [
        {
          event: {
            createdAt: "desc",
          },
        },
        {
          event: {
            id: "desc",
          },
        },
      ],

      select: dashboardActivitySelect,
    });
  }

}