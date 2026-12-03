import { prisma } from "../../../core/database/prisma.js";
import { AppError } from "../../../core/errors/AppError.js";
import { ErrorCode } from "../../../core/errors/ErrorCodes.js";

import {
  PlatformAdminRole,
  PlatformAdminStatus,
  PlatformAuditAction,
  PlatformAuditActorType,
  PlatformAuditSource,
  UserStatus,
} from "../../../generated/prisma/enums.js";

import type { PlatformAdmin } from "../../../generated/prisma/client.js";

import { platformOperatorHandleSchema } from "../audit/platform-audit-metadata.schema.js";
import { decidePlatformAdminTransition } from "../policy/platform-admin-policy.js";
import { PlatformAdminRepository } from "../repositories/platform-admin.repository.js";
import { PlatformAuditService } from "./platform-audit.service.js";

import type {
  PlatformAdminActor,
  PlatformAdminTransition,
} from "../types/platform-admin-transition.js";

interface MutationAttribution {
  actor: PlatformAdminActor;
  reason: string;
  requestId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export interface BootstrapPlatformAdminInput {
  userId: string;
  operator: string;
  reason: string;
  requestId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export interface DesignatePrimaryOwnerInput {
  userId: string;
  operator: string;
  reason: string;
  requestId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export interface ProvisionPlatformAdminInput
  extends MutationAttribution {
  userId: string;
  role: PlatformAdminRole;
}

export interface ChangePlatformAdminRoleInput
  extends MutationAttribution {
  userId: string;
  role: PlatformAdminRole;
}

export interface PlatformAdminMutationInput
  extends MutationAttribution {
  userId: string;
}

export interface RegrantPlatformAdminInput
  extends MutationAttribution {
  userId: string;
  role: PlatformAdminRole;
}

interface ExecuteTransitionInput
  extends MutationAttribution {
  transition: PlatformAdminTransition;
  userId: string;
  requestedRole?: PlatformAdminRole;
}

const AUDIT_ACTION_BY_TRANSITION: Record<
  PlatformAdminTransition,
  PlatformAuditAction
> = {
  BOOTSTRAP: PlatformAuditAction.ADMIN_BOOTSTRAPPED,
  PROVISION: PlatformAuditAction.ADMIN_PROVISIONED,
  ROLE_CHANGE: PlatformAuditAction.ADMIN_ROLE_CHANGED,
  SUSPEND: PlatformAuditAction.ADMIN_SUSPENDED,
  RESTORE: PlatformAuditAction.ADMIN_RESTORED,
  REVOKE: PlatformAuditAction.ADMIN_REVOKED,
  REGRANT: PlatformAuditAction.ADMIN_REGRANTED,
};

/**
 * Transitions that make the underlying account usable as an administrator.
 * Suspending/revoking remains possible for inactive users so governance can
 * always be reduced.
 */
const REQUIRES_ELIGIBLE_USER: ReadonlySet<PlatformAdminTransition> =
  new Set([
    "BOOTSTRAP",
    "PROVISION",
    "RESTORE",
    "REGRANT",
  ]);

function validateActor(actor: PlatformAdminActor): void {
  if (actor.type === "PLATFORM_ADMIN" && !actor.adminId) {
    throw new AppError(
      "The authenticated platform administrator actor is invalid.",
      403,
      ErrorCode.PLATFORM_ACCESS_DENIED
    );
  }

  // No Phase 2A caller provisions administrators as SYSTEM. Automated jobs
  // must gain an explicit, separately reviewed code path before they can.
  if (actor.type === "SYSTEM") {
    throw new AppError(
      "System actors cannot provision platform administrators.",
      403,
      ErrorCode.PLATFORM_ACCESS_DENIED
    );
  }

  if (actor.type === "CLI_OPERATOR") {
    const operator = platformOperatorHandleSchema.safeParse(
      actor.operator
    );

    if (!operator.success) {
      throw new AppError(
        "The declared CLI operator handle is invalid.",
        400,
        ErrorCode.PLATFORM_PROVISIONING_REFUSED
      );
    }
  }
}

export class PlatformAdminProvisioningService {
  // ==================================================
  // Bootstrap
  // ==================================================

  static bootstrap(
    input: BootstrapPlatformAdminInput
  ): Promise<PlatformAdmin> {
    return this.executeTransition({
      transition: "BOOTSTRAP",
      userId: input.userId,
      reason: input.reason,
      requestId: input.requestId,
      ipAddress: input.ipAddress,
      userAgent: input.userAgent,
      actor: {
        type: "CLI_OPERATOR",
        operator: input.operator,
      },
    });
  }

  /**
   * Explicitly designates the single primary platform owner.
   *
   * This is deliberately CLI-only and never exposed through the admin API.
   * It requires an existing, active PLATFORM_SUPER_ADMIN and refuses if an
   * owner already exists. The database trigger only accepts the write while
   * the transaction-local designation setting is enabled.
   */
  static designatePrimaryOwner(
    input: DesignatePrimaryOwnerInput,
    prismaClient: typeof prisma = prisma
  ): Promise<PlatformAdmin> {
    const actor: PlatformAdminActor = {
      type: "CLI_OPERATOR",
      operator: input.operator,
    };

    validateActor(actor);

    return prismaClient.$transaction(async (tx) => {
      await PlatformAdminRepository.lockGovernance(tx);

      const user = await tx.user.findUnique({
        where: {
          id: input.userId,
        },
        select: {
          id: true,
          status: true,
          deletedAt: true,
        },
      });

      if (
        !user ||
        user.status !== UserStatus.ACTIVE ||
        user.deletedAt
      ) {
        throw new AppError(
          "The primary owner must be an active, non-deleted user.",
          400,
          ErrorCode.PLATFORM_USER_NOT_ELIGIBLE
        );
      }

      const current = await tx.platformAdmin.findUnique({
        where: {
          userId: input.userId,
        },
      });

      if (
        !current ||
        current.role !== PlatformAdminRole.PLATFORM_SUPER_ADMIN ||
        current.status !== PlatformAdminStatus.ACTIVE
      ) {
        throw new AppError(
          "The primary owner must already be an active platform super administrator.",
          409,
          ErrorCode.PLATFORM_INVALID_TRANSITION
        );
      }

      if (current.isPrimaryOwner) {
        throw new AppError(
          "This administrator is already the designated primary owner.",
          409,
          ErrorCode.PLATFORM_NOOP_TRANSITION
        );
      }

      const existingOwner =
        await PlatformAdminRepository.findPrimaryOwnerInTransaction(
          tx
        );

      if (existingOwner) {
        throw new AppError(
          "A primary platform owner is already designated. Ownership cannot be reassigned through ordinary operations.",
          409,
          ErrorCode.PLATFORM_PROVISIONING_REFUSED
        );
      }

      // Transaction-local opt-in understood by the database protection
      // trigger. It exists only on this trusted CLI path.
      await tx.$queryRaw`
        SELECT set_config(
          'strus.primary_owner_designation',
          'on',
          true
        )::text
      `;

      const row = await PlatformAdminRepository.update(
        tx,
        current.id,
        {
          isPrimaryOwner: true,
        }
      );

      await PlatformAuditService.record(tx, {
        actorType: PlatformAuditActorType.CLI_OPERATOR,
        actorAdminId: null,
        declaredOperator: input.operator,
        source: PlatformAuditSource.PROVISIONING_CLI,
        targetAdminId: row.id,
        targetUserId: user.id,
        action: PlatformAuditAction.ADMIN_OWNER_DESIGNATED,
        metadata: {
          reason: input.reason,
          fromRole: current.role,
          fromStatus: current.status,
          toRole: row.role,
          toStatus: row.status,
        },
        requestId: input.requestId,
        ipAddress: input.ipAddress,
        userAgent: input.userAgent,
      });

      return row;
    });
  }

  // ==================================================
  // Provision / Regrant / Role Change
  // ==================================================

  static provision(
    input: ProvisionPlatformAdminInput
  ): Promise<PlatformAdmin> {
    return this.executeTransition({
      transition: "PROVISION",
      userId: input.userId,
      requestedRole: input.role,
      actor: input.actor,
      reason: input.reason,
      requestId: input.requestId,
      ipAddress: input.ipAddress,
      userAgent: input.userAgent,
    });
  }

  static regrant(
    input: RegrantPlatformAdminInput
  ): Promise<PlatformAdmin> {
    return this.executeTransition({
      transition: "REGRANT",
      userId: input.userId,
      requestedRole: input.role,
      actor: input.actor,
      reason: input.reason,
      requestId: input.requestId,
      ipAddress: input.ipAddress,
      userAgent: input.userAgent,
    });
  }

  static changeRole(
    input: ChangePlatformAdminRoleInput
  ): Promise<PlatformAdmin> {
    return this.executeTransition({
      transition: "ROLE_CHANGE",
      userId: input.userId,
      requestedRole: input.role,
      actor: input.actor,
      reason: input.reason,
      requestId: input.requestId,
      ipAddress: input.ipAddress,
      userAgent: input.userAgent,
    });
  }

  // ==================================================
  // Suspend / Restore / Revoke
  // ==================================================

  static suspend(
    input: PlatformAdminMutationInput
  ): Promise<PlatformAdmin> {
    return this.executeTransition({
      transition: "SUSPEND",
      ...input,
    });
  }

  static restore(
    input: PlatformAdminMutationInput
  ): Promise<PlatformAdmin> {
    return this.executeTransition({
      transition: "RESTORE",
      ...input,
    });
  }

  static revoke(
    input: PlatformAdminMutationInput
  ): Promise<PlatformAdmin> {
    return this.executeTransition({
      transition: "REVOKE",
      ...input,
    });
  }

  // ==================================================
  // Shared Transaction
  // ==================================================

  private static async executeTransition(
    input: ExecuteTransitionInput
  ): Promise<PlatformAdmin> {
    validateActor(input.actor);

    return prisma.$transaction(async (tx) => {
      await PlatformAdminRepository.lockGovernance(tx);

      const user = await tx.user.findUnique({
        where: {
          id: input.userId,
        },
        select: {
          id: true,
          status: true,
          deletedAt: true,
        },
      });

      if (!user) {
        throw new AppError(
          "The target user does not exist.",
          404,
          ErrorCode.PLATFORM_USER_NOT_ELIGIBLE
        );
      }

      if (
        REQUIRES_ELIGIBLE_USER.has(input.transition) &&
        (user.status !== UserStatus.ACTIVE || user.deletedAt)
      ) {
        throw new AppError(
          "The target user must be active and not deleted.",
          400,
          ErrorCode.PLATFORM_USER_NOT_ELIGIBLE
        );
      }

      // Defense in depth for the authenticated API path. Middleware already
      // resolved an active PlatformAdmin; the service re-verifies that the
      // actor is an active super administrator before writing provenance.
      if (input.actor.type === "PLATFORM_ADMIN") {
        const actorRow = await tx.platformAdmin.findUnique({
          where: {
            id: input.actor.adminId,
          },
          select: {
            role: true,
            status: true,
            isPrimaryOwner: true,
            user: {
              select: {
                status: true,
                deletedAt: true,
              },
            },
          },
        });

        if (
          !actorRow ||
          actorRow.status !== PlatformAdminStatus.ACTIVE ||
          actorRow.role !==
            PlatformAdminRole.PLATFORM_SUPER_ADMIN ||
          actorRow.user.status !== UserStatus.ACTIVE ||
          actorRow.user.deletedAt
        ) {
          throw new AppError(
            "Only an active super administrator can manage platform administrators.",
            403,
            ErrorCode.PLATFORM_ACCESS_DENIED
          );
        }

        if (!actorRow.isPrimaryOwner) {
          throw new AppError(
            "Only the designated primary platform owner can manage platform administrators.",
            403,
            ErrorCode.PLATFORM_PRIMARY_OWNER_REQUIRED
          );
        }
      }

      const current = await tx.platformAdmin.findUnique({
        where: {
          userId: input.userId,
        },
      });

      const activeSuperAdminCount =
        await PlatformAdminRepository.countActiveSuperAdmins(
          tx
        );

      // CLI operators are unverified. They may not bootstrap (that path has
      // its own zero-super guard) or act when governance has disappeared.
      if (
        input.actor.type === "CLI_OPERATOR" &&
        input.transition !== "BOOTSTRAP" &&
        activeSuperAdminCount === 0
      ) {
        throw new AppError(
          "No active super administrator exists. Use bootstrap before any other CLI mutation.",
          409,
          ErrorCode.PLATFORM_PROVISIONING_REFUSED
        );
      }

      const decision = decidePlatformAdminTransition({
        transition: input.transition,
        current: current
          ? {
              role: current.role,
              status: current.status,
              isPrimaryOwner: current.isPrimaryOwner,
            }
          : null,
        requestedRole: input.requestedRole,
        actorAdminId:
          input.actor.type === "PLATFORM_ADMIN"
            ? input.actor.adminId
            : null,
        targetAdminId: current?.id ?? null,
        activeSuperAdminCount,
        // Super administrator assignment remains a break-glass CLI
        // capability. Authenticated administrator APIs fail closed.
        allowSuperAdminAssignment:
          input.actor.type === "CLI_OPERATOR",
      });

      const now = new Date();

      // createdById is creation provenance for the authenticated admin API
      // only. Bootstrap and every CLI-originated provisioning leave it NULL;
      // CLI provenance lives in PlatformAuditLog.declaredOperator.
      const createdById =
        input.actor.type === "PLATFORM_ADMIN" &&
        input.transition === "PROVISION"
          ? input.actor.adminId
          : null;

      const row = current
        ? await PlatformAdminRepository.update(tx, current.id, {
            role: decision.nextRole,
            status: decision.nextStatus,
            ...(decision.setSuspendedAt
              ? { suspendedAt: now }
              : {}),
            ...(decision.clearSuspendedAt
              ? { suspendedAt: null }
              : {}),
            ...(decision.setRevokedAt
              ? { revokedAt: now }
              : {}),
            ...(decision.clearRevokedAt
              ? { revokedAt: null }
              : {}),
            ...(decision.roleChanged
              ? { lastRoleChangedAt: now }
              : {}),
          })
        : await PlatformAdminRepository.create(tx, {
            userId: input.userId,
            role: decision.nextRole,
            status: decision.nextStatus,
            createdById,
          });

      const auditActor =
        input.actor.type === "PLATFORM_ADMIN"
          ? {
              actorType:
                PlatformAuditActorType.PLATFORM_ADMIN,
              actorAdminId: input.actor.adminId,
              declaredOperator: null,
              source: PlatformAuditSource.ADMIN_API,
            }
          : input.actor.type === "CLI_OPERATOR"
            ? {
                actorType:
                  PlatformAuditActorType.CLI_OPERATOR,
                actorAdminId: null,
                declaredOperator: input.actor.operator,
                source:
                  PlatformAuditSource.PROVISIONING_CLI,
              }
            : {
                actorType: PlatformAuditActorType.SYSTEM,
                actorAdminId: null,
                declaredOperator: null,
                source: PlatformAuditSource.SYSTEM_JOB,
              };

      await PlatformAuditService.record(tx, {
        ...auditActor,
        targetAdminId: row.id,
        targetUserId: user.id,
        action:
          AUDIT_ACTION_BY_TRANSITION[input.transition],
        metadata: {
          reason: input.reason,
          ...(current
            ? {
                fromRole: current.role,
                fromStatus: current.status,
              }
            : {}),
          toRole: row.role,
          toStatus: row.status,
        },
        requestId: input.requestId,
        ipAddress: input.ipAddress,
        userAgent: input.userAgent,
      });

      return row;
    });
  }
}
