import { prisma } from "../../../core/database/prisma.js";

const DASHBOARD_SCAN_LIMIT = 100;

export class ClientDashboardRepository {
  // ==================================================
  // Workspace Summary
  // ==================================================

  static getWorkspaceSummary(
    userId: string
  ) {
    return prisma.workspace.findMany({
      where: {
        members: {
          some: {
            userId,
          },
        },
      },

      select: {
        id: true,

        name: true,

        slug: true,

        workspaceType: true,

        updatedAt: true,

        _count: {
          select: {
            members: true,
            projects: true,
          },
        },
      },

      orderBy: {
        updatedAt: "desc",
      },

      take: DASHBOARD_SCAN_LIMIT,
    });
  }

  /**
   * Aggregates project status counts per workspace in SQL.
   * Returns an array of { workspaceId, status, count } tuples.
   * Only includes workspaces where the user is a member.
   * Workspaces with no projects in a given status will not appear
   * for that status; callers should treat missing statuses as zero.
   */
  static getProjectStatusCountsByWorkspace(
    userId: string
  ) {
    return prisma.$queryRawUnsafe<Array<{
      workspaceId: string;
      status: string;
      count: string;
    }>>(
      `
      SELECT
        p."workspaceId" AS "workspaceId",
        p."status" AS "status",
        COUNT(*)::text AS "count"
      FROM "projects" p
      INNER JOIN "workspace_members" wm
        ON wm."workspace_id" = p."workspaceId"
      WHERE wm."user_id" = $1
      GROUP BY p."workspaceId", p."status"
    `,
      userId
    );
  }

  /**
   * Returns total project count per workspace for the given user.
   * Workspaces with zero projects are not included.
   */
  static getProjectTotalCountsByWorkspace(
    userId: string
  ) {
    return prisma.$queryRawUnsafe<Array<{
      workspaceId: string;
      count: string;
    }>>(
      `
      SELECT
        p."workspaceId" AS "workspaceId",
        COUNT(*)::text AS "count"
      FROM "projects" p
      INNER JOIN "workspace_members" wm
        ON wm."workspace_id" = p."workspaceId"
      WHERE wm."user_id" = $1
      GROUP BY p."workspaceId"
    `,
      userId
    );
  }

  // ==================================================
  // Dashboard Overview
  // ==================================================

  static getOverview(
    userId: string
  ) {
    return prisma.workspace.findMany({
      where: {
        members: {
          some: {
            userId,
          },
        },
      },

      select: {
        id: true,

        _count: {
          select: {
            projects: true,
          },
        },
      },

      take: DASHBOARD_SCAN_LIMIT,
    });
  }

  // ==================================================
  // Requires Attention
  // ==================================================

  static async getRequiresAttention(
    userId: string
  ) {
    const invitations =
      await prisma.agreementParticipant.findMany({
        where: {
          userId,

          role: "CLIENT",

          invitationStatus: "PENDING",
        },

        select: {
          id: true,

          invitedAt: true,

          agreement: {
            select: {
              id: true,

              title: true,

              project: {
                select: {
                  id: true,

                  title: true,
                },
              },
            },
          },
        },

        orderBy: {
          invitedAt: "desc",
        },

        take: DASHBOARD_SCAN_LIMIT,
      });

    return invitations.map(
      (invitation) => ({
        id: invitation.id,

        type: "AGREEMENT_SIGNATURE" as const,

        title:
          "Agreement Signature Required",

        description: `Please review and sign the agreement for "${invitation.agreement.project.title}".`,

        agreementId:
          invitation.agreement.id,

        projectId:
          invitation.agreement.project.id,

        projectTitle:
          invitation.agreement.project.title,

        createdAt:
          invitation.invitedAt,
      })
    );
  }

}
