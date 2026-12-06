import { prisma } from "../../../core/database/prisma.js";

import type { Prisma } from "../../../generated/prisma/client.js";

import type {
  PlatformAuditAction,
  PlatformAuditActorType,
  PlatformAuditSource,
} from "../../../generated/prisma/enums.js";

import type { AdminCursor } from "../dtos/admin-cursor.dto.js";

const auditUserSummarySelect = {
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

const adminSummarySelect = {
  id: true,
  role: true,
  status: true,
  user: {
    select: auditUserSummarySelect,
  },
} as const satisfies Prisma.PlatformAdminSelect;

/**
 * Read projection for the audit viewer. It is deliberately explicit so a
 * future schema addition cannot leak into the API by accident.
 */
export const ADMIN_AUDIT_SELECT = {
  id: true,
  actorType: true,
  actorAdminId: true,
  declaredOperator: true,
  source: true,
  targetAdminId: true,
  targetUserId: true,
  action: true,
  metadata: true,
  requestId: true,
  ipAddress: true,
  userAgent: true,
  createdAt: true,
  actorAdmin: {
    select: adminSummarySelect,
  },
  targetAdmin: {
    select: adminSummarySelect,
  },
} as const satisfies Prisma.PlatformAuditLogSelect;

export interface ListPlatformAuditInput {
  action?: PlatformAuditAction;
  actorType?: PlatformAuditActorType;
  source?: PlatformAuditSource;
  actorAdminId?: string;
  targetAdminId?: string;
  targetUserId?: string;
  from?: Date;
  to?: Date;
  cursor?: AdminCursor;
  limit: number;
}

/**
 * Append-only repository surface. There is intentionally no update, upsert or
 * delete method. Database triggers further reject UPDATE/DELETE/TRUNCATE.
 */
export class PlatformAuditRepository {
  static create(
    tx: Prisma.TransactionClient,
    data: Prisma.PlatformAuditLogUncheckedCreateInput
  ) {
    return tx.platformAuditLog.create({
      data,
    });
  }

  static findByActorAdminId(
    actorAdminId: string,
    limit = 100
  ) {
    return prisma.platformAuditLog.findMany({
      where: {
        actorAdminId,
      },
      orderBy: {
        createdAt: "desc",
      },
      take: Math.min(Math.max(limit, 1), 200),
    });
  }

  static findByTargetAdminId(
    targetAdminId: string,
    limit = 100
  ) {
    return prisma.platformAuditLog.findMany({
      where: {
        targetAdminId,
      },
      orderBy: {
        createdAt: "desc",
      },
      take: Math.min(Math.max(limit, 1), 200),
    });
  }

  static findRecent(limit = 100) {
    return prisma.platformAuditLog.findMany({
      orderBy: {
        createdAt: "desc",
      },
      take: Math.min(Math.max(limit, 1), 200),
    });
  }

  // ==================================================
  // Viewer
  // ==================================================

  static async list(input: ListPlatformAuditInput): Promise<{
    items: Prisma.PlatformAuditLogGetPayload<{
      select: typeof ADMIN_AUDIT_SELECT;
    }>[];
    nextCursor: AdminCursor | null;
    hasMore: boolean;
  }> {
    const rows = await prisma.platformAuditLog.findMany({
      where: {
        ...(input.action ? { action: input.action } : {}),
        ...(input.actorType
          ? { actorType: input.actorType }
          : {}),
        ...(input.source ? { source: input.source } : {}),
        ...(input.actorAdminId
          ? { actorAdminId: input.actorAdminId }
          : {}),
        ...(input.targetAdminId
          ? { targetAdminId: input.targetAdminId }
          : {}),
        ...(input.targetUserId
          ? { targetUserId: input.targetUserId }
          : {}),
        ...(input.from || input.to
          ? {
              createdAt: {
                ...(input.from ? { gte: input.from } : {}),
                ...(input.to ? { lte: input.to } : {}),
              },
            }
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
      },
      select: ADMIN_AUDIT_SELECT,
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

  static findById(auditId: string) {
    return prisma.platformAuditLog.findUnique({
      where: {
        id: auditId,
      },
      select: ADMIN_AUDIT_SELECT,
    });
  }
}
