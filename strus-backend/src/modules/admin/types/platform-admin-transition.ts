import type {
  PlatformAdminRole,
  PlatformAdminStatus,
} from "../../../generated/prisma/enums.js";

export type PlatformAdminTransition =
  | "BOOTSTRAP"
  | "PROVISION"
  | "ROLE_CHANGE"
  | "SUSPEND"
  | "RESTORE"
  | "REVOKE"
  | "REGRANT";

/**
 * Who is performing a mutation.
 *
 * PLATFORM_ADMIN is the only verified actor. CLI_OPERATOR is deliberately
 * marked unverified: a shell operator can declare a handle, but that handle is
 * not an authenticated PlatformAdmin identity and must never be recorded as
 * one. SYSTEM is reserved for automated jobs.
 */
export type PlatformAdminActor =
  | { type: "PLATFORM_ADMIN"; adminId: string }
  | { type: "CLI_OPERATOR"; operator: string }
  | { type: "SYSTEM" };

export interface PlatformAdminCurrentState {
  role: PlatformAdminRole;
  status: PlatformAdminStatus;
  /**
   * True only for the single designated primary owner. Optional for older
   * callers/tests; absent is treated as false.
   */
  isPrimaryOwner?: boolean;
}

export interface PlatformAdminTransitionDecision {
  nextRole: PlatformAdminRole;
  nextStatus: PlatformAdminStatus;
  setSuspendedAt: boolean;
  clearSuspendedAt: boolean;
  setRevokedAt: boolean;
  clearRevokedAt: boolean;
  roleChanged: boolean;
}
