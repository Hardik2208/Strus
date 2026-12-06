import type {
  NextFunction,
  Request,
  Response,
} from "express";

import { AppError } from "../../../core/errors/AppError.js";
import { ErrorCode } from "../../../core/errors/ErrorCodes.js";

import {
  adminAuditIdParamSchema,
  listAdminAuditQuerySchema,
} from "../dtos/admin-audit.dto.js";

import { AdminAuditService } from "../services/admin-audit.service.js";

import type { PlatformAdminContext } from "../types/platform-admin-context.js";

function requireActor(req: Request): PlatformAdminContext {
  if (!req.platformAdmin) {
    throw new AppError(
      "Platform access denied.",
      403,
      ErrorCode.PLATFORM_ACCESS_DENIED
    );
  }

  return req.platformAdmin;
}

export class AdminAuditController {
  static async list(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const actor = requireActor(req);
      const query = listAdminAuditQuerySchema.parse(
        req.query
      );

      const data = await AdminAuditService.list(
        actor,
        query
      );

      res.status(200).json({
        success: true,
        data,
      });
    } catch (error) {
      next(error);
    }
  }

  static async getById(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const actor = requireActor(req);
      const { auditId } =
        adminAuditIdParamSchema.parse(req.params);

      const data = await AdminAuditService.get(
        actor,
        auditId
      );

      res.status(200).json({
        success: true,
        data,
      });
    } catch (error) {
      next(error);
    }
  }
}
