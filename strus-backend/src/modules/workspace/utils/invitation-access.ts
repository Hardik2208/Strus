import {
  WorkspaceInvitationStatus,
  WorkspaceRole,
} from "../../../generated/prisma/enums.js";

export function canListWorkspaceInvitations(
  role: string | null | undefined
): boolean {
  return role === WorkspaceRole.OWNER;
}

export function buildWorkspaceInvitationsWhere(
  workspaceId: string
) {
  return {
    workspaceId,
    status: WorkspaceInvitationStatus.PENDING,
  };
}
