import type { AuditAction } from "../../../generated/prisma/enums.js";

export interface WorkspaceAuditTargetUser {
  id: string;

  username: string | null;

  firstName: string | null;

  lastName: string | null;
}

export interface WorkspaceAuditResponse {
  id: string;

  action: AuditAction;

  actor: {
    id: string;
    username: string;
    firstName: string;
    lastName: string;
    avatarUrl: string | null;
  };

  entityId: string | null;

  metadata: unknown;

  /**
   * Resolved identity of the user referenced by the event (invited user,
   * new owner, etc.). Null when the event has no target user or the user
   * no longer exists. The frontend must never render a raw UUID.
   */
  targetUser: WorkspaceAuditTargetUser | null;

  createdAt: Date;
}
