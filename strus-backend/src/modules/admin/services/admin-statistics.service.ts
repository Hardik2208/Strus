import {
  PlatformAdminRole,
} from "../../../generated/prisma/enums.js";

import { AdminStatisticsRepository } from "../repositories/admin-statistics.repository.js";

import type { PlatformAdminContext } from "../types/platform-admin-context.js";

const GOVERNANCE_READ_ROLES = new Set<PlatformAdminRole>([
  PlatformAdminRole.PLATFORM_SUPER_ADMIN,
  PlatformAdminRole.PLATFORM_ADMIN,
]);

export interface AdminStatisticsScope {
  people: boolean;
  audit: boolean;
  administrators: boolean;
}

/**
 * Business statistics are available to every active platform administrator.
 * User, workspace, session and audit aggregates follow the same governance
 * boundary as the dashboard; administrator aggregates remain primary-owner
 * only.
 */
export function resolveStatisticsScope(
  actor: PlatformAdminContext
): AdminStatisticsScope {
  const canReadGovernance = GOVERNANCE_READ_ROLES.has(
    actor.role
  );

  return {
    people: canReadGovernance,
    audit: canReadGovernance,
    administrators: actor.isPrimaryOwner,
  };
}

export class AdminStatisticsService {
  static async get(actor: PlatformAdminContext) {
    const snapshot = await AdminStatisticsRepository.snapshot();
    const scope = resolveStatisticsScope(actor);

    return {
      generatedAt: new Date().toISOString(),
      scope,
      projects: snapshot.projects,
      milestones: snapshot.milestones,
      disputes: snapshot.disputes,
      actionRequests: snapshot.actionRequests,
      agreements: snapshot.agreements,
      collaboration: snapshot.collaboration,
      trends: snapshot.trends,
      ...(scope.people ? { people: snapshot.people } : {}),
      ...(scope.audit ? { audit: snapshot.audit } : {}),
      ...(scope.administrators
        ? { administrators: snapshot.administrators }
        : {}),
    };
  }
}
