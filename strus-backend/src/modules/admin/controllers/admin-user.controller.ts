import type {
  NextFunction,
  Request,
  Response,
} from "express";

import { AppError } from "../../../core/errors/AppError.js";
import { ErrorCode } from "../../../core/errors/ErrorCodes.js";

import {
  adminUserIdParamSchema,
  adminUserStatusActionSchema,
  listAdminUsersQuerySchema,
} from "../dtos/admin-user.dto.js";

import { AdminUserService } from "../services/admin-user.service.js";

import type { PlatformAdminContext } from "../types/platform-admin-context.js";

function requireActor(
  req: Request
): PlatformAdminContext {
  if (!req.platformAdmin) {
    throw new AppError(
      "Platform access denied.",
      403,
      ErrorCode.PLATFORM_ACCESS_DENIED
    );
  }

  return req.platformAdmin;
}

function requestIdFrom(req: Request): string | null {
  const value = req.headers["x-request-id"];

  return typeof value === "string" ? value : null;
}

export class AdminUserController {
  // ==================================================
  // List Users
  // ==================================================

  static async list(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const actor = requireActor(req);
      const query = listAdminUsersQuerySchema.parse(
        req.query
      );

      const data = await AdminUserService.list(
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

  // ==================================================
  // User Detail
  // ==================================================

  static async getById(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const actor = requireActor(req);
      const { userId } =
        adminUserIdParamSchema.parse(req.params);

      const data = await AdminUserService.get(
        actor,
        userId
      );

      res.status(200).json({
        success: true,
        data,
      });
    } catch (error) {
      next(error);
    }
  }

  // ==================================================
  // Suspend User
  // ==================================================

  static async suspend(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const actor = requireActor(req);
      const { userId } =
        adminUserIdParamSchema.parse(req.params);
      const { reason } =
        adminUserStatusActionSchema.parse(req.body);

      const data = await AdminUserService.suspend(
        actor,
        userId,
        reason,
        {
          requestId: requestIdFrom(req),
          ipAddress: req.ip ?? null,
          userAgent: req.get("user-agent") ?? null,
        }
      );

      res.status(200).json({
        success: true,
        data,
      });
    } catch (error) {
      next(error);
    }
  }

  // ==================================================
  // Reactivate User
  // ==================================================

  static async reactivate(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const actor = requireActor(req);
      const { userId } =
        adminUserIdParamSchema.parse(req.params);
      const { reason } =
        adminUserStatusActionSchema.parse(req.body);

      const data =
        await AdminUserService.reactivate(
          actor,
          userId,
          reason,
          {
            requestId: requestIdFrom(req),
            ipAddress: req.ip ?? null,
            userAgent: req.get("user-agent") ?? null,
          }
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
