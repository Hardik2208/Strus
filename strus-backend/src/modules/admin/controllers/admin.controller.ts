import type {
  NextFunction,
  Request,
  Response,
} from "express";

import { AppError } from "../../../core/errors/AppError.js";
import { ErrorCode } from "../../../core/errors/ErrorCodes.js";

import { PlatformAdminMapper } from "../mappers/platform-admin.mapper.js";

export class AdminController {
  // ==================================================
  // Current Platform Administrator
  // ==================================================

  static async me(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const admin = req.platformAdmin;

      if (!admin) {
        throw new AppError(
          "Platform access denied.",
          403,
          ErrorCode.PLATFORM_ACCESS_DENIED
        );
      }

      res.status(200).json({
        success: true,
        data: PlatformAdminMapper.toMe(admin, {
          id: req.user.id,
          email: req.user.email,
        }),
      });
    } catch (error) {
      next(error);
    }
  }
}
