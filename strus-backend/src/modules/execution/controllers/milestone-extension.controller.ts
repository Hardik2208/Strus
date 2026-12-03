import type {
  NextFunction,
  Response,
} from "express";

import { prisma } from "../../../core/database/prisma.js";
import { invalidateAfterCommit } from "../../../core/cache/invalidate-after-commit.js";

import type { AuthenticatedRequest } from "../../auth/interfaces/auth.interface.js";
import { ExecutionPublisher } from "../../event/publishers/execution.publisher.js";
import {
  createMilestoneExtensionSchema,
  type CreateMilestoneExtensionDto,
} from "../dtos/create-milestone-extension.dto.js";
import { MilestoneExtensionService } from "../services/milestone-extension.service.js";
import { MilestoneExtensionMapper } from "../mappers/milestone-extension.mapper.js";
import { MilestoneCache } from "../cache/milestone.cache.js";
import { MilestoneExtensionCache } from "../cache/milestone-extension.cache.js";
import { ProjectCache } from "../../project/cache/project.cache.js";

export class MilestoneExtensionController {
  // ==================================================
  // Grant Extension
  // ==================================================

  static async create(
    req: AuthenticatedRequest<
      { projectId: string },
      unknown,
      CreateMilestoneExtensionDto
    >,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const { projectId } = req.params;
      const userId = req.user.id;

      const dto =
        createMilestoneExtensionSchema.parse(
          req.body
        );

      const result =
        await prisma.$transaction((tx) =>
          MilestoneExtensionService.create(
            tx,
            projectId,
            userId,
            dto
          )
        );

      await invalidateAfterCommit(
        "milestone-extension.invalidate",
        [
          () =>
            MilestoneCache.invalidateExecutionPlan(
              projectId
            ),
          () =>
            MilestoneCache.invalidateMilestone(
              dto.milestoneId
            ),
          () =>
            MilestoneExtensionCache.invalidate(
              result.extension.id
            ),
          () =>
            ProjectCache.invalidate(
              projectId
            ),
          () =>
            ProjectCache.invalidateRelatedDashboards(
              projectId
            ),
        ]
      );

      await ExecutionPublisher.publishExtensionGranted({
        createdById: userId,
        projectId,
        milestoneId:
          result.extension.milestoneId,
        extensionId:
          result.extension.id,
        agreementParticipantId:
          result.agreementParticipantId,
      });

      res.status(201).json({
        success: true,
        message:
          "Milestone extension granted successfully.",
        data: MilestoneExtensionMapper.toResponse(
          result.extension
        ),
      });
    } catch (error) {
      next(error);
    }
  }

  // ==================================================
  // Extension History
  // ==================================================

  static async listByMilestone(
    req: AuthenticatedRequest<{
      projectId: string;
      milestoneId: string;
    }>,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const extensions =
        await MilestoneExtensionService.listByMilestone(
          req.params.projectId,
          req.params.milestoneId,
          req.user.id
        );

      res.status(200).json({
        success: true,
        data: MilestoneExtensionMapper.toResponseList(
          extensions
        ),
      });
    } catch (error) {
      next(error);
    }
  }
}
