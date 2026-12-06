import { ProjectStatus } from "../../../generated/prisma/client.js";

import { ClientDashboardOverviewCache } from "../client-dashboard-cache/overview.cache.js";
import { ClientDashboardWorkspacesCache } from "../client-dashboard-cache/workspaces.cache.js";
import { ClientDashboardRequiresAttentionCache } from "../client-dashboard-cache/requires-attention.cache.js";

import { ClientDashboardRepository } from "../repositories/client-dashboard.repository.js";

export class ClientDashboardService {
  // ==================================================
  // Dashboard Overview
  // ==================================================

  static async getOverview(
    userId: string
  ) {
    const cachedOverview =
    await ClientDashboardOverviewCache.get(
      userId
    );

    if (cachedOverview) {
      return cachedOverview;
    }

    const workspaces =
      await ClientDashboardRepository.getWorkspaceSummary(
        userId
      );

    const totalWorkspaces =
      workspaces.length;

    const workspaceIdSet =
      new Set(workspaces.map((w) => w.id));

    const statusCounts =
      await ClientDashboardRepository.getProjectStatusCountsByWorkspace(
        userId
      );

    // Aggregate counts across all workspaces the user is a member of.
    // Workspaces with no projects contribute zero to every status.
    let totalProjects = 0;

    let activeProjects = 0;

    let draftProjects = 0;

    let completedProjects = 0;

    for (const row of statusCounts) {
      if (!workspaceIdSet.has(row.workspaceId)) {
        continue;
      }

      const count = Number(row.count);

      totalProjects += count;

      switch (row.status) {
        case ProjectStatus.ACTIVE:
          activeProjects += count;
          break;

        case ProjectStatus.DRAFT:
          draftProjects += count;
          break;

        case ProjectStatus.COMPLETED:
          completedProjects += count;
          break;

        // Other statuses (CANCELLED, MUTUALLY_TERMINATED, DISPUTE_TERMINATED)
        // are not surfaced in the dashboard overview but still count toward
        // totalProjects.
        default:
          break;
      }
    }

    const requiresAttention =
      await ClientDashboardRepository.getRequiresAttention(
        userId
      );

    const overview = {
      totalWorkspaces,

      totalProjects,

      activeProjects,

      draftProjects,

      completedProjects,

      requiresAttentionCount:
        requiresAttention.length,
    };

    await ClientDashboardOverviewCache.set(
    userId,
    overview
  );

    return overview;
  }

  // ==================================================
  // Workspace Summary
  // ==================================================

  static async getWorkspaces(
    userId: string
  ) {
    const cachedWorkspaces =
    await ClientDashboardWorkspacesCache.get(
      userId
    );

    if (cachedWorkspaces) {
      return cachedWorkspaces;
    }

    const workspaces =
      await ClientDashboardRepository.getWorkspaceSummary(
        userId
      );

    const workspaceIdSet =
      new Set(workspaces.map((w) => w.id));

    const statusCounts =
      await ClientDashboardRepository.getProjectStatusCountsByWorkspace(
        userId
      );

    // Build per-workspace status count maps, defaulting to zero.
    const workspaceStatusCounts = new Map<
      string,
      { active: number; draft: number; completed: number }
    >();

    for (const ws of workspaces) {
      workspaceStatusCounts.set(ws.id, {
        active: 0,
        draft: 0,
        completed: 0,
      });
    }

    for (const row of statusCounts) {
      if (!workspaceIdSet.has(row.workspaceId)) {
        continue;
      }

      const current =
        workspaceStatusCounts.get(row.workspaceId);

      if (!current) {
        continue;
      }

      const count = Number(row.count);

      switch (row.status) {
        case ProjectStatus.ACTIVE:
          current.active += count;
          break;

        case ProjectStatus.DRAFT:
          current.draft += count;
          break;

        case ProjectStatus.COMPLETED:
          current.completed += count;
          break;

        default:
          break;
      }
    }

    const workspaceSummaries =
      workspaces.map(
        (workspace) => {
          const counts =
            workspaceStatusCounts.get(workspace.id) ??
            { active: 0, draft: 0, completed: 0 };

          return {
            id: workspace.id,

            name: workspace.name,

            slug: workspace.slug,

            workspaceType:
              workspace.workspaceType,

            updatedAt:
              workspace.updatedAt,

            memberCount:
              workspace._count.members,

            totalProjects:
              workspace._count.projects,

            activeProjects:
              counts.active,

            draftProjects:
              counts.draft,

            completedProjects:
              counts.completed,

            executionProgress:
              null,
          };
        }
      );

    workspaceSummaries.sort(
      (a, b) => {
        if (
          b.activeProjects !==
          a.activeProjects
        ) {
          return (
            b.activeProjects -
            a.activeProjects
          );
        }

        if (
          b.draftProjects !==
          a.draftProjects
        ) {
          return (
            b.draftProjects -
            a.draftProjects
          );
        }

        return (
          new Date(
            b.updatedAt
          ).getTime() -
          new Date(
            a.updatedAt
          ).getTime()
        );
      }
    );

    await ClientDashboardWorkspacesCache.set(
    userId,
    workspaceSummaries
  );

    return workspaceSummaries;
  }

  // ==================================================
  // Requires Attention
  // ==================================================

  static async getRequiresAttention(
    userId: string
  ) {
    const cachedAttention =
    await ClientDashboardRequiresAttentionCache.get(
      userId
    );

    if (cachedAttention) {
      return cachedAttention;
    }

    const attention =
      await ClientDashboardRepository.getRequiresAttention(
        userId
      );

    await ClientDashboardRequiresAttentionCache.set(
    userId,
    attention
  );

    return attention;
  }

}
