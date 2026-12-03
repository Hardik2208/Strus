import { prisma } from "../../../core/database/prisma.js";

import {
  SessionStatus,
  UserStatus,
} from "../../../generated/prisma/enums.js";

import type { Prisma } from "../../../generated/prisma/client.js";

import type {
  AdminUserCursor,
} from "../dtos/admin-user.dto.js";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Listing projection. It deliberately excludes password hashes, OAuth
 * credentials, device identifiers and session secrets.
 */
export const ADMIN_USER_LIST_SELECT = {
  id: true,
  email: true,
  status: true,
  verificationLevel: true,
  profileCompleted: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
  deletedAt: true,
  profile: {
    select: {
      username: true,
      firstName: true,
      lastName: true,
      avatarUrl: true,
    },
  },
} as const satisfies Prisma.UserSelect;

/**
 * Detail projection. Adds account lifecycle metadata and aggregate counts.
 * No credential or session-secret field is selected.
 */
export const ADMIN_USER_DETAIL_SELECT = {
  ...ADMIN_USER_LIST_SELECT,
  passwordChangedAt: true,
  _count: {
    select: {
      workspaceMemberships: true,
      ownedWorkspaces: true,
      projects: true,
    },
  },
} as const satisfies Prisma.UserSelect;

export interface ListAdminUsersInput {
  q?: string;
  status?: UserStatus;
  cursor?: AdminUserCursor;
  limit: number;
}

function buildWhere(
  input: ListAdminUsersInput
): Prisma.UserWhereInput {
  const search = input.q?.trim();

  const searchConditions: Prisma.UserWhereInput[] = [];

  if (search) {
    searchConditions.push({
      email: {
        contains: search,
        mode: "insensitive",
      },
    });

    if (UUID_PATTERN.test(search)) {
      searchConditions.push({
        id: search.toLowerCase(),
      });
    }

    searchConditions.push({
      profile: {
        is: {
          OR: [
            {
              firstName: {
                contains: search,
                mode: "insensitive",
              },
            },
            {
              lastName: {
                contains: search,
                mode: "insensitive",
              },
            },
            {
              username: {
                contains: search,
                mode: "insensitive",
              },
            },
          ],
        },
      },
    });
  }

  return {
    ...(input.status ? { status: input.status } : {}),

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

export class AdminUserRepository {
  // ==================================================
  // Listing
  // ==================================================

  static async list(
    input: ListAdminUsersInput
  ): Promise<{
    items: Prisma.UserGetPayload<{
      select: typeof ADMIN_USER_LIST_SELECT;
    }>[];
    nextCursor: AdminUserCursor | null;
    hasMore: boolean;
  }> {
    const rows = await prisma.user.findMany({
      where: buildWhere(input),
      select: ADMIN_USER_LIST_SELECT,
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
    const items = hasMore
      ? rows.slice(0, input.limit)
      : rows;

    const last = items[items.length - 1];

    return {
      items,
      nextCursor:
        hasMore && last
          ? {
              createdAt: last.createdAt,
              id: last.id,
            }
          : null,
      hasMore,
    };
  }

  // ==================================================
  // Detail
  // ==================================================

  static findDetailById(userId: string) {
    return prisma.user.findUnique({
      where: {
        id: userId,
      },
      select: ADMIN_USER_DETAIL_SELECT,
    });
  }

  static countActiveSessions(userId: string) {
    return prisma.session.count({
      where: {
        userId,
        status: SessionStatus.ACTIVE,
        expiresAt: {
          gt: new Date(),
        },
      },
    });
  }

  // ==================================================
  // Mutation Helpers
  // ==================================================

  /**
   * Serializes status mutations and login/session creation for the same
   * account. This closes the login-during-suspension race: a login either
   * commits its session before the suspension revokes everything, or it
   * observes the suspended status and is rejected.
   */
  static async lockUserForUpdate(
    tx: Prisma.TransactionClient,
    userId: string
  ): Promise<{
    id: string;
    status: string;
    deletedAt: Date | null;
  } | null> {
    const rows = await tx.$queryRaw<
      Array<{
        id: string;
        status: string;
        deletedAt: Date | null;
      }>
    >`
      SELECT
        "id",
        "status"::text AS "status",
        "deleted_at" AS "deletedAt"
      FROM "users"
      WHERE "id" = ${userId}::uuid
      FOR UPDATE
    `;

    return rows[0] ?? null;
  }

  static updateStatus(
    tx: Prisma.TransactionClient,
    userId: string,
    status: UserStatus
  ) {
    return tx.user.update({
      where: {
        id: userId,
      },
      data: {
        status,
      },
      select: {
        id: true,
        status: true,
        updatedAt: true,
      },
    });
  }
}
