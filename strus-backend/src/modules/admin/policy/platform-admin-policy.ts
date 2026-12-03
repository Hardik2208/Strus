import { AppError } from "../../../core/errors/AppError.js";
import { ErrorCode } from "../../../core/errors/ErrorCodes.js";

import {
  PlatformAdminRole,
  PlatformAdminStatus,
} from "../../../generated/prisma/enums.js";

import type {
  PlatformAdminCurrentState,
  PlatformAdminTransition,
  PlatformAdminTransitionDecision,
} from "../types/platform-admin-transition.js";

export interface PlatformAdminPolicyInput {
  transition: PlatformAdminTransition;
  current: PlatformAdminCurrentState | null;
  requestedRole?: PlatformAdminRole;
  actorAdminId?: string | null;
  targetAdminId?: string | null;
  /**
   * Number of ACTIVE PLATFORM_SUPER_ADMIN rows before the transition. Callers
   * compute this under the governance advisory lock inside the transaction.
   */
  activeSuperAdminCount: number;
  /**
   * Super administrator assignment is a bootstrap/break-glass CLI capability.
   * The authenticated administrator API must never assign it. Defaults to
   * false so an unconfigured caller fails closed.
   */
  allowSuperAdminAssignment?: boolean;
}

function invalidTransition(message: string): never {
  throw new AppError(
    message,
    409,
    ErrorCode.PLATFORM_INVALID_TRANSITION
  );
}

function requireRole(
  requestedRole: PlatformAdminRole | undefined
): PlatformAdminRole {
  if (!requestedRole) {
    throw new AppError(
      "A platform administrator role is required for this transition.",
      400,
      ErrorCode.PLATFORM_INVALID_TRANSITION
    );
  }

  return requestedRole;
}

function isSelfAction(
  actorAdminId: string | null | undefined,
  targetAdminId: string | null | undefined
): boolean {
  return Boolean(
    actorAdminId &&
      targetAdminId &&
      actorAdminId === targetAdminId
  );
}

function assertRoleAssignable(
  role: PlatformAdminRole,
  allowSuperAdminAssignment: boolean
): void {
  if (
    role === PlatformAdminRole.PLATFORM_SUPER_ADMIN &&
    !allowSuperAdminAssignment
  ) {
    throw new AppError(
      "Platform super administrator cannot be assigned through this operation.",
      403,
      ErrorCode.PLATFORM_ROLE_NOT_ASSIGNABLE
    );
  }
}

/**
 * The single designated primary owner is structurally special. No
 * administrator-management transition may demote, suspend, revoke, restore or
 * otherwise rewrite that row. The database trigger independently enforces the
 * same invariant.
 */
function assertOwnerIsNotTarget(
  current: PlatformAdminCurrentState | null
): void {
  if (current?.isPrimaryOwner) {
    throw new AppError(
      "The primary platform owner is protected and cannot be modified through administrator management.",
      403,
      ErrorCode.PLATFORM_PRIMARY_OWNER_PROTECTED
    );
  }
}

/**
 * Pure transition policy shared by the CLI, the future authenticated admin
 * API, and tests. All invariants live here; command handlers must not
 * duplicate them.
 */
export function decidePlatformAdminTransition(
  input: PlatformAdminPolicyInput
): PlatformAdminTransitionDecision {
  const {
    transition,
    current,
    requestedRole,
    actorAdminId,
    targetAdminId,
    allowSuperAdminAssignment = false,
  } = input;

  // ACTIVE SUPER_ADMIN rows excluding the target. A suspended or revoked
  // super-admin is not counted, because it cannot exercise the privilege.
  const targetIsActiveSuperAdmin =
    current?.status === PlatformAdminStatus.ACTIVE &&
    current.role === PlatformAdminRole.PLATFORM_SUPER_ADMIN;

  const otherActiveSuperAdmins = Math.max(
    input.activeSuperAdminCount -
      (targetIsActiveSuperAdmin ? 1 : 0),
    0
  );

  const selfAction = isSelfAction(
    actorAdminId,
    targetAdminId
  );

  switch (transition) {
    case "BOOTSTRAP": {
      if (current) {
        throw new AppError(
          "This user already has a platform administration record. Use regrant or a role change instead.",
          409,
          ErrorCode.PLATFORM_PROVISIONING_REFUSED
        );
      }

      if (input.activeSuperAdminCount !== 0) {
        throw new AppError(
          "Bootstrap is only allowed when no active super administrator exists.",
          409,
          ErrorCode.PLATFORM_PROVISIONING_REFUSED
        );
      }

      return {
        nextRole: PlatformAdminRole.PLATFORM_SUPER_ADMIN,
        nextStatus: PlatformAdminStatus.ACTIVE,
        setSuspendedAt: false,
        clearSuspendedAt: false,
        setRevokedAt: false,
        clearRevokedAt: false,
        roleChanged: false,
      };
    }

    case "PROVISION": {
      if (current) {
        throw new AppError(
          "This user already has a platform administration record.",
          409,
          ErrorCode.PLATFORM_PROVISIONING_REFUSED
        );
      }

      const provisionRole = requireRole(requestedRole);

      assertRoleAssignable(
        provisionRole,
        allowSuperAdminAssignment
      );

      return {
        nextRole: provisionRole,
        nextStatus: PlatformAdminStatus.ACTIVE,
        setSuspendedAt: false,
        clearSuspendedAt: false,
        setRevokedAt: false,
        clearRevokedAt: false,
        roleChanged: false,
      };
    }

    case "ROLE_CHANGE": {
      assertOwnerIsNotTarget(current);

      if (current?.status !== PlatformAdminStatus.ACTIVE) {
        invalidTransition(
          "Role changes are only allowed for active platform administrators."
        );
      }

      const nextRole = requireRole(requestedRole);

      assertRoleAssignable(
        nextRole,
        allowSuperAdminAssignment
      );

      if (nextRole === current.role) {
        throw new AppError(
          "The requested role is already assigned.",
          409,
          ErrorCode.PLATFORM_NOOP_TRANSITION
        );
      }

      if (
        selfAction &&
        current.role ===
          PlatformAdminRole.PLATFORM_SUPER_ADMIN &&
        nextRole !== PlatformAdminRole.PLATFORM_SUPER_ADMIN
      ) {
        throw new AppError(
          "Administrators cannot demote themselves.",
          403,
          ErrorCode.PLATFORM_SELF_ACTION_FORBIDDEN
        );
      }

      if (
        current.role ===
          PlatformAdminRole.PLATFORM_SUPER_ADMIN &&
        nextRole !==
          PlatformAdminRole.PLATFORM_SUPER_ADMIN &&
        otherActiveSuperAdmins < 1
      ) {
        throw new AppError(
          "The last active super administrator cannot be demoted.",
          409,
          ErrorCode.PLATFORM_LAST_SUPER_ADMIN
        );
      }

      return {
        nextRole,
        nextStatus: PlatformAdminStatus.ACTIVE,
        setSuspendedAt: false,
        clearSuspendedAt: false,
        setRevokedAt: false,
        clearRevokedAt: false,
        roleChanged: true,
      };
    }

    case "SUSPEND": {
      assertOwnerIsNotTarget(current);

      if (current?.status !== PlatformAdminStatus.ACTIVE) {
        invalidTransition(
          "Only active platform administrators can be suspended."
        );
      }

      if (selfAction) {
        throw new AppError(
          "Administrators cannot suspend themselves.",
          403,
          ErrorCode.PLATFORM_SELF_ACTION_FORBIDDEN
        );
      }

      if (
        current.role ===
          PlatformAdminRole.PLATFORM_SUPER_ADMIN &&
        otherActiveSuperAdmins < 1
      ) {
        throw new AppError(
          "The last active super administrator cannot be suspended.",
          409,
          ErrorCode.PLATFORM_LAST_SUPER_ADMIN
        );
      }

      return {
        nextRole: current.role,
        nextStatus: PlatformAdminStatus.SUSPENDED,
        setSuspendedAt: true,
        clearSuspendedAt: false,
        setRevokedAt: false,
        clearRevokedAt: false,
        roleChanged: false,
      };
    }

    case "RESTORE": {
      assertOwnerIsNotTarget(current);

      if (current?.status !== PlatformAdminStatus.SUSPENDED) {
        invalidTransition(
          "Only suspended platform administrators can be restored."
        );
      }

      return {
        // Restore preserves the stored role exactly.
        nextRole: current.role,
        nextStatus: PlatformAdminStatus.ACTIVE,
        setSuspendedAt: false,
        clearSuspendedAt: true,
        setRevokedAt: false,
        clearRevokedAt: false,
        roleChanged: false,
      };
    }

    case "REVOKE": {
      assertOwnerIsNotTarget(current);

      if (
        current?.status !== PlatformAdminStatus.ACTIVE &&
        current?.status !== PlatformAdminStatus.SUSPENDED
      ) {
        invalidTransition(
          "Only active or suspended platform administrators can be revoked."
        );
      }

      if (selfAction) {
        throw new AppError(
          "Administrators cannot revoke themselves.",
          403,
          ErrorCode.PLATFORM_SELF_ACTION_FORBIDDEN
        );
      }

      if (
        current.status === PlatformAdminStatus.ACTIVE &&
        current.role ===
          PlatformAdminRole.PLATFORM_SUPER_ADMIN &&
        otherActiveSuperAdmins < 1
      ) {
        throw new AppError(
          "The last active super administrator cannot be revoked.",
          409,
          ErrorCode.PLATFORM_LAST_SUPER_ADMIN
        );
      }

      return {
        nextRole: current.role,
        nextStatus: PlatformAdminStatus.REVOKED,
        setSuspendedAt: false,
        clearSuspendedAt: true,
        setRevokedAt: true,
        clearRevokedAt: false,
        roleChanged: false,
      };
    }

    case "REGRANT": {
      assertOwnerIsNotTarget(current);

      if (current?.status !== PlatformAdminStatus.REVOKED) {
        invalidTransition(
          "Only revoked platform administrators can be regranted."
        );
      }

      const nextRole = requireRole(requestedRole);

      assertRoleAssignable(
        nextRole,
        allowSuperAdminAssignment
      );

      return {
        nextRole,
        nextStatus: PlatformAdminStatus.ACTIVE,
        setSuspendedAt: false,
        clearSuspendedAt: true,
        setRevokedAt: false,
        clearRevokedAt: true,
        roleChanged: nextRole !== current.role,
      };
    }
  }
}
