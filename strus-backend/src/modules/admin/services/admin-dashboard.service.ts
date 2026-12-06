import {
  PlatformAdminRole,
} from "../../../generated/prisma/enums.js";

import { AdminDashboardRepository } from "../repositories/admin-dashboard.repository.js";

import type { PlatformAdminContext } from "../types/platform-admin-context.js";

const GOVERNANCE_READ_ROLES = new Set<PlatformAdminRole>([
  PlatformAdminRole.PLATFORM_SUPER_ADMIN,
  PlatformAdminRole.PLATFORM_ADMIN,
]);

export class AdminDashboardService {
  static async get(actor: PlatformAdminContext) {
    const snapshot =
      await AdminDashboardRepository.snapshot();

    const canReadGovernance =
      GOVERNANCE_READ_ROLES.has(actor.role);
    const canReadAdministrators = actor.isPrimaryOwner;

    return {
      generatedAt: new Date().toISOString(),
      scope: {
        users: canReadGovernance,
        administrators: canReadAdministrators,
        disputes: true,
        actionRequests: true,
        audit: canReadGovernance,
        projects: true,
        projectValue: true,
      },
      ...(canReadGovernance
        ? { users: snapshot.users }
        : {}),
      ...(canReadAdministrators
        ? { administrators: snapshot.administrators }
        : {}),
      disputes: snapshot.disputes,
      actionRequests: snapshot.actionRequests,
      projects: snapshot.projects,
      projectValue: snapshot.projectValue,
    };
  }
}
