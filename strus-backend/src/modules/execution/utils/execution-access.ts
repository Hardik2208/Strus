import { WorkspaceRole } from "../../../generated/prisma/enums.js";

export function canUseWorkspaceExecutionAccess(
  role: string | null | undefined
): boolean {
  return (
    role === WorkspaceRole.OWNER ||
    role === WorkspaceRole.ADMIN
  );
}

export function isProjectClient(
  projectCreatedById: string,
  userId: string
): boolean {
  return projectCreatedById === userId;
}
