import {
  ProjectSetupStage,
  ProjectStatus,
} from "../../../generated/prisma/enums.js";

import { AppError } from "../../../core/errors/AppError.js";
import { ErrorCode } from "../../../core/errors/ErrorCodes.js";
import { prisma } from "../../../core/database/prisma.js";
import { ProjectRepository } from "../../project/repositories/project.repository.js";
import { ExecutionRepository } from "../repositories/execution.repository.js";
import { ProjectPermissionService } from "../../project/services/project-permission.service.js";
import {
  canUseWorkspaceExecutionAccess,
  isProjectClient,
} from "../utils/execution-access.js";
import {
  buildExecutionViewerScope,
  type ExecutionViewerScope,
} from "../utils/milestone-progression.js";

export class ExecutionPermissionService {

  private static async ensureExecutionStage(
  projectId: string,
  userId: string,
  options: {
    allowedStatuses: ProjectStatus[];
    allowedStages: ProjectSetupStage[];
    errorMessage?: string;
  }
) {
  const project =
    await ProjectPermissionService.ensureProjectAccess(
      projectId,
      userId
    );

  if (
    !options.allowedStatuses.includes(
      project.status
    )
  ) {
    throw new AppError(
      "Execution operation is not allowed in the current project status.",
      400,
      ErrorCode.PROJECT_NOT_EDITABLE
    );
  }

  if (
    !options.allowedStages.includes(
      project.setupStage
    )
  ) {
    throw new AppError(
      options.errorMessage ??
        "Execution planning is not available at the current project stage.",
      400,
      ErrorCode.INVALID_PROJECT_SETUP_STAGE
    );
  }

  return project;
}
  static async ensureExecutionPlanCreatable(
  projectId: string,
  userId: string
) {
  return this.ensureExecutionStage(
    projectId,
    userId,
    {
      allowedStatuses: [
        ProjectStatus.DRAFT,
      ],

      allowedStages: [
        ProjectSetupStage.PROFESSIONALS_ASSIGNED,
      ],
    }
  );
}
  
  // ==================================================
  // Execution Plan Edit
  // ==================================================

  static async ensureExecutionPlanEditable(
  projectId: string,
  userId: string
) {
  return this.ensureExecutionStage(
    projectId,
    userId,
    {
      allowedStatuses: [
        ProjectStatus.DRAFT,
      ],

      allowedStages: [
        ProjectSetupStage.MILESTONES_CREATED,
      ],
    }
  );
}

  // ==================================================
  // Execution View
  // ==================================================

  static async getExecutionViewerScope(
  projectId: string,
  userId: string
  ): Promise<{
    project: Awaited<
      ReturnType<typeof ProjectPermissionService.ensureProjectExists>
    >;
    scope: ExecutionViewerScope;
  }> {
  const project =
    await ProjectPermissionService.ensureProjectExists(
      projectId
    );

  if (isProjectClient(project.createdById, userId)) {
    return {
      project,
      scope: {
        canViewAll: true,
        participantId: null,
      },
    };
  }

  const workspaceMember =
    await ProjectRepository.findWorkspaceMembership(
      project.workspaceId,
      userId
    );

  if (
    workspaceMember &&
    canUseWorkspaceExecutionAccess(
      workspaceMember.role
    )
  ) {
    return {
      project,
      scope: {
        canViewAll: true,
        participantId: null,
      },
    };
  }

  const participant =
    await prisma.$transaction((tx) =>
      ExecutionRepository.findAgreementParticipantByUser(
        tx,
        projectId,
        userId
      )
    );

  if (!participant) {
    throw new AppError(
      "Access denied.",
      403,
      ErrorCode.INSUFFICIENT_PERMISSIONS
    );
  }

  return {
    project,
    scope: buildExecutionViewerScope({
      projectCreatedById: project.createdById,
      userId,
      workspaceRole: workspaceMember?.role,
      participantId: participant.id,
    }),
  };
}

  static async ensureExecutionAccess(
  projectId: string,
  userId: string
  ) {
  const { project } =
    await this.getExecutionViewerScope(
      projectId,
      userId
    );

  return project;
}

// ==================================================
// Project Asset Management
// ==================================================

static async ensureProjectAssetManagement(
  projectId: string,
  userId: string
) {
  const project =
    await ProjectPermissionService.ensureProjectAccess(
      projectId,
      userId
    );

  if (project.createdById !== userId) {
    throw new AppError(
      "Only the project creator can manage project assets.",
      403,
      ErrorCode.INSUFFICIENT_PERMISSIONS
    );
  }

  const terminalStatuses: ProjectStatus[] = [
  ProjectStatus.COMPLETED,
  ProjectStatus.CANCELLED,
  ProjectStatus.MUTUALLY_TERMINATED,
];

  if (terminalStatuses.includes(project.status)) {
    throw new AppError(
      "Project assets cannot be modified.",
      400,
      ErrorCode.PROJECT_NOT_EDITABLE
    );
  }

  return project;
}
}