import { AppError } from "../../../core/errors/AppError.js";
import { ErrorCode } from "../../../core/errors/ErrorCodes.js";

import type { PlatformAdmin } from "../../../generated/prisma/client.js";

import { PlatformAdminRepository } from "../repositories/platform-admin.repository.js";

import type { PlatformAdminContext } from "../types/platform-admin-context.js";

export class PlatformAdminService {
  /**
   * Resolves active platform authorization from the PlatformAdmin table on
   * every call. Workspace roles, JWTs, headers and request bodies are never
   * consulted as a source of platform privilege.
   */
  static async requireActiveByUserId(
    userId: string
  ): Promise<PlatformAdmin> {
    const admin =
      await PlatformAdminRepository.findActiveByUserId(
        userId
      );

    if (!admin) {
      throw new AppError(
        "Platform access denied.",
        403,
        ErrorCode.PLATFORM_ACCESS_DENIED
      );
    }

    return admin;
  }

  static toContext(
    admin: PlatformAdmin
  ): PlatformAdminContext {
    return {
      id: admin.id,
      userId: admin.userId,
      role: admin.role,
      status: admin.status,
      isPrimaryOwner: admin.isPrimaryOwner,
      createdAt: admin.createdAt,
    };
  }
}
