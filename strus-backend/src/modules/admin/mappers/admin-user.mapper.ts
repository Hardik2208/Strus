import type { Prisma } from "../../../generated/prisma/client.js";

import {
  ADMIN_USER_DETAIL_SELECT,
  ADMIN_USER_LIST_SELECT,
} from "../repositories/admin-user.repository.js";

type AdminUserListRow = Prisma.UserGetPayload<{
  select: typeof ADMIN_USER_LIST_SELECT;
}>;

type AdminUserDetailRow = Prisma.UserGetPayload<{
  select: typeof ADMIN_USER_DETAIL_SELECT;
}>;

function toIso(value: Date | null): string | null {
  return value ? value.toISOString() : null;
}

function toProfile(
  profile: AdminUserListRow["profile"]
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

export class AdminUserMapper {
  static toListItem(user: AdminUserListRow) {
    return {
      id: user.id,
      email: user.email,
      status: user.status,
      verificationLevel: user.verificationLevel,
      profileCompleted: user.profileCompleted,
      lastLoginAt: toIso(user.lastLoginAt),
      createdAt: user.createdAt.toISOString(),
      updatedAt: user.updatedAt.toISOString(),
      deletedAt: toIso(user.deletedAt),
      profile: toProfile(user.profile),
    };
  }

  static toDetail(
    user: AdminUserDetailRow,
    activeSessionCount: number
  ) {
    return {
      ...AdminUserMapper.toListItem(user),
      passwordChangedAt: toIso(user.passwordChangedAt),
      counts: {
        workspaceMemberships: user._count.workspaceMemberships,
        ownedWorkspaces: user._count.ownedWorkspaces,
        projects: user._count.projects,
        activeSessions: activeSessionCount,
      },
    };
  }
}
