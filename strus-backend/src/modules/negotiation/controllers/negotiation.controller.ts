import type {
  NextFunction,
  Response,
} from "express";

import {
  createNegotiationSchema,
  type CreateNegotiationDto,
} from "../dtos/create-negotiation.dto.js";
import type {
  AuthenticatedRequest,
} from "../../auth/interfaces/auth.interface.js";

import type {
  NegotiationIdParamDto,
} from "../dtos/negotiation-id-param.dto.js";

import type {
  MilestoneIdParamDto,
} from "../dtos/milestone-id-param.dto.js";

import {
  NegotiationService,
} from "../services/negotiation.service.js";

import {
  NegotiationCache,
} from "../cache/negotiation.cache.js";

import type {
  CreateNegotiationRequest,
} from "../types/create-negotiation.types.js";

import { NegotiationHelperRepository } from "../repositories/negotiation-helper.repository.js";
import { ExecutionPermissionService } from "../../execution/services/execution-permission.service.js";
import { AppError } from "../../../core/errors/AppError.js";
import { ErrorCode } from "../../../core/errors/ErrorCodes.js";
import { isNegotiationParty } from "../utils/negotiation-party.js";

export class NegotiationController {

  // ==================================================
  // Get Negotiation
  // ==================================================

static async getNegotiation(
  req: AuthenticatedRequest<NegotiationIdParamDto>,
  res: Response,
  next: NextFunction
): Promise<void> {

  try {

    const negotiationId =
      req.params.negotiationId;

    // Resolve the owning project and authorize before any cache hit.
    const negotiationContext =
      await NegotiationHelperRepository.findNegotiationForResponse(
        negotiationId
      );

    if (!negotiationContext) {
      throw new AppError(
        "Negotiation not found.",
        404,
        ErrorCode.NOT_FOUND
      );
    }

    if (
      negotiationContext.projectId !==
        negotiationContext.milestone.projectId ||
      negotiationContext.milestone.agreementParticipant
        .agreement.projectId !==
        negotiationContext.projectId
    ) {
      throw new AppError(
        "Negotiation project context is inconsistent.",
        409,
        ErrorCode.CONFLICT
      );
    }

    if (
      !isNegotiationParty(
        req.user.id,
        {
          projectCreatedById:
            negotiationContext.project
              .createdById,
          assignedProfessionalId:
            negotiationContext.milestone
              .agreementParticipant.userId,
        }
      )
    ) {
      throw new AppError(
        "Negotiation not found.",
        404,
        ErrorCode.NOT_FOUND
      );
    }

    await ExecutionPermissionService.ensureExecutionAccess(
      negotiationContext.projectId,
      req.user.id
    );

    const cached =
      await NegotiationCache.getNegotiation(
        negotiationId
      );

    if (cached) {

      res.status(200).json({

        success: true,

        data:
          cached,

      });

      return;

    }

    const negotiation =
      await NegotiationService.getNegotiation(
        negotiationId
      );

    await NegotiationCache.setNegotiation(
      negotiationId,
      negotiation
    );

    res.status(200).json({

      success: true,

      data:
        negotiation,

    });

  } catch (error) {

    next(error);

  }

}

  // ==================================================
  // Get Negotiations
  // ==================================================

static async getNegotiations(
  req: AuthenticatedRequest<MilestoneIdParamDto>,
  res: Response,
  next: NextFunction
): Promise<void> {

  try {

    const milestoneId =
      req.params.milestoneId;

    const page =
      Number(
        req.query.page ?? 1
      );

    const limit =
      Number(
        req.query.limit ?? 10
      );

    // Resolve the owning project and authorize before any cache hit.
    const milestone =
      await NegotiationHelperRepository.findMilestoneForPartyCheck(
        milestoneId
      );

    if (!milestone) {
      throw new AppError(
        "Milestone not found.",
        404,
        ErrorCode.NOT_FOUND
      );
    }

    if (
      !isNegotiationParty(
        req.user.id,
        {
          projectCreatedById:
            milestone.project.createdById,
          assignedProfessionalId:
            milestone.agreementParticipant.userId,
        }
      )
    ) {
      throw new AppError(
        "Negotiation not found.",
        404,
        ErrorCode.NOT_FOUND
      );
    }

    await ExecutionPermissionService.ensureExecutionAccess(
      milestone.projectId,
      req.user.id
    );

    const cached =
      await NegotiationCache.get(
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

    const negotiations =
      await NegotiationService.getNegotiations(
        milestoneId,
        page,
        limit
      );

    await NegotiationCache.set(
      milestoneId,
      page,
      limit,
      negotiations
    );

    res.status(200).json({

      success: true,

      data:
        negotiations,

    });

  } catch (error) {

    next(error);

  }

}

  // ==================================================
// Create Negotiation
// ==================================================

static async getNegotiationEligibility(
  req: AuthenticatedRequest<MilestoneIdParamDto>,
  res: Response,
  next: NextFunction
): Promise<void> {

  try {

    const milestoneId =
      req.params.milestoneId;

    const milestone =
      await NegotiationHelperRepository.findMilestone(
        milestoneId
      );

    if (!milestone) {
      throw new AppError(
        "Milestone not found.",
        404,
        ErrorCode.MILESTONE_NOT_FOUND
      );
    }

    await ExecutionPermissionService.ensureExecutionAccess(
      milestone.projectId,
      req.user.id
    );

    const eligibility =
      await NegotiationService.getNegotiationEligibility(
        milestoneId,
        req.user.id
      );

    res.status(200).json({
      success: true,
      data: eligibility,
    });

  } catch (error) {
    next(error);
  }

}

static async createNegotiation(
  req: AuthenticatedRequest<
    MilestoneIdParamDto,
    unknown,
    CreateNegotiationDto
  >,
  res: Response,
  next: NextFunction
): Promise<void>{

  try {

    const body =
      createNegotiationSchema.parse(
        req.body
      );

    const request: CreateNegotiationRequest = {

      milestoneId:
        req.params.milestoneId,

      userId:
        req.user.id,

      proposedPercentage:
        body.proposedPercentage,

      proposedAmount:
        body.proposedAmount ?? null,

      reason:
        body.reason,

    };

    // Authorize against the milestone's owning project before any write.
    const milestoneContext =
      await NegotiationHelperRepository.findMilestone(
        request.milestoneId
      );

    if (!milestoneContext) {
      throw new AppError(
        "Milestone not found.",
        404,
        ErrorCode.MILESTONE_NOT_FOUND
      );
    }

    await ExecutionPermissionService.ensureExecutionAccess(
      milestoneContext.projectId,
      req.user.id
    );

    const result =
      await NegotiationService.createNegotiationFlow(
        request
      );

    const negotiation =
      result.response;

    res.status(201).json({

      success: true,

      message:
        "Negotiation created successfully.",

      data:
        negotiation,

    });

  } catch (error) {

    next(error);

  }

}

  // ==================================================
  // Accept Negotiation
  // ==================================================

static async acceptNegotiation(
  req: AuthenticatedRequest<NegotiationIdParamDto>,
  res: Response,
  next: NextFunction
): Promise<void> {

  try {

    const negotiationId =
      req.params.negotiationId;

    const negotiation =
      await NegotiationService.acceptNegotiationFlow(
        negotiationId,
        req.user.id
      );

    res.status(200).json({

      success: true,

      message:
        "Negotiation accepted successfully.",

      data:
        negotiation,

    });

  } catch (error) {

    next(error);

  }

}

// ==================================================
// Decline Negotiation
// ==================================================

static async declineNegotiation(
  req: AuthenticatedRequest<NegotiationIdParamDto>,
  res: Response,
  next: NextFunction
): Promise<void> {

  try {

    const negotiationId =
      req.params.negotiationId;

    const negotiation =
      await NegotiationService.declineNegotiationFlow(
        negotiationId,
        req.user.id
      );

    res.status(200).json({

      success: true,

      message:
        "Negotiation declined successfully.",

      data:
        negotiation,

    });

  } catch (error) {

    next(error);

  }

}


}