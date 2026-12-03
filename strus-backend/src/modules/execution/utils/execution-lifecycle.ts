import {
  MilestoneStatus,
  ProjectSetupStage,
  ProjectStatus,
} from "../../../generated/prisma/enums.js";

/**
 * Pure conditional-update selector used to claim a planning stage exactly
 * once. The database update is the serialization point; a stale request gets
 * count 0 and must be rejected as a conflict.
 */
export function buildSetupStageClaimWhere(
  projectId: string,
  expectedStage: ProjectSetupStage
) {
  return {
    id: projectId,
    deletedAt: null,
    status: ProjectStatus.DRAFT,
    setupStage: expectedStage,
  };
}

/**
 * Pure conditional-update selector for claiming an active milestone. Soft
 * deleted rows must never satisfy a state claim.
 */
export function buildMilestoneStateClaimWhere(
  milestoneId: string,
  expectedStatuses: MilestoneStatus[]
) {
  return {
    id: milestoneId,
    deletedAt: null,
    status: {
      in: expectedStatuses,
    },
  };
}
