import type {
  NextFunction,
  Request,
  Response,
} from "express";

import { AppError } from "../../../core/errors/AppError.js";
import { ErrorCode } from "../../../core/errors/ErrorCodes.js";

import {
  changePlatformAdminRoleSchema,
  createPlatformAdminSchema,
  listPlatformAdminsQuerySchema,
  platformAdminIdParamSchema,
  platformAdminLookupQuerySchema,
  platformAdminReasonSchema,
  regrantPlatformAdminSchema,
} from "../dtos/platform-admin-management.dto.js";

import { PlatformAdminManagementService } from "../services/platform-admin-management.service.js";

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

function requestContext(req: Request) {
  return {
    requestId:
      typeof req.headers["x-request-id"] === "string"
        ? req.headers["x-request-id"]
        : null,
    ipAddress: req.ip ?? null,
    userAgent: req.get("user-agent") ?? null,
  };
}

export class PlatformAdminManagementController {
  static async list(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const actor = requireActor(req);
      const query = listPlatformAdminsQuerySchema.parse(
        req.query
      );

      const data = await PlatformAdminManagementService.list(
        actor,
        query
      );

      res.status(200).json({ success: true, data });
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
      const { adminId } =
        platformAdminIdParamSchema.parse(req.params);

      const data = await PlatformAdminManagementService.get(
        actor,
        adminId
      );

      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  static async lookup(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const actor = requireActor(req);
      const { email } =
        platformAdminLookupQuerySchema.parse(req.query);

      const data =
        await PlatformAdminManagementService.lookupCandidate(
          actor,
          email
        );

      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  static async create(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const actor = requireActor(req);
      const input = createPlatformAdminSchema.parse(req.body);

      const data = await PlatformAdminManagementService.create(
        actor,
        input,
        requestContext(req)
      );

      res.status(201).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  static async changeRole(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const actor = requireActor(req);
      const { adminId } =
        platformAdminIdParamSchema.parse(req.params);
      const input =
        changePlatformAdminRoleSchema.parse(req.body);

      const data =
        await PlatformAdminManagementService.changeRole(
          actor,
          adminId,
          input,
          requestContext(req)
        );

      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  static async suspend(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const actor = requireActor(req);
      const { adminId } =
        platformAdminIdParamSchema.parse(req.params);
      const { reason } =
        platformAdminReasonSchema.parse(req.body);

      const data =
        await PlatformAdminManagementService.suspend(
          actor,
          adminId,
          reason,
          requestContext(req)
        );

      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  static async restore(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const actor = requireActor(req);
      const { adminId } =
        platformAdminIdParamSchema.parse(req.params);
      const { reason } =
        platformAdminReasonSchema.parse(req.body);

      const data =
        await PlatformAdminManagementService.restore(
          actor,
          adminId,
          reason,
          requestContext(req)
        );

      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  static async revoke(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const actor = requireActor(req);
      const { adminId } =
        platformAdminIdParamSchema.parse(req.params);
      const { reason } =
        platformAdminReasonSchema.parse(req.body);

      const data =
        await PlatformAdminManagementService.revoke(
          actor,
          adminId,
          reason,
          requestContext(req)
        );

      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  static async regrant(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const actor = requireActor(req);
      const { adminId } =
        platformAdminIdParamSchema.parse(req.params);
      const input =
        regrantPlatformAdminSchema.parse(req.body);

      const data =
        await PlatformAdminManagementService.regrant(
          actor,
          adminId,
          input,
          requestContext(req)
        );

      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }
}
