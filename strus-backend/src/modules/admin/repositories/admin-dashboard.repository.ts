import { prisma } from "../../../core/database/prisma.js";

import type { Prisma } from "../../../generated/prisma/client.js";

import {
  PlatformAdminStatus,
  ProjectStatus,
} from "../../../generated/prisma/enums.js";

function toAmount(
  value: Prisma.Decimal | null
): string {
  return value ? value.toFixed(2) : "0.00";
}

export class AdminDashboardRepository {
  static async snapshot() {
    const [
      userGroups,
      adminGroups,
      disputeGroups,
      actionRequestGroups,
      primaryOwners,
      projectGroups,
      activeProjectValue,
      completedProjectValue,
      totalProjectValue,
    ] = await Promise.all([
      prisma.user.groupBy({
        by: ["status"],
        _count: {
          _all: true,
        },
      }),
      prisma.platformAdmin.groupBy({
        by: ["status"],
        _count: {
          _all: true,
        },
      }),
      prisma.dispute.groupBy({
        by: ["status"],
        _count: {
          _all: true,
        },
      }),
      prisma.actionRequest.groupBy({
        by: ["status"],
        _count: {
          _all: true,
        },
      }),
      prisma.platformAdmin.count({
        where: {
          isPrimaryOwner: true,
          status: PlatformAdminStatus.ACTIVE,
        },
      }),
      prisma.project.groupBy({
        by: ["status"],
        where: {
          deletedAt: null,
        },
        _count: {
          _all: true,
        },
      }),
      prisma.agreement.aggregate({
        _sum: {
          budget: true,
        },
        where: {
          project: {
            is: {
              status: ProjectStatus.ACTIVE,
              deletedAt: null,
            },
          },
        },
      }),
      prisma.agreement.aggregate({
        _sum: {
          budget: true,
        },
        where: {
          project: {
            is: {
              status: ProjectStatus.COMPLETED,
              deletedAt: null,
            },
          },
        },
      }),
      prisma.agreement.aggregate({
        _sum: {
          budget: true,
        },
        where: {
          project: {
            is: {
              status: {
                in: [
                  ProjectStatus.ACTIVE,
                  ProjectStatus.COMPLETED,
                ],
              },
              deletedAt: null,
            },
          },
        },
      }),
    ]);

    const users = {
      total: 0,
      active: 0,
      suspended: 0,
      deleted: 0,
    };

    for (const row of userGroups) {
      users.total += row._count._all;

      if (row.status === "ACTIVE") {
        users.active = row._count._all;
      } else if (row.status === "SUSPENDED") {
        users.suspended = row._count._all;
      } else if (row.status === "DELETED") {
        users.deleted = row._count._all;
      }
    }

    const administrators = {
      total: 0,
      active: 0,
      suspended: 0,
      revoked: 0,
      primaryOwners,
    };

    for (const row of adminGroups) {
      administrators.total += row._count._all;

      if (row.status === "ACTIVE") {
        administrators.active = row._count._all;
      } else if (row.status === "SUSPENDED") {
        administrators.suspended = row._count._all;
      } else if (row.status === "REVOKED") {
        administrators.revoked = row._count._all;
      }
    }

    const disputes = {
      total: 0,
      open: 0,
      underReview: 0,
      resolutionProposed: 0,
      closed: 0,
    };

    for (const row of disputeGroups) {
      disputes.total += row._count._all;

      if (row.status === "OPEN") {
        disputes.open = row._count._all;
      } else if (row.status === "UNDER_REVIEW") {
        disputes.underReview = row._count._all;
      } else if (row.status === "RESOLUTION_PROPOSED") {
        disputes.resolutionProposed = row._count._all;
      } else if (row.status === "CLOSED") {
        disputes.closed = row._count._all;
      }
    }

    const actionRequests = {
      total: 0,
      pending: 0,
      completed: 0,
      expired: 0,
      cancelled: 0,
    };

    for (const row of actionRequestGroups) {
      actionRequests.total += row._count._all;

      if (row.status === "PENDING") {
        actionRequests.pending = row._count._all;
      } else if (row.status === "COMPLETED") {
        actionRequests.completed = row._count._all;
      } else if (row.status === "EXPIRED") {
        actionRequests.expired = row._count._all;
      } else if (row.status === "CANCELLED") {
        actionRequests.cancelled = row._count._all;
      }
    }

    const projects = {
      total: 0,
      active: 0,
      completed: 0,
      draft: 0,
      cancelled: 0,
      terminated: 0,
    };

    for (const row of projectGroups) {
      projects.total += row._count._all;

      if (row.status === ProjectStatus.ACTIVE) {
        projects.active = row._count._all;
      } else if (row.status === ProjectStatus.COMPLETED) {
        projects.completed = row._count._all;
      } else if (row.status === ProjectStatus.DRAFT) {
        projects.draft = row._count._all;
      } else if (row.status === ProjectStatus.CANCELLED) {
        projects.cancelled = row._count._all;
      } else if (
        row.status === ProjectStatus.MUTUALLY_TERMINATED ||
        row.status === ProjectStatus.DISPUTE_TERMINATED
      ) {
        projects.terminated += row._count._all;
      }
    }

    const projectValue = {
      active: toAmount(activeProjectValue._sum.budget),
      completed: toAmount(completedProjectValue._sum.budget),
      total: toAmount(totalProjectValue._sum.budget),
    };

    return {
      users,
      administrators,
      disputes,
      actionRequests,
      projects,
      projectValue,
    };
  }
}
