import { prisma } from "../../../core/database/prisma.js";

import { invalidateAfterCommit } from "../../../core/cache/invalidate-after-commit.js";
import { logger } from "../../../core/logger/index.js";

import { AppError } from "../../../core/errors/AppError.js";
import { ErrorCode } from "../../../core/errors/ErrorCodes.js";

import {
  PlatformAdminRole,
  PlatformAuditAction,
  PlatformAuditActorType,
  PlatformAuditSource,
  UserStatus,
} from "../../../generated/prisma/enums.js";

import { disconnectSocketsForUser } from "../../../core/socket/socket-registry.js";
import { publishSocketUserDisconnect } from "../../../core/socket/socket.js";

import { SessionRepository } from "../../auth/repositories/session.repository.js";
import { ProfileCache } from "../../users/cache/profile.cache.js";

import {
  encodeAdminUserCursor,
} from "../dtos/admin-user.dto.js";

import type {
  ListAdminUsersQueryDto,
} from "../dtos/admin-user.dto.js";

import { AdminUserMapper } from "../mappers/admin-user.mapper.js";

import { AdminUserRepository } from "../repositories/admin-user.repository.js";
import { PlatformAuditService } from "./platform-audit.service.js";

import type {
  PlatformAdminContext,
} from "../types/platform-admin-context.js";

const USER_READ_ROLES = new Set<PlatformAdminRole>([
  PlatformAdminRole.PLATFORM_SUPER_ADMIN,
  PlatformAdminRole.PLATFORM_ADMIN,
]);

export interface AdminUserMutationContext {
  requestId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}

function assertCanReadUsers(
  actor: PlatformAdminContext
): void {
  if (!USER_READ_ROLES.has(actor.role)) {
    throw new AppError(
      "Platform access denied.",
      403,
      ErrorCode.PLATFORM_ACCESS_DENIED
    );
  }
}

function assertCanManageUsers(
  actor: PlatformAdminContext
): void {
  // Suspension and reactivation are restricted to the primary platform
  // super administrator role. Platform admins and reviewers are read-only.
  if (
    actor.role !==
    PlatformAdminRole.PLATFORM_SUPER_ADMIN
  ) {
    throw new AppError(
      "Only an active super administrator can change user account status.",
      403,
      ErrorCode.PLATFORM_ACCESS_DENIED
    );
  }
}

export class AdminUserService {
  // ==================================================
  // Listing
  // ==================================================

  static async list(
    actor: PlatformAdminContext,
    query: ListAdminUsersQueryDto
  ) {
    assertCanReadUsers(actor);

    const result =
      await AdminUserRepository.list({
        q: query.q,
        status: query.status,
        cursor: query.cursor,
        limit: query.limit,
      });

    return {
      items: result.items.map((item) =>
        AdminUserMapper.toListItem(item)
      ),
      nextCursor: result.nextCursor
        ? encodeAdminUserCursor(result.nextCursor)
        : null,
      hasMore: result.hasMore,
    };
  }

  // ==================================================
  // Detail
  // ==================================================

  static async get(
    actor: PlatformAdminContext,
    userId: string
  ) {
    assertCanReadUsers(actor);

    const user =
      await AdminUserRepository.findDetailById(userId);

    if (!user) {
      throw new AppError(
        "User not found.",
        404,
        ErrorCode.USER_NOT_FOUND
      );
    }

    const activeSessionCount =
      await AdminUserRepository.countActiveSessions(
        userId
      );

    return AdminUserMapper.toDetail(
      user,
      activeSessionCount
    );
  }

  // ==================================================
  // Suspend
  // ==================================================

  static async suspend(
    actor: PlatformAdminContext,
    userId: string,
    reason: string,
    context: AdminUserMutationContext
  ) {
    assertCanManageUsers(actor);

    await prisma.$transaction(async (tx) => {
      const target =
        await AdminUserRepository.lockUserForUpdate(
          tx,
          userId
        );

      if (!target) {
        throw new AppError(
          "User not found.",
          404,
          ErrorCode.USER_NOT_FOUND
        );
      }

      // A super administrator must never lock themselves out of the console.
      if (actor.userId === userId) {
        throw new AppError(
          "Administrators cannot suspend their own account.",
          409,
          ErrorCode.PLATFORM_INVALID_TRANSITION
        );
      }

      if (
        target.status === UserStatus.DELETED ||
        target.deletedAt
      ) {
        throw new AppError(
          "Deleted users cannot be suspended.",
          409,
          ErrorCode.PLATFORM_USER_NOT_ELIGIBLE
        );
      }

      if (target.status === UserStatus.SUSPENDED) {
        throw new AppError(
          "User is already suspended.",
          409,
          ErrorCode.PLATFORM_INVALID_TRANSITION
        );
      }

      if (target.status !== UserStatus.ACTIVE) {
        throw new AppError(
          "Only active users can be suspended.",
          409,
          ErrorCode.PLATFORM_INVALID_TRANSITION
        );
      }

      await AdminUserRepository.updateStatus(
        tx,
        userId,
        UserStatus.SUSPENDED
      );

      // The user update, every session revocation and the audit entry commit
      // or roll back together. A suspended account can never keep an ACTIVE
      // session because of a partial commit.
      await SessionRepository.revokeAllSessions(
        userId,
        tx
      );

      await PlatformAuditService.record(tx, {
        actorType:
          PlatformAuditActorType.PLATFORM_ADMIN,
        actorAdminId: actor.id,
        source: PlatformAuditSource.ADMIN_API,
        targetUserId: userId,
        action: PlatformAuditAction.USER_SUSPENDED,
        metadata: {
          reason,
          fromStatus: UserStatus.ACTIVE,
          toStatus: UserStatus.SUSPENDED,
        },
        requestId: context.requestId,
        ipAddress: context.ipAddress,
        userAgent: context.userAgent,
      });
    });

    await AdminUserService.applyPostCommitEffects(
      userId,
      {
        disconnectSockets: true,
        operation: "User suspension",
      }
    );

    return AdminUserService.get(actor, userId);
  }

  // ==================================================
  // Reactivate
  // ==================================================

  static async reactivate(
    actor: PlatformAdminContext,
    userId: string,
    reason: string,
    context: AdminUserMutationContext
  ) {
    assertCanManageUsers(actor);

    await prisma.$transaction(async (tx) => {
      const target =
        await AdminUserRepository.lockUserForUpdate(
          tx,
          userId
        );

      if (!target) {
        throw new AppError(
          "User not found.",
          404,
          ErrorCode.USER_NOT_FOUND
        );
      }

      if (
        target.status === UserStatus.DELETED ||
        target.deletedAt
      ) {
        throw new AppError(
          "Deleted users cannot be reactivated.",
          409,
          ErrorCode.PLATFORM_USER_NOT_ELIGIBLE
        );
      }

      if (target.status === UserStatus.ACTIVE) {
        throw new AppError(
          "User is already active.",
          409,
          ErrorCode.PLATFORM_INVALID_TRANSITION
        );
      }

      if (target.status !== UserStatus.SUSPENDED) {
        throw new AppError(
          "Only suspended users can be reactivated.",
          409,
          ErrorCode.PLATFORM_INVALID_TRANSITION
        );
      }

      await AdminUserRepository.updateStatus(
        tx,
        userId,
        UserStatus.ACTIVE
      );

      // Reactivation never restores sessions. Previously revoked sessions
      // remain revoked and the user must authenticate again.
      await PlatformAuditService.record(tx, {
        actorType:
          PlatformAuditActorType.PLATFORM_ADMIN,
        actorAdminId: actor.id,
        source: PlatformAuditSource.ADMIN_API,
        targetUserId: userId,
        action:
          PlatformAuditAction.USER_REACTIVATED,
        metadata: {
          reason,
          fromStatus: UserStatus.SUSPENDED,
          toStatus: UserStatus.ACTIVE,
        },
        requestId: context.requestId,
        ipAddress: context.ipAddress,
        userAgent: context.userAgent,
      });
    });

    await AdminUserService.applyPostCommitEffects(
      userId,
      {
        disconnectSockets: false,
        operation: "User reactivation",
      }
    );

    return AdminUserService.get(actor, userId);
  }

  // ==================================================
  // Post-Commit Effects
  // ==================================================

  /**
   * PostgreSQL is the source of truth. Authorization never reads account
   * status from Redis, so a cache or socket failure cannot keep a suspended
   * account authorized.
   *
   * Guarantees:
   * - Profile cache invalidation is best-effort and logged.
   * - The local socket disconnect is immediate after commit.
   * - Other API instances receive a Redis pub/sub disconnect message. If
   *   Redis is unavailable, each instance still re-checks the session and
   *   account status every 60 seconds.
   */
  private static async applyPostCommitEffects(
    userId: string,
    options: {
      disconnectSockets: boolean;
      operation: string;
    }
  ): Promise<void> {
    await invalidateAfterCommit(options.operation, [
      () => ProfileCache.invalidate(userId),
    ]);

    if (!options.disconnectSockets) {
      return;
    }

    try {
      await disconnectSocketsForUser(userId);
    } catch (error) {
      logger.error(
        {
          err: error,
          userId,
          operation: options.operation,
        },
        "Failed to disconnect local sockets after a user status change."
      );
    }

    try {
      await publishSocketUserDisconnect(userId);
    } catch (error) {
      logger.error(
        {
          err: error,
          userId,
          operation: options.operation,
        },
        "Failed to publish a cross-instance socket disconnect after a user status change."
      );
    }
  }
}
