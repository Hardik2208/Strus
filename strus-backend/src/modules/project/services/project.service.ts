import type { Prisma,Project } from "../../../generated/prisma/client.js";
import { ProjectAuditAction,ProjectStatus } from "../../../generated/prisma/enums.js";
import { AppError } from "../../../core/errors/AppError.js";
import { ErrorCode } from "../../../core/errors/ErrorCodes.js";
import { ProjectSetupStage, WorkspaceRole, AgreementInvitationStatus } from "../../../generated/prisma/enums.js";
import { ProjectRepository } from "../repositories/project.repository.js";
import { ProjectAuditRepository } from "../repositories/project-audit.repository.js";
import type { ListProjectsDto } from "../dtos/list-projects.dto.js";
import type { CreateProjectDto } from "../dtos/create-project.dto.js";
import type { UpdateProjectDto } from "../dtos/update-project.dto.js";
import { ProjectValidator } from "../validators/project.validator.js";
import { ProjectPermissionService } from "./project-permission.service.js";
import { AgreementService } from "../../agreement/services/agreement.service.js";
import { ExecutionService } from "../../execution/services/execution.service.js";
import { ExecutionRepository } from "../../execution/repositories/execution.repository.js";
import { ProjectConversationService } from "../../communication/services/project-conversation.service.js"
import { AgreementRepository } from "../../agreement/repositories/agreement.repository.js";

export class ProjectService {
  // ==================================================
  // Create Project
  // ==================================================

  static async create(
    tx: Prisma.TransactionClient,
    workspaceId: string,
    userId: string,
    dto: CreateProjectDto
  ): Promise<Project> {
    await ProjectPermissionService.ensureWorkspaceMember(
      workspaceId,
      userId
    );

    ProjectValidator.validateTitle(dto.title);

    ProjectValidator.validateDescription(
      dto.description
    );

    const project =
      await ProjectRepository.create(tx, {
        workspace: {
          connect: {
            id: workspaceId,
          },
        },

        createdBy: {
          connect: {
            id: userId,
          },
        },

        title: dto.title.trim(),

        description:
          dto.description?.trim() ?? null,

        status: ProjectStatus.DRAFT,

      });

      await ProjectConversationService.ensureInitialized(
  tx,
  project.id
);

    await ProjectAuditRepository.create(tx, {
      projectId: project.id,

      actorId: userId,

      action: ProjectAuditAction.CREATED,

      metadata: {
        title: project.title,
        status: project.status,
      },
    });

    return project;
  }

  // ==================================================
  // Workspace Projects
  // ==================================================

  static async getWorkspaceProjects(
    workspaceId: string,
    userId: string,
    query: ListProjectsDto
  ) {
    const membership =
      await ProjectPermissionService.ensureWorkspaceMember(
        workspaceId,
        userId
      );

    return ProjectRepository.findWorkspaceProjects(
      workspaceId,
      userId,
      membership.role,
      query
    );
  }

  // ==================================================
  // Get Project
  // ==================================================

  static async getProject(
    projectId: string,
    userId: string
  ): Promise<Project> {
    return ProjectPermissionService.ensureProjectAccess(
      projectId,
      userId
    );
  }

  // ==================================================
  // Update Project
  // ==================================================

  static async update(
    tx: Prisma.TransactionClient,
    projectId: string,
    userId: string,
    dto: UpdateProjectDto
  ): Promise<Project> {
    await ProjectPermissionService.ensureProjectEditable(
      projectId,
      userId
    );

    if (dto.title !== undefined) {
      ProjectValidator.validateTitle(
        dto.title
      );
    }

    ProjectValidator.validateDescription(
      dto.description
    );

    const project =
      await ProjectRepository.update(
        tx,
        projectId,
        {
          ...(dto.title !==
            undefined && {
            title: dto.title.trim(),
          }),

          ...(dto.description !==
            undefined && {
            description:
              dto.description?.trim() ??
              null,
          }),
        }
      );

    await ProjectAuditRepository.create(tx, {
      projectId,

      actorId: userId,

      action: ProjectAuditAction.UPDATED,
    });

    return project;
  }

  // ==================================================
// Update Setup Stage (Internal)
// ==================================================

static async updateSetupStage(
  tx: Prisma.TransactionClient,
  projectId: string,
  userId: string,
  setupStage: ProjectSetupStage
): Promise<Project> {
  const project =
    await ProjectPermissionService.ensureProjectAccess(
      projectId,
      userId
    );

  const stages: ProjectSetupStage[] = [
  ProjectSetupStage.PROJECT_CREATED,
  ProjectSetupStage.MILESTONES_CREATED,
  ProjectSetupStage.READY_TO_START,
];

  const currentIndex =
    stages.indexOf(
      project.setupStage
    );

  const nextIndex =
    stages.indexOf(setupStage);

  if (nextIndex <= currentIndex) {
    throw new Error(
      "Project setup stage cannot move backwards."
    );
  }

  const updatedProject =
    await ProjectRepository.updateSetupStage(
      tx,
      projectId,
      setupStage
    );

  await ProjectAuditRepository.create(tx, {
    projectId,

    actorId: userId,

    action:
      ProjectAuditAction.UPDATED,

    metadata: {
      type:
        "PROJECT_SETUP_STAGE_CHANGED",

      from:
        project.setupStage,

      to:
        setupStage,
    },
  });

  return updatedProject;
}

  // ==================================================
  // Delete Project
  // ==================================================

  static async delete(
  tx: Prisma.TransactionClient,
  projectId: string,
  userId: string
): Promise<{
  projectId: string;
  projectTitle: string;
  workspaceId: string;
  clientRecipientIds: string[];
  professionalRecipientIds: string[];
}> {

  // Permission validation
  await ProjectPermissionService.ensureProjectDeletable(
    projectId,
    userId
  );

  // Load deletion snapshot
  const project =
    await ProjectRepository.findProjectForDeletion(
      projectId
    );

  if (!project) {
    throw new AppError(
      "Project not found.",
      404,
      ErrorCode.PROJECT_NOT_FOUND
    );
  }

  const clientRecipientIds = [
    ...new Set(
      project.workspace.members
        .filter(
          (member) =>
            member.role === WorkspaceRole.OWNER ||
            member.role === WorkspaceRole.ADMIN
        )
        .map((member) => member.userId)
    ),
  ];

  const professionalRecipientIds = [
    ...new Set(
      (project.agreement?.participants ?? [])
        .filter(
          (participant) =>
            participant.invitationStatus ===
            AgreementInvitationStatus.ACCEPTED
        )
        .map((participant) => participant.userId)
    ),
  ];

  await ProjectAuditRepository.create(tx, {
    projectId,
    actorId: userId,
    action: ProjectAuditAction.DELETED,
  });

  await ProjectRepository.softDelete(
    tx,
    projectId
  );

  return {
    projectId: project.id,
    projectTitle: project.title,
    workspaceId: project.workspaceId,
    clientRecipientIds,
    professionalRecipientIds,
  };

}

  // ==================================================
  // Update Project Status
  // ==================================================

  static async updateStatus(
  tx: Prisma.TransactionClient,
  projectId: string,
  userId: string,
  status: ProjectStatus
): Promise<Project> {
  const project =
    await ProjectPermissionService.ensureProjectStatusChange(
      projectId,
      userId
    );

  switch (project.status) {
    case ProjectStatus.DRAFT:
      if (status === ProjectStatus.ACTIVE) {
        await AgreementService.ensureProjectCanBeActivated(
  projectId
);

await ExecutionService.ensureProjectReady(
  tx,
  projectId
);

const latestProject =
  await ProjectRepository.findProjectByIdTx(
    tx,
    projectId
  );

if (
  !latestProject ||
  latestProject.setupStage !==
    ProjectSetupStage.READY_TO_START
) {
  throw new AppError(
    "Project setup is not complete.",
    400,
    ErrorCode.INVALID_PROJECT_STATUS_TRANSITION
  );
}

break;
      }

      if (
        status === ProjectStatus.CANCELLED
      ) {
        break;
      }

      throw new AppError(
        "Project status cannot be changed.",
        400,
        ErrorCode.INVALID_PROJECT_STATUS_TRANSITION
      );

    case ProjectStatus.ACTIVE:
      if (
        status !==
          ProjectStatus.COMPLETED &&
        status !==
          ProjectStatus.MUTUALLY_TERMINATED
      ) {
        throw new AppError(
          "Project status cannot be changed.",
          400,
          ErrorCode.INVALID_PROJECT_STATUS_TRANSITION
        );
      }

      if (
        status ===
          ProjectStatus.COMPLETED &&
        (await ExecutionRepository.hasIncompleteMilestones(
          tx,
          projectId
        ))
      ) {
        throw new AppError(
          "All milestones must be completed before completing the project.",
          400,
          ErrorCode.INVALID_PROJECT_STATUS_TRANSITION
        );
      }

      break;

    case ProjectStatus.COMPLETED:
    case ProjectStatus.MUTUALLY_TERMINATED:
    case ProjectStatus.CANCELLED:
      throw new AppError(
        "Project status cannot be changed.",
        400,
        ErrorCode.INVALID_PROJECT_STATUS_TRANSITION
      );

    default:
      throw new AppError(
        "Project status cannot be changed.",
        400,
        ErrorCode.INVALID_PROJECT_STATUS_TRANSITION
      );
  }

  const updatedProject =
    await ProjectRepository.updateStatus(
      tx,
      projectId,
      status,
      [project.status]
    );
  
  switch (status) {
  case ProjectStatus.ACTIVE: {
  await ExecutionService.startExecution(
    tx,
    projectId,
    userId
  );

  const agreement =
    await AgreementRepository.findByProjectId(
      projectId
    );

  if (!agreement) {
    throw new AppError(
      "Agreement not found.",
      404,
      ErrorCode.AGREEMENT_NOT_FOUND
    );
  }

  await ProjectConversationService.activate(
  tx,
  projectId
);

  break;
  }
  case ProjectStatus.COMPLETED:
    await ProjectConversationService.complete(
      tx,
      projectId
    );

    break;

  case ProjectStatus.MUTUALLY_TERMINATED:
    await ProjectConversationService.complete(
      tx,
      projectId
    );

    break;
}

  await ProjectAuditRepository.create(tx, {
    projectId,

    actorId: userId,

    action:
      ProjectAuditAction.STATUS_CHANGED,

    metadata: {
      from: project.status,
      to: status,
    },
  });

  return updatedProject;
}

// ==================================================
// Transfer Project
// ==================================================

static async transfer(
  tx: Prisma.TransactionClient,
  projectId: string,
  destinationWorkspaceId: string,
  userId: string
): Promise<{
  project: Project;
  previousWorkspaceId: string;
}> {
  const { project } =
    await ProjectPermissionService.ensureProjectTransferable(
      projectId,
      destinationWorkspaceId,
      userId
    );

  const previousWorkspaceId =
    project.workspaceId;

  const updatedProject =
    await ProjectRepository.transferWorkspace(
      tx,
      projectId,
      destinationWorkspaceId
    );

  await ProjectAuditRepository.create(tx, {
    projectId,

    actorId: userId,

    action:
      ProjectAuditAction.UPDATED,

    metadata: {
      type: "PROJECT_TRANSFER",

      fromWorkspaceId:
        previousWorkspaceId,

      toWorkspaceId:
        destinationWorkspaceId,
    },
  });

  return {
    project: updatedProject,
    previousWorkspaceId,
  };
}

static async getProfessionalProjects(
  userId: string,
  query: ListProjectsDto
) {
  return ProjectRepository.findProfessionalProjects(
    userId,
    query
  );
}
}