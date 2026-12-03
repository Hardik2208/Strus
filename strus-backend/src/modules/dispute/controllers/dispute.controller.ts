import type {
  NextFunction,
  Response,
} from "express";

import { prisma } from "../../../core/database/prisma.js";

import type {
  AuthenticatedRequest,
} from "../../auth/interfaces/auth.interface.js";

import {
  DisputeService,
} from "../services/dispute.service.js";

import {
  DisputeCache,
} from "../cache/dispute.cache.js";

import type {
  MilestoneIdParamDto,
} from "../dtos/milestone-id-param.dto.js";

import {
  milestoneIdParamSchema,
} from "../dtos/milestone-id-param.dto.js";

import type {
  DisputeIdParamDto,
} from "../dtos/dispute-id-param.dto.js";

import {
  disputeIdParamSchema,
} from "../dtos/dispute-id-param.dto.js";

import type {
  CreateDisputeDto,
} from "../dtos/create-dispute.dto.js";

import {
  createDisputeSchema,
} from "../dtos/create-dispute.dto.js";

import {
  getDisputesQuerySchema,
} from "../dtos/get-disputes-query.dto.js";

import { DisputePublisher } from "../../event/publishers/dispute.publisher.js";

import { DisputeRepository } from "../repositories/dispute.repository.js";
import { ExecutionPermissionService } from "../../execution/services/execution-permission.service.js";
import { AppError } from "../../../core/errors/AppError.js";
import { ErrorCode } from "../../../core/errors/ErrorCodes.js";
import { invalidateAfterCommit } from "../../../core/cache/invalidate-after-commit.js";
import { logger } from "../../../core/logger/index.js";

export class DisputeController {

  // ==================================================
  // Create Dispute
  // ==================================================

  static async create(
    req: AuthenticatedRequest<
      MilestoneIdParamDto,
      unknown,
      CreateDisputeDto
    >,
    res: Response,
    next: NextFunction
  ): Promise<void> {

    try {

      const userId =
        req.user.id;

      const {
        milestoneId,
      } =
        milestoneIdParamSchema.parse(
          req.params
        );

      const dto =
        createDisputeSchema.parse(
          req.body
        );

      // Dispute escalation is client-only. Assigned professionals must use
      // the Negotiation response endpoints, not a creation endpoint.
      const context =
        await DisputeRepository.findCreateContext(
          milestoneId
        );

      if (!context) {
        throw new AppError(
          "Milestone not found.",
          404,
          ErrorCode.MILESTONE_NOT_FOUND
        );
      }

      await ExecutionPermissionService.ensureExecutionAccess(
        context.projectId,
        userId
      );

      const isClient =
        context.project.createdById ===
        userId;

      if (!isClient) {
        throw new AppError(
          "Only the project client can create a dispute for this milestone.",
          403,
          ErrorCode.INSUFFICIENT_PERMISSIONS
        );
      }

      let result;

      try {
        result =
          await prisma.$transaction(
            (tx) =>
              DisputeService.createDispute(
                tx,
                {
                  milestoneId,

                  userId,

                  reason:
                    dto.reason,

                  requestedResolution:
                    dto.requestedResolution,
                }
              )
          );
      } catch (error) {
        if (
          typeof error === "object" &&
          error !== null &&
          "code" in error &&
          error.code === "P2002"
        ) {
          throw new AppError(
            "A dispute already exists for this milestone.",
            409,
            ErrorCode.CONFLICT
          );
        }

        throw error;
      }

      const dispute =
        result.response;

      // The database transaction is already committed here. A queue failure
      // must not roll back the dispute or prevent cache invalidation.
      try {
        await DisputePublisher.publishDisputeCreated({

          disputeId:
            result.event.disputeId,

          projectId:
            result.event.projectId,

          createdById:
            result.event.createdById,

        });
      } catch (error) {
        logger.error(
          {
            err: error,
            disputeId:
              result.event.disputeId,
          },
          "Dispute created event publish failed after commit."
        );
      }

      await invalidateAfterCommit(
        "Dispute creation",
        [
          () =>
            DisputeCache.invalidateMilestone(
              milestoneId
            ),

          () =>
            DisputeCache.invalidateDispute(
              dispute.id
            ),
        ]
      );

      res.status(201).json({

        success: true,

        message:
          "Dispute created successfully.",

        data:
            dispute
      });

    } catch (error) {

      next(error);

    }

  }

  // ==================================================
// Get Dispute
// ==================================================

static async getById(
  req: AuthenticatedRequest<
    DisputeIdParamDto
  >,
  res: Response,
  next: NextFunction
): Promise<void> {

  try {

    const {
      disputeId,
    } =
      disputeIdParamSchema.parse(
        req.params
      );

    // Resolve the owning project and authorize before any cache hit.
    const projectId =
      await DisputeRepository.findProjectIdByDispute(
        disputeId
      );

    if (!projectId) {
      throw new AppError(
        "Dispute not found.",
        404,
        ErrorCode.NOT_FOUND
      );
    }

    await ExecutionPermissionService.ensureExecutionAccess(
      projectId,
      req.user.id
    );

    const cached =
      await DisputeCache.getDispute(
        disputeId
      );

    if (cached) {

      res.status(200).json({

        success: true,

        data:
          cached,

      });

      return;

    }

    const dispute =
      await DisputeService.getDispute(
        disputeId
      );

    await DisputeCache.setDispute(
      disputeId,
      dispute
    );

    res.status(200).json({

      success: true,

      data:
        dispute,

    });

  } catch (error) {

    next(error);

  }

}

// ==================================================
// Get Milestone Dispute
// ==================================================

static async getByMilestone(
  req: AuthenticatedRequest<
    MilestoneIdParamDto
  >,
  res: Response,
  next: NextFunction
): Promise<void> {

  try {

    const {
      milestoneId,
    } =
      milestoneIdParamSchema.parse(
        req.params
      );

    const {
      page,
      limit,
    } =
      getDisputesQuerySchema.parse(
        req.query
      );

    // Resolve the owning project and authorize before any cache hit.
    const projectId =
      await DisputeRepository.findProjectIdByMilestone(
        milestoneId
      );

    if (!projectId) {
      throw new AppError(
        "Milestone not found.",
        404,
        ErrorCode.NOT_FOUND
      );
    }

    await ExecutionPermissionService.ensureExecutionAccess(
      projectId,
      req.user.id
    );

    const cached =
      await DisputeCache.get(
        milestoneId,
        page,
        limit
      );

    if (cached) {

      res.status(200).json({

        success: true,

        data:
          cached,

      });

      return;

    }

    const disputes =
      await DisputeService.getDisputes(
        milestoneId,
        page,
        limit
      );

    await DisputeCache.set(
      milestoneId,
      page,
      limit,
      disputes
    );

    res.status(200).json({

      success: true,

      data:
        disputes,

    });

  } catch (error) {

    next(error);

  }

}
}