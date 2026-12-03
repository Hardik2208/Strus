import { prisma } from "../../../core/database/prisma.js";

import {
  PlatformAdminRole,
  PlatformAdminStatus,
  UserStatus,
} from "../../../generated/prisma/enums.js";

import type { Prisma } from "../../../generated/prisma/client.js";

import type {
  PlatformAdminCursor,
} from "../dtos/platform-admin-management.dto.js";

const GOVERNANCE_LOCK_KEY = "strus:platform_admin:governance";

const PROVISIONABLE_USER_SELECT = {
  id: true,
  email: true,
  status: true,
  deletedAt: true,
} as const;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Administrator listing projection. No password hash, OAuth credential,
 * device identifier or session secret is selected.
 */
export const PLATFORM_ADMIN_LIST_SELECT = {
  id: true,
  userId: true,
  role: true,
  status: true,
  isPrimaryOwner: true,
  createdById: true,
  suspendedAt: true,
  revokedAt: true,
  lastRoleChangedAt: true,
  createdAt: true,
  updatedAt: true,
  user: {
    select: {
      id: true,
      email: true,
      status: true,
      verificationLevel: true,
      profileCompleted: true,
      lastLoginAt: true,
      createdAt: true,
      deletedAt: true,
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
} as const satisfies Prisma.PlatformAdminSelect;

export const PLATFORM_ADMIN_DETAIL_SELECT = {
  ...PLATFORM_ADMIN_LIST_SELECT,
  user: {
    select: {
      ...PLATFORM_ADMIN_LIST_SELECT.user.select,
      passwordChangedAt: true,
      _count: {
        select: {
          sessions: true,
          workspaceMemberships: true,
          ownedWorkspaces: true,
        },
      },
    },
  },
} as const satisfies Prisma.PlatformAdminSelect;

export interface ListPlatformAdminsInput {
  q?: string;
  role?: PlatformAdminRole;
  status?: PlatformAdminStatus;
  cursor?: PlatformAdminCursor;
  limit: number;
}

function buildAdminWhere(
  input: ListPlatformAdminsInput
): Prisma.PlatformAdminWhereInput {
  const search = input.q?.trim();

  const searchConditions: Prisma.PlatformAdminWhereInput[] = [];

  if (search) {
    searchConditions.push({
      user: {
        is: {
          email: {
            contains: search,
            mode: "insensitive",
          },
        },
      },
    });

    searchConditions.push({
      user: {
        is: {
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
        },
      },
    });

    if (UUID_PATTERN.test(search)) {
      searchConditions.push({
        id: search.toLowerCase(),
      });
    }
  }

  return {
    ...(input.role ? { role: input.role } : {}),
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

export class PlatformAdminRepository {
  // ==================================================
  // Reads
  // ==================================================

  static findActiveByUserId(userId: string) {
    return prisma.platformAdmin.findFirst({
      where: {
        userId,
        status: PlatformAdminStatus.ACTIVE,
        // Defense in depth: middleware also rejects inactive users, but the
        // repository never resolves platform privilege for one.
        user: {
          status: UserStatus.ACTIVE,
          deletedAt: null,
        },
      },
    });
  }

  static findByUserId(userId: string) {
    return prisma.platformAdmin.findUnique({
      where: {
        userId,
      },
    });
  }

  static findById(id: string) {
    return prisma.platformAdmin.findUnique({
      where: {
        id,
      },
    });
  }

  static findPrimaryOwner() {
    return prisma.platformAdmin.findFirst({
      where: {
        isPrimaryOwner: true,
      },
    });
  }

  static findPrimaryOwnerInTransaction(
    tx: Prisma.TransactionClient
  ) {
    return tx.platformAdmin.findFirst({
      where: {
        isPrimaryOwner: true,
      },
    });
  }

  // ==================================================
  // Administrator Management Reads
  // ==================================================

  static async listAdmins(
    input: ListPlatformAdminsInput
  ): Promise<{
    items: Prisma.PlatformAdminGetPayload<{
      select: typeof PLATFORM_ADMIN_LIST_SELECT;
    }>[];
    nextCursor: PlatformAdminCursor | null;
    hasMore: boolean;
  }> {
    const rows = await prisma.platformAdmin.findMany({
      where: buildAdminWhere(input),
      select: PLATFORM_ADMIN_LIST_SELECT,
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

  static findDetailById(adminId: string) {
    return prisma.platformAdmin.findUnique({
      where: {
        id: adminId,
      },
      select: PLATFORM_ADMIN_DETAIL_SELECT,
    });
  }

  /**
   * Looks up an existing user for the owner's create-administrator review
   * step. The platformAdmin relation is read-only metadata, never privilege.
   */
  static findAdminCandidateByEmail(email: string) {
    return prisma.user.findUnique({
      where: {
        email,
      },
      select: {
        id: true,
        email: true,
        status: true,
        verificationLevel: true,
        deletedAt: true,
        createdAt: true,
        profileCompleted: true,
        profile: {
          select: {
            username: true,
            firstName: true,
            lastName: true,
            avatarUrl: true,
          },
        },
        platformAdmin: {
          select: {
            id: true,
            role: true,
            status: true,
            isPrimaryOwner: true,
          },
        },
      },
    });
  }

  static findUserByEmail(email: string) {
    return prisma.user.findUnique({
      where: {
        email,
      },
      select: PROVISIONABLE_USER_SELECT,
    });
  }

  static findUserById(userId: string) {
    return prisma.user.findUnique({
      where: {
        id: userId,
      },
      select: PROVISIONABLE_USER_SELECT,
    });
  }

  // ==================================================
  // Governance Read
  // ==================================================

  /**
   * Serializes every platform administration mutation. The lock is
   * transaction-scoped, so the last-super-admin check and the write cannot
   * interleave with a competing mutation.
   */
  static async lockGovernance(tx: Prisma.TransactionClient): Promise<void> {
    // pg_advisory_xact_lock returns void, which Prisma cannot deserialize.
    // Cast it to text so the lock still executes inside the transaction.
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${GOVERNANCE_LOCK_KEY}))::text`;
  }

  static countActiveSuperAdmins(
    tx: Prisma.TransactionClient | typeof prisma = prisma,
  ) {
    return tx.platformAdmin.count({
      where: {
        role: PlatformAdminRole.PLATFORM_SUPER_ADMIN,
        status: PlatformAdminStatus.ACTIVE,
      },
    });
  }

  // ==================================================
  // Writes
  // ==================================================

  static create(
    tx: Prisma.TransactionClient,
    data: Prisma.PlatformAdminUncheckedCreateInput,
  ) {
    return tx.platformAdmin.create({
      data,
    });
  }

  static update(
    tx: Prisma.TransactionClient,
    id: string,
    data: Prisma.PlatformAdminUncheckedUpdateInput,
  ) {
    return tx.platformAdmin.update({
      where: {
        id,
      },
      data,
    });
  }
}
