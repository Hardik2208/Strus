import type { Prisma } from "../../../generated/prisma/client.js";

import { ADMIN_AUDIT_SELECT } from "../repositories/platform-audit.repository.js";

type AdminAuditRow = Prisma.PlatformAuditLogGetPayload<{
  select: typeof ADMIN_AUDIT_SELECT;
}>;

function toProfile(
  profile: NonNullable<
    AdminAuditRow["actorAdmin"]
  >["user"]["profile"]
) {
  if (!profile) {
    return null;
  }

  const fullName = `${profile.firstName} ${profile.lastName}`.trim();

  return {
    username: profile.username,
    firstName: profile.firstName,
    lastName: profile.lastName,
    fullName: fullName || profile.username,
  };
}

function toAdminSummary(
  admin: AdminAuditRow["actorAdmin"]
) {
  if (!admin) {
    return null;
  }

  return {
    id: admin.id,
    role: admin.role,
    status: admin.status,
    user: {
      id: admin.user.id,
      email: admin.user.email,
      profile: toProfile(admin.user.profile),
    },
  };
}

export class AdminAuditMapper {
  static toItem(row: AdminAuditRow) {
    return {
      id: row.id,
      actorType: row.actorType,
      actorAdminId: row.actorAdminId,
      declaredOperator: row.declaredOperator,
      source: row.source,
      targetAdminId: row.targetAdminId,
      targetUserId: row.targetUserId,
      action: row.action,
      metadata: row.metadata,
      requestId: row.requestId,
      ipAddress: row.ipAddress,
      userAgent: row.userAgent,
      createdAt: row.createdAt.toISOString(),
      actorAdmin: toAdminSummary(row.actorAdmin),
      targetAdmin: toAdminSummary(row.targetAdmin),
    };
  }
}
