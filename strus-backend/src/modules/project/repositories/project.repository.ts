import type {
  Prisma,
  Project,
} from "../../../generated/prisma/client.js";

import { prisma } from "../../../core/database/prisma.js";
import { AppError } from "../../../core/errors/AppError.js";
import { ErrorCode } from "../../../core/errors/ErrorCodes.js";

import { WorkspaceRole } from "../../../generated/prisma/enums.js";
import { ProjectSetupStage } from "../../../generated/prisma/enums.js";
import type { ListProjectsDto } from "../dtos/list-projects.dto.js";
import type { ProjectStatus } from "../../../generated/prisma/enums.js";
import { buildProjectStatusTransitionWhere } from "../utils/project-status.js";


export class ProjectRepository {
  static async create(
    tx: Prisma.TransactionClient,
    data: Prisma.ProjectCreateInput
  ): Promise<Project> {
    return tx.project.create({
      data,
    });
  }

  static async findWorkspaceMembership(
    workspaceId: string,
    userId: string
  ) {
    return prisma.workspaceMember.findUnique({
      where: {
        workspaceId_userId: {
          workspaceId,
          userId,
        },
      },

      include: {
        workspace: {
          select: {
            id: true,
            workspaceType: true,
          },
        },
      },
    });
  }

  static async findById(
    projectId: string
  ) {
    return prisma.project.findFirst({
      where: {
        id: projectId,
        deletedAt: null,
      },

      include: {
        workspace: true,
        createdBy: {
          include: {
            profile: true,
          },
        },
      },
    });
  }

  static async exists(
    projectId: string
  ): Promise<boolean> {
    const project =
      await prisma.project.findFirst({
        where: {
          id: projectId,
          deletedAt: null,
        },

        select: {
          id: true,
        },
      });

    return !!project;
  }

  static async findWorkspaceProjects(
    workspaceId: string,
    userId: string,
    role: WorkspaceRole,
    query: ListProjectsDto
  ) {
    const filters: Prisma.ProjectWhereInput[] = [];

    if (role === WorkspaceRole.MEMBER) {
      filters.push({
        OR: [
          { createdById: userId },
          {
            agreement: {
              participants: {
                some: {
                  userId,
                },
              },
            },
          },
        ],
      });
    }

    if (query.status) {
      filters.push({ status: query.status });
    }

    if (query.search) {
      filters.push({
        OR: [
          {
            title: {
              contains: query.search,
              mode: "insensitive",
            },
          },
          {
            description: {
              contains: query.search,
              mode: "insensitive",
            },
          },
        ],
      });
    }

    const where: Prisma.ProjectWhereInput = {
      workspaceId,

      deletedAt: null,

      ...(filters.length > 0 && { AND: filters }),
    };

    const [projects, total] =
      await prisma.$transaction([
        prisma.project.findMany({
          where,

          skip:
            (query.page - 1) *
            query.limit,

          take: query.limit,

          orderBy: {
            [query.sort]:
              query.order,
          },
        }),

        prisma.project.count({
          where,
        }),
      ]);

    return {
      projects,
      total,
    };
  }

  static async findProjectById(
    projectId: string
  ) {
    return prisma.project.findFirst({
      where: {
        id: projectId,
        deletedAt: null,
      },

      include: {
        workspace: {
          select: {
            id: true,
          },
        },

        agreement: {
          include: {
            participants: {
              select: {
                userId: true,
                invitationStatus: true,
              },
            },
          },
        },

        createdBy: {
          include: {
            profile: {
              select: {
                username: true,
                firstName: true,
                lastName: true,
                avatarUrl: true,
              },
            },
          },
        },
      },
    });
  }

  static async update(
    tx: Prisma.TransactionClient,
    projectId: string,
    data: Prisma.ProjectUpdateInput
  ) {
    return tx.project.update({
      where: {
        id: projectId,
      },

      data,
    });
  }

  static async softDelete(
    tx: Prisma.TransactionClient,
    projectId: string
  ): Promise<void> {
    await tx.project.update({
      where: {
        id: projectId,
      },

      data: {
        deletedAt: new Date(),
      },
    });
  }

  static async updateStatus(
  tx: Prisma.TransactionClient,
  projectId: string,
  status: ProjectStatus,
  expectedStatuses?: readonly ProjectStatus[]
): Promise<Project> {
  if (!expectedStatuses) {
    return tx.project.update({
      where: {
        id: projectId,
      },

      data: {
        status,
      },
    });
  }

  const result = await tx.project.updateMany({
    where: buildProjectStatusTransitionWhere(
      projectId,
      expectedStatuses
    ),
    data: {
      status,
    },
  });

  if (result.count !== 1) {
    throw new AppError(
      "Project status changed before the transition could be applied.",
      409,
      ErrorCode.CONFLICT
    );
  }

  return tx.project.findUniqueOrThrow({
    where: {
      id: projectId,
    },
  });
}

static async transferWorkspace(
  tx: Prisma.TransactionClient,
  projectId: string,
  destinationWorkspaceId: string
): Promise<Project> {
  return tx.project.update({
    where: {
      id: projectId,
    },

    data: {
      workspaceId:
        destinationWorkspaceId,
    },
  });
}

static async updateSetupStage(
  tx: Prisma.TransactionClient,
  projectId: string,
  setupStage: ProjectSetupStage
): Promise<Project> {
  return tx.project.update({
    where: {
      id: projectId,
    },

    data: {
      setupStage,
    },
  });
}

static async findProjectForAgreement(
  tx: Prisma.TransactionClient,
  projectId: string
) {
  return tx.project.findFirst({
    where: {
      id: projectId,
      deletedAt: null,
    },

    include: {
      workspace: true,
    },
  });
}

static async findProjectByIdTx(
  tx: Prisma.TransactionClient,
  projectId: string
) {
  return tx.project.findFirst({
    where: {
      id: projectId,
      deletedAt: null,
    },

    include: {
      workspace: {
        select: {
          id: true,
        },
      },

      createdBy: {
        include: {
          profile: {
            select: {
              username: true,
              firstName: true,
              lastName: true,
              avatarUrl: true,
            },
          },
        },
      },
    },
  });
}

static async findProjectForDeletion(
  projectId: string
) {
  return prisma.project.findFirst({
    where: {
      id: projectId,
      deletedAt: null,
    },

    include: {
      workspace: {
        include: {
          members: {
            select: {
              userId: true,
              role: true,
            },
          },
        },
      },

      agreement: {
        include: {
          participants: {
            select: {
              userId: true,
              invitationStatus: true,
            },
          },
        },
      },
    },
  });
}

  static async findProfessionalProjects(
    userId: string,
    query: ListProjectsDto
  ) {
    const where: Prisma.ProjectWhereInput = {
      deletedAt: null,

      agreement: {
        participants: {
          some: {
            userId,
            role: "PROFESSIONAL",
            invitationStatus: "ACCEPTED",
          },
        },
      },

      ...(query.status && {
        status: query.status,
      }),

      ...(query.search
        ? {
            OR: [
              {
                title: {
                  contains: query.search,
                  mode: "insensitive",
                },
              },
              {
                description: {
                  contains: query.search,
                  mode: "insensitive",
                },
              },
            ],
          }
        : {}),
    };

    const [projects, total] =
      await prisma.$transaction([
        prisma.project.findMany({
          where,

          include: {
            workspace: {
              select: {
                id: true,
                name: true,
                slug: true,
              },
            },
          },

          skip:
            (query.page - 1) *
            query.limit,

          take: query.limit,

          orderBy: {
            [query.sort]:
              query.order,
          },
        }),

        prisma.project.count({
          where,
        }),
      ]);

    return {
      projects,
      total,
    };
  }
}