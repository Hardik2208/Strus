import type {
  NextFunction,
  Request,
  Response,
} from "express";

import { AppError } from "../../../core/errors/AppError.js";
import { ErrorCode } from "../../../core/errors/ErrorCodes.js";

import {
  adminDisputeEvidenceParamSchema,
  adminDisputeIdParamSchema,
  adminDisputeReviewSchema,
  listAdminDisputesQuerySchema,
} from "../dtos/admin-dispute.dto.js";

import { AdminDisputeService } from "../services/admin-dispute.service.js";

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

function requestIdFrom(req: Request): string | null {
  const value = req.headers["x-request-id"];

  return typeof value === "string" ? value : null;
}

export class AdminDisputeController {
  // ==================================================
  // Queue
  // ==================================================

  static async list(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const actor = requireActor(req);
      const query = listAdminDisputesQuerySchema.parse(
        req.query
      );

      const data = await AdminDisputeService.list(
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
  // Detail
  // ==================================================

  static async getById(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const actor = requireActor(req);
      const { disputeId } =
        adminDisputeIdParamSchema.parse(req.params);

      const data = await AdminDisputeService.get(
        actor,
        disputeId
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
  // Begin Review
  // ==================================================

  static async beginReview(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const actor = requireActor(req);
      const { disputeId } =
        adminDisputeIdParamSchema.parse(req.params);
      const { reason } =
        adminDisputeReviewSchema.parse(req.body);

      const data = await AdminDisputeService.beginReview(
        actor,
        disputeId,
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
  // Evidence Access URL
  // ==================================================

  static async evidenceUrl(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const actor = requireActor(req);
      const {
        disputeId,
        submissionId,
        attachmentId,
      } = adminDisputeEvidenceParamSchema.parse(
        req.params
      );

      const data = await AdminDisputeService.getEvidenceUrl(
        actor,
        disputeId,
        submissionId,
        attachmentId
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
