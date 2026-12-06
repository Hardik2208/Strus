import type { Prisma } from "../../../generated/prisma/client.js";

import {
  PLATFORM_ADMIN_DETAIL_SELECT,
  PLATFORM_ADMIN_LIST_SELECT,
} from "../repositories/platform-admin.repository.js";

type PlatformAdminListRow = Prisma.PlatformAdminGetPayload<{
  select: typeof PLATFORM_ADMIN_LIST_SELECT;
}>;

type PlatformAdminDetailRow = Prisma.PlatformAdminGetPayload<{
  select: typeof PLATFORM_ADMIN_DETAIL_SELECT;
}>;

type PlatformAuditRow = Prisma.PlatformAuditLogGetPayload<object>;

function toIso(value: Date | null): string | null {
  return value ? value.toISOString() : null;
}

function toProfile(
  profile: PlatformAdminListRow["user"]["profile"]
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
    // Never expose the permanent Cloudinary URL.
    avatarUrl: null,
  };
}

function toUser(row: PlatformAdminListRow) {
  const user = row.user;

  return {
    id: user.id,
    email: user.email,
    status: user.status,
    verificationLevel: user.verificationLevel,
    profileCompleted: user.profileCompleted,
    lastLoginAt: toIso(user.lastLoginAt),
    createdAt: user.createdAt.toISOString(),
    deletedAt: toIso(user.deletedAt),
    profile: toProfile(user.profile),
  };
}

export class PlatformAdminManagementMapper {
  static toListItem(row: PlatformAdminListRow) {
    return {
      id: row.id,
      userId: row.userId,
      role: row.role,
      status: row.status,
      isPrimaryOwner: row.isPrimaryOwner,
      createdById: row.createdById,
      suspendedAt: toIso(row.suspendedAt),
      revokedAt: toIso(row.revokedAt),
      lastRoleChangedAt: toIso(row.lastRoleChangedAt),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      user: toUser(row),
    };
  }

  static toDetail(
    row: PlatformAdminDetailRow,
    auditRows: PlatformAuditRow[]
  ) {
    return {
      ...PlatformAdminManagementMapper.toListItem(row),
      counts: {
        sessions: row.user._count.sessions,
        workspaceMemberships:
          row.user._count.workspaceMemberships,
        ownedWorkspaces: row.user._count.ownedWorkspaces,
      },
      auditHistory: auditRows.map((audit) => ({
        id: audit.id,
        action: audit.action,
        actorType: audit.actorType,
        actorAdminId: audit.actorAdminId,
        declaredOperator: audit.declaredOperator,
        source: audit.source,
        targetAdminId: audit.targetAdminId,
        targetUserId: audit.targetUserId,
        metadata: audit.metadata,
        requestId: audit.requestId,
        createdAt: audit.createdAt.toISOString(),
      })),
    };
  }

  static toCandidate(
    user: Prisma.UserGetPayload<{
      select: {
        id: true;
        email: true;
        status: true;
        verificationLevel: true;
        deletedAt: true;
        createdAt: true;
        profileCompleted: true;
        profile: {
          select: {
            username: true;
            firstName: true;
            lastName: true;
            avatarUrl: true;
          };
        };
        platformAdmin: {
          select: {
            id: true;
            role: true;
            status: true;
            isPrimaryOwner: true;
          };
        };
      };
    }>
  ) {
    return {
      id: user.id,
      email: user.email,
      status: user.status,
      verificationLevel: user.verificationLevel,
      deletedAt: toIso(user.deletedAt),
      createdAt: user.createdAt.toISOString(),
      profileCompleted: user.profileCompleted,
      profile: user.profile
        ? {
            username: user.profile.username,
            firstName: user.profile.firstName,
            lastName: user.profile.lastName,
            fullName:
              `${user.profile.firstName} ${user.profile.lastName}`.trim() ||
              user.profile.username,
            // Never expose the permanent Cloudinary URL.
            avatarUrl: null,
          }
        : null,
      platformAdmin: user.platformAdmin,
    };
  }
}
