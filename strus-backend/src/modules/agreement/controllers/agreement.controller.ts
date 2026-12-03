import type { Response } from "express";

import { prisma } from "../../../core/database/prisma.js";
import { AppError } from "../../../core/errors/AppError.js";
import { ErrorCode } from "../../../core/errors/ErrorCodes.js";

import { AgreementService } from "../services/agreement.service.js";
import { AgreementMapper } from "../mappers/agreement.mapper.js";
import { getIO } from "../../../core/socket/socket.js";
import { SocketEvents } from "../../../core/socket/socket-events.js";
import type { AuthenticatedRequest } from "../../auth/interfaces/auth.interface.js";
import { AgreementPublisher } from "../../event/publishers/agreement.publisher.js";
import type { CreateAgreementDto } from "../dtos/create-agreement.dto.js";
import type { UpdateAgreementDto } from "../dtos/update-agreement.dto.js";
import { ProjectCache } from "../../project/cache/project.cache.js";
import { ProjectAuditCache } from "../../project/cache/project-audit.cache.js";
import { AgreementCache } from "../cache/agreement.cache.js";
import { AgreementParticipantCache } from "../cache/agreement-participant.cache.js";
import { AgreementAuditCache } from "../cache/agreement-audit.cache.js";
import { invalidateAfterCommit } from "../../../core/cache/invalidate-after-commit.js";

export class AgreementController {
  // ==================================================
  // Create Agreement
  // ==================================================

  static async create(
    req: AuthenticatedRequest,
    res: Response
  ) {
    const projectId = req.params.projectId as string;

    const dto = req.body as CreateAgreementDto;

    let agreement;

    try {
      agreement = await prisma.$transaction(
        async (tx) =>
          AgreementService.create(
            tx,
            projectId,
            req.user.id,
            dto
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
          "Agreement already exists.",
          409,
          ErrorCode.CONFLICT
        );
      }

      throw error;
    }

    await invalidateAfterCommit("agreement.create", [
      () => ProjectCache.syncProject(projectId),
      () => ProjectAuditCache.invalidate(projectId),
      () => AgreementCache.invalidate(projectId),
      () => AgreementParticipantCache.invalidate(agreement.id),
      () => AgreementAuditCache.invalidate(agreement.id),
    ]);

    await AgreementPublisher.publishAgreementCreated({
  createdById: req.user.id,
  projectId,
  agreementId: agreement.id,
});



    return res.status(201).json({
      success: true,
      message: "Agreement created successfully.",
      data: AgreementMapper.toResponse(agreement),
    });
  }

  // ==================================================
  // Get Agreement
  // ==================================================

  static async get(
    req: AuthenticatedRequest,
    res: Response
  ) {
    const projectId = req.params.projectId as string;

    const agreement =
      await AgreementService.get(
        projectId,
        req.user.id
      );

    return res.status(200).json({
      success: true,
      data: AgreementMapper.toResponse(agreement),
    });
  }

  // ==================================================
  // Update Agreement
  // ==================================================

  static async update(
    req: AuthenticatedRequest,
    res: Response
  ) {
    const projectId = req.params.projectId as string;

    const dto = req.body as UpdateAgreementDto;

    const agreement = await prisma.$transaction(
      async (tx) =>
        AgreementService.update(
          tx,
          projectId,
          req.user.id,
          dto
        )
    );

    await invalidateAfterCommit("agreement.update", [
      () => ProjectCache.syncProject(projectId),
      () => ProjectAuditCache.invalidate(projectId),
      () => AgreementCache.invalidate(projectId),
      () => AgreementParticipantCache.invalidate(agreement.id),
      () => AgreementAuditCache.invalidate(agreement.id),
    ]);

    await AgreementPublisher.publishAgreementUpdated({
  createdById: req.user.id,
  projectId,
  agreementId: agreement.id,
});

    return res.status(200).json({
      success: true,
      message: "Agreement updated successfully.",
      data: AgreementMapper.toResponse(agreement),
    });
  }
}