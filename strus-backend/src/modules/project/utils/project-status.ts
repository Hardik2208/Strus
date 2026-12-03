import { ProjectStatus } from "../../../generated/prisma/enums.js";

/**
 * Conditional transition selector for project status changes. The count from
 * the matching updateMany is the concurrency guard: a losing request gets 0.
 */
export function buildProjectStatusTransitionWhere(
  projectId: string,
  expectedStatuses: readonly ProjectStatus[]
) {
  return {
    id: projectId,
    deletedAt: null,
    status: {
      in: [...expectedStatuses],
    },
  };
}
