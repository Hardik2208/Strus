import { prisma } from "../../../core/database/prisma.js";

import type { Prisma } from "../../../generated/prisma/client.js";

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
}
