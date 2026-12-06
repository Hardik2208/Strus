import type {
  NextFunction,
  Request,
  Response,
} from "express";

import { AppError } from "../../../core/errors/AppError.js";
import { ErrorCode } from "../../../core/errors/ErrorCodes.js";

import { AdminStatisticsService } from "../services/admin-statistics.service.js";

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

export class AdminStatisticsController {
  static async get(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const actor = requireActor(req);
      const data = await AdminStatisticsService.get(actor);

      res.status(200).json({
        success: true,
        data,
      });
    } catch (error) {
      next(error);
    }
  }
}
