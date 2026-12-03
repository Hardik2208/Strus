import { AppError } from "../../../core/errors/AppError.js";
import { ErrorCode } from "../../../core/errors/ErrorCodes.js";

import {
  PlatformAdminRole,
  PlatformAdminStatus,
  UserStatus,
} from "../../../generated/prisma/enums.js";

import { encodePlatformAdminCursor } from "../dtos/platform-admin-management.dto.js";

import type {
  ChangePlatformAdminRoleDto,
  CreatePlatformAdminDto,
  ListPlatformAdminsQueryDto,
  RegrantPlatformAdminDto,
} from "../dtos/platform-admin-management.dto.js";

import { PlatformAdminManagementMapper } from "../mappers/platform-admin-management.mapper.js";
import { PlatformAdminRepository } from "../repositories/platform-admin.repository.js";
import { PlatformAuditRepository } from "../repositories/platform-audit.repository.js";
import { PlatformAdminProvisioningService } from "./platform-admin-provisioning.service.js";

import type { PlatformAdminContext } from "../types/platform-admin-context.js";

export interface PlatformAdminMutationContext {
  requestId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export type PlatformAdminCandidateReason =
  | "USER_NOT_ACTIVE"
  | "ALREADY_ADMIN"
  | null;

function assertPrimaryOwner(
  actor: PlatformAdminContext
): void {
  if (
    !actor.isPrimaryOwner ||
    actor.role !==
      PlatformAdminRole.PLATFORM_SUPER_ADMIN ||
    actor.status !== PlatformAdminStatus.ACTIVE
  ) {
    throw new AppError(
      "Only the designated primary platform owner can manage platform administrators.",
      403,
      ErrorCode.PLATFORM_PRIMARY_OWNER_REQUIRED
    );
  }
}

export class PlatformAdminManagementService {
  // ==================================================
  // Reads
  // ==================================================

  static async list(
    actor: PlatformAdminContext,
    query: ListPlatformAdminsQueryDto
  ) {
    assertPrimaryOwner(actor);

    const result = await PlatformAdminRepository.listAdmins({
      q: query.q,
      role: query.role,
      status: query.status,
      cursor: query.cursor,
      limit: query.limit,
    });

    return {
      items: result.items.map((item) =>
        PlatformAdminManagementMapper.toListItem(item)
      ),
      nextCursor: result.nextCursor
        ? encodePlatformAdminCursor(result.nextCursor)
        : null,
      hasMore: result.hasMore,
    };
  }

  static async get(
    actor: PlatformAdminContext,
    adminId: string
  ) {
    assertPrimaryOwner(actor);

    const admin =
      await PlatformAdminRepository.findDetailById(adminId);

    if (!admin) {
      throw new AppError(
        "Administrator not found.",
        404,
        ErrorCode.NOT_FOUND
      );
    }

    const auditRows =
      await PlatformAuditRepository.findByTargetAdminId(
        adminId
      );

    return PlatformAdminManagementMapper.toDetail(
      admin,
      auditRows
    );
  }

  /**
   * Read-only eligibility review for the create form. It never mutates the
   * candidate and never grants privilege.
   */
  static async lookupCandidate(
    actor: PlatformAdminContext,
    email: string
  ) {
    assertPrimaryOwner(actor);

    const user =
      await PlatformAdminRepository.findAdminCandidateByEmail(
        email
      );

    if (!user) {
      throw new AppError(
        "No registered Strus user exists with this email address.",
        404,
        ErrorCode.USER_NOT_FOUND
      );
    }

    let reason: PlatformAdminCandidateReason = null;

    if (
      user.status !== UserStatus.ACTIVE ||
      user.deletedAt
    ) {
      reason = "USER_NOT_ACTIVE";
    } else if (user.platformAdmin) {
      reason = "ALREADY_ADMIN";
    }

    return {
      user: PlatformAdminManagementMapper.toCandidate(user),
      eligible: reason === null,
      reason,
    };
  }

  // ==================================================
  // Mutations
  // ==================================================

  static async create(
    actor: PlatformAdminContext,
    input: CreatePlatformAdminDto,
    context: PlatformAdminMutationContext
  ) {
    assertPrimaryOwner(actor);

    let userId = input.userId;

    if (!userId && input.email) {
      const user =
        await PlatformAdminRepository.findUserByEmail(
          input.email
        );

      if (!user) {
        throw new AppError(
          "No registered Strus user exists with this email address.",
          404,
          ErrorCode.USER_NOT_FOUND
        );
      }

      userId = user.id;
    }

    if (!userId) {
      throw new AppError(
        "A user id or email is required.",
        400,
        ErrorCode.VALIDATION_ERROR
      );
    }

    const admin = await PlatformAdminProvisioningService.provision(
      {
        userId,
        role: input.role,
        actor: {
          type: "PLATFORM_ADMIN",
          adminId: actor.id,
        },
        reason: input.reason,
        requestId: context.requestId,
        ipAddress: context.ipAddress,
        userAgent: context.userAgent,
      }
    );

    return PlatformAdminManagementService.get(actor, admin.id);
  }

  static async changeRole(
    actor: PlatformAdminContext,
    adminId: string,
    input: ChangePlatformAdminRoleDto,
    context: PlatformAdminMutationContext
  ) {
    assertPrimaryOwner(actor);

    const target = await this.requireTarget(adminId);

    await PlatformAdminProvisioningService.changeRole({
      userId: target.userId,
      role: input.role,
      actor: {
        type: "PLATFORM_ADMIN",
        adminId: actor.id,
      },
      reason: input.reason,
      requestId: context.requestId,
      ipAddress: context.ipAddress,
      userAgent: context.userAgent,
    });

    return PlatformAdminManagementService.get(actor, adminId);
  }

  static async suspend(
    actor: PlatformAdminContext,
    adminId: string,
    reason: string,
    context: PlatformAdminMutationContext
  ) {
    assertPrimaryOwner(actor);

    const target = await this.requireTarget(adminId);

    await PlatformAdminProvisioningService.suspend({
      userId: target.userId,
      actor: {
        type: "PLATFORM_ADMIN",
        adminId: actor.id,
      },
      reason,
      requestId: context.requestId,
      ipAddress: context.ipAddress,
      userAgent: context.userAgent,
    });

    return PlatformAdminManagementService.get(actor, adminId);
  }

  static async restore(
    actor: PlatformAdminContext,
    adminId: string,
    reason: string,
    context: PlatformAdminMutationContext
  ) {
    assertPrimaryOwner(actor);

    const target = await this.requireTarget(adminId);

    await PlatformAdminProvisioningService.restore({
      userId: target.userId,
      actor: {
        type: "PLATFORM_ADMIN",
        adminId: actor.id,
      },
      reason,
      requestId: context.requestId,
      ipAddress: context.ipAddress,
      userAgent: context.userAgent,
    });

    return PlatformAdminManagementService.get(actor, adminId);
  }

  static async revoke(
    actor: PlatformAdminContext,
    adminId: string,
    reason: string,
    context: PlatformAdminMutationContext
  ) {
    assertPrimaryOwner(actor);

    const target = await this.requireTarget(adminId);

    await PlatformAdminProvisioningService.revoke({
      userId: target.userId,
      actor: {
        type: "PLATFORM_ADMIN",
        adminId: actor.id,
      },
      reason,
      requestId: context.requestId,
      ipAddress: context.ipAddress,
      userAgent: context.userAgent,
    });

    return PlatformAdminManagementService.get(actor, adminId);
  }

  static async regrant(
    actor: PlatformAdminContext,
    adminId: string,
    input: RegrantPlatformAdminDto,
    context: PlatformAdminMutationContext
  ) {
    assertPrimaryOwner(actor);

    const target = await this.requireTarget(adminId);

    await PlatformAdminProvisioningService.regrant({
      userId: target.userId,
      role: input.role,
      actor: {
        type: "PLATFORM_ADMIN",
        adminId: actor.id,
      },
      reason: input.reason,
      requestId: context.requestId,
      ipAddress: context.ipAddress,
      userAgent: context.userAgent,
    });

    return PlatformAdminManagementService.get(actor, adminId);
  }

  private static async requireTarget(adminId: string) {
    const target = await PlatformAdminRepository.findById(adminId);

    if (!target) {
      throw new AppError(
        "Administrator not found.",
        404,
        ErrorCode.NOT_FOUND
      );
    }

    return target;
  }
}
