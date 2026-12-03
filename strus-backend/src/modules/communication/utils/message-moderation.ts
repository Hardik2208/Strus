import { WorkspaceRole } from "../../../generated/prisma/enums.js";

export interface MessageDeletionPermissionInput {
  actorId: string;
  senderId: string;
  conversation: {
    workspaceId: string | null;
    projectId: string | null;
    projectCreatorId?: string | null;
  };
  actorWorkspaceRole?: WorkspaceRole | null;
  senderWorkspaceRole?: WorkspaceRole | null;
}

/**
 * Backend-authoritative deletion policy. Project conversations are keyed by
 * the project creator (CLIENT); everyone else is a PROFESSIONAL and may only
 * delete their own messages. Workspace moderation follows the member hierarchy.
 */
export function canDeleteMessage(
  input: MessageDeletionPermissionInput
): boolean {
  if (input.actorId === input.senderId) {
    return true;
  }

  if (input.conversation.projectId) {
    return (
      input.conversation.projectCreatorId !== null &&
      input.conversation.projectCreatorId !== undefined &&
      input.conversation.projectCreatorId === input.actorId
    );
  }

  if (!input.conversation.workspaceId) {
    return false;
  }

  if (
    input.actorWorkspaceRole === WorkspaceRole.OWNER
  ) {
    return Boolean(input.senderWorkspaceRole);
  }

  if (
    input.actorWorkspaceRole === WorkspaceRole.ADMIN
  ) {
    return (
      input.senderWorkspaceRole ===
      WorkspaceRole.MEMBER
    );
  }

  return false;
}
