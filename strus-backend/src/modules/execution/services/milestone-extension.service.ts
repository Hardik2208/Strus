import type { Prisma } from "../../../generated/prisma/client.js";

import { AppError } from "../../../core/errors/AppError.js";
import { ErrorCode } from "../../../core/errors/ErrorCodes.js";

import type { CreateMilestoneExtensionDto } from "../dtos/create-milestone-extension.dto.js";

import { ExecutionPermissionService } from "./execution-permission.service.js";
import { isProjectClient } from "../utils/execution-access.js";
import { canReadMilestone } from "../utils/milestone-progression.js";

import { ExecutionRepository } from "../repositories/execution.repository.js";
import { MilestoneExtensionRepository } from "../repositories/milestone-extension.repository.js";
import { ExecutionAuditRepository } from "../repositories/execution-audit.repository.js";

import { MilestoneExtensionValidator } from "../validators/milestone-extension.validator.js";
import {
  buildExtensionAuditPayload,
  isMilestoneInProject,
  normalizeExtensionReason,
} from "../utils/milestone-extension-workflow.js";

export class MilestoneExtensionService {
  // ==================================================
  // Grant Extension
  // ==================================================

  static async create(
    tx: Prisma.TransactionClient,
    projectId: string,
    userId: string,
    dto: CreateMilestoneExtensionDto
  ) {
    const project =
      await ExecutionPermissionService.ensureExecutionAccess(
        projectId,
        userId
      );

    // BR-058: only the project client may approve a deadline extension.
    // Broad execution access (owner/admin) must not bypass this rule.
    if (!isProjectClient(project.createdById, userId)) {
      throw new AppError(
        "Only the project client can approve a deadline extension.",
        403,
        ErrorCode.INSUFFICIENT_PERMISSIONS
      );
    }

    MilestoneExtensionValidator.validateDays(
      dto.daysAdded
    );

    MilestoneExtensionValidator.validateReason(
      dto.reason
    );

    const milestone =
      await ExecutionRepository.findMilestoneById(
        tx,
        dto.milestoneId
      );

    if (!milestone) {
      throw new AppError(
        "Milestone not found.",
        404,
        ErrorCode.MILESTONE_NOT_FOUND
      );
    }

    if (milestone.projectId !== projectId) {
      throw new AppError(
        "Milestone does not belong to this project.",
        400,
        ErrorCode.INVALID_REQUEST
      );
    }

    const updatedMilestone =
  await ExecutionRepository.incrementExtensionDays(
    tx,
    dto.milestoneId,
    dto.daysAdded,
    userId
  );

    const extension =
      await MilestoneExtensionRepository.create(
        tx,
        {
          daysAdded: dto.daysAdded,

          reason: normalizeExtensionReason(dto.reason),

          milestone: {
            connect: {
              id: dto.milestoneId,
            },
          },

          approvedBy: {
            connect: {
              id: userId,
            },
          },
        }
      );

    await ExecutionAuditRepository.create(
      tx,
      buildExtensionAuditPayload(
        projectId,
        userId,
        dto.milestoneId,
        dto.daysAdded,
        updatedMilestone.extensionDays,
        dto.reason
      )
    );

    return {
      extension,
      agreementParticipantId:
        milestone.agreementParticipantId,
    };
  }

  // ==================================================
  // Extension History
  // ==================================================

  static async listByMilestone(
    projectId: string,
    milestoneId: string,
    userId: string
  ) {
    const { scope } =
      await ExecutionPermissionService.getExecutionViewerScope(
        projectId,
        userId
      );

    const milestone =
      await ExecutionRepository.findMilestoneInProject(
        milestoneId,
        projectId
      );

    if (
      !milestone ||
      !isMilestoneInProject(
        milestone.projectId,
        projectId
      )
    ) {
      throw new AppError(
        "Milestone not found.",
        404,
        ErrorCode.MILESTONE_NOT_FOUND
      );
    }

    if (
      !canReadMilestone(
        scope,
        milestone.agreementParticipantId
      )
    ) {
      throw new AppError(
        "Access denied.",
        403,
        ErrorCode.INSUFFICIENT_PERMISSIONS
      );
    }

    return MilestoneExtensionRepository.findByMilestoneForProject(
      milestoneId,
      projectId
    );
  }
}