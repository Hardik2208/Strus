import { AppError } from "../../../core/errors/AppError.js";
import { ErrorCode } from "../../../core/errors/ErrorCodes.js";

import {
  PlatformAdminRole,
} from "../../../generated/prisma/enums.js";

import type {
  ListAdminAuditQueryDto,
} from "../dtos/admin-audit.dto.js";

import { encodeAdminCursor } from "../dtos/admin-cursor.dto.js";

import { AdminAuditMapper } from "../mappers/admin-audit.mapper.js";

import { PlatformAuditRepository } from "../repositories/platform-audit.repository.js";

import type { PlatformAdminContext } from "../types/platform-admin-context.js";

const AUDIT_READ_ROLES = new Set<PlatformAdminRole>([
  PlatformAdminRole.PLATFORM_SUPER_ADMIN,
  PlatformAdminRole.PLATFORM_ADMIN,
]);

function assertCanReadAudit(
  actor: PlatformAdminContext
): void {
  if (!AUDIT_READ_ROLES.has(actor.role)) {
    throw new AppError(
      "Platform audit history is restricted to platform administrators and super administrators.",
      403,
      ErrorCode.PLATFORM_ACCESS_DENIED
    );
  }
}

export class AdminAuditService {
  static async list(
    actor: PlatformAdminContext,
    query: ListAdminAuditQueryDto
  ) {
    assertCanReadAudit(actor);

    const result = await PlatformAuditRepository.list({
      action: query.action,
      actorType: query.actorType,
      source: query.source,
      actorAdminId: query.actorAdminId,
      targetAdminId: query.targetAdminId,
      targetUserId: query.targetUserId,
      from: query.from,
      to: query.to,
      cursor: query.cursor,
      limit: query.limit,
    });

    return {
      items: result.items.map((item) =>
        AdminAuditMapper.toItem(item)
      ),
      nextCursor: result.nextCursor
        ? encodeAdminCursor(result.nextCursor)
        : null,
      hasMore: result.hasMore,
    };
  }

  static async get(
    actor: PlatformAdminContext,
    auditId: string
  ) {
    assertCanReadAudit(actor);

    const audit =
      await PlatformAuditRepository.findById(auditId);

    if (!audit) {
      throw new AppError(
        "Audit entry not found.",
        404,
        ErrorCode.NOT_FOUND
      );
    }

    return AdminAuditMapper.toItem(audit);
  }
}
