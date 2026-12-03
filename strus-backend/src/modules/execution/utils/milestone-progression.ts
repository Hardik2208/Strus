import type { Prisma } from "../../../generated/prisma/client.js";
import { MilestoneStatus } from "../../../generated/prisma/enums.js";

import {
  canUseWorkspaceExecutionAccess,
  isProjectClient,
} from "./execution-access.js";

export interface ExecutionViewerScope {
  canViewAll: boolean;
  participantId: string | null;
}

export interface ExecutionViewerScopeInput {
  projectCreatedById: string;
  userId: string;
  workspaceRole: string | null | undefined;
  participantId: string | null;
}

/**
 * Client and workspace owners/admins see the whole project. A professional is
 * restricted to milestones assigned to their accepted agreement participant.
 */
export function buildExecutionViewerScope(
  input: ExecutionViewerScopeInput
): ExecutionViewerScope {
  if (isProjectClient(input.projectCreatedById, input.userId)) {
    return { canViewAll: true, participantId: null };
  }

  if (canUseWorkspaceExecutionAccess(input.workspaceRole)) {
    return { canViewAll: true, participantId: null };
  }

  return {
    canViewAll: false,
    participantId: input.participantId,
  };
}

export function canReadMilestone(
  scope: ExecutionViewerScope,
  agreementParticipantId: string
): boolean {
  return (
    scope.canViewAll ||
    (scope.participantId !== null &&
      scope.participantId === agreementParticipantId)
  );
}

export function buildVisibleMilestonesWhere(
  projectId: string,
  scope: ExecutionViewerScope
): Prisma.MilestoneWhereInput {
  if (scope.canViewAll) {
    return { projectId, deletedAt: null };
  }

  return {
    projectId,
    deletedAt: null,
    // An empty id cannot match a persisted participant, so denied viewers
    // never receive another professional's rows.
    agreementParticipantId: scope.participantId ?? "",
  };
}

export function buildFirstMilestonesWhere(
  projectId: string
): Prisma.MilestoneWhereInput {
  return {
    projectId,
    order: 1,
    status: MilestoneStatus.NOT_STARTED,
    deletedAt: null,
  };
}

export function buildNextMilestoneWhere(
  projectId: string,
  agreementParticipantId: string,
  currentOrder: number
): Prisma.MilestoneWhereInput {
  return {
    projectId,
    agreementParticipantId,
    order: currentOrder + 1,
    status: MilestoneStatus.NOT_STARTED,
    deletedAt: null,
  };
}

export function buildIncompleteMilestonesWhere(
  projectId: string
): Prisma.MilestoneWhereInput {
  return {
    projectId,
    deletedAt: null,
    status: {
      not: MilestoneStatus.COMPLETED,
    },
  };
}

export function buildStartedMilestoneUpdate(
  actorId: string,
  startedAt: Date
): Prisma.MilestoneUncheckedUpdateInput {
  return {
    status: MilestoneStatus.IN_PROGRESS,
    startedAt,
    updatedById: actorId,
  };
}

export function buildStartedFirstMilestonesWhere(
  projectId: string,
  actorId: string,
  startedAt: Date
): Prisma.MilestoneWhereInput {
  return {
    ...buildFirstMilestonesWhere(projectId),
    status: MilestoneStatus.IN_PROGRESS,
    startedAt,
    updatedById: actorId,
  };
}

export function buildCompletedMilestoneUpdate(
  actorId: string,
  completedAt: Date
): Prisma.MilestoneUncheckedUpdateInput {
  return {
    status: MilestoneStatus.COMPLETED,
    completedAt,
    updatedById: actorId,
  };
}

export interface PersistedMilestoneState {
  status: MilestoneStatus;
}

export function summarizeMilestoneProgress(
  milestones: PersistedMilestoneState[]
) {
  const total = milestones.length;
  const completed = milestones.filter(
    (milestone) => milestone.status === MilestoneStatus.COMPLETED
  ).length;

  return {
    total,
    completed,
    active: milestones.filter(
      (milestone) => milestone.status === MilestoneStatus.IN_PROGRESS
    ).length,
    notStarted: milestones.filter(
      (milestone) => milestone.status === MilestoneStatus.NOT_STARTED
    ).length,
    percentage: total === 0 ? 0 : Math.round((completed / total) * 100),
    isComplete: total > 0 && completed === total,
  };
}
