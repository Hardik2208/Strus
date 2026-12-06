import { NegotiationRepository } from "../repositories/negotiation.repository.js";
import { NegotiationHelperRepository } from "../repositories/negotiation-helper.repository.js";
import { Prisma } from "../../../generated/prisma/client.js";
import { prisma } from "../../../core/database/prisma.js";
import { NegotiationMapper } from "../mappers/negotiation.mapper.js";

import { NegotiationCache } from "../cache/negotiation.cache.js";

import { NegotiationPublisher } from "../../event/publishers/negotiation.publisher.js";
import { ActionRequestPublisher } from "../../event/publishers/action-request.publisher.js";
import { NegotiationSocket } from "../../../core/socket/negotiation.socket.js";

import { AppError } from "../../../core/errors/AppError.js";
import { ErrorCode } from "../../../core/errors/ErrorCodes.js";

import {
  MilestoneStatus,
  NegotiationStatus,
  PartyResponseStatus,
  ExecutionAuditAction,
} from "../../../generated/prisma/enums.js";

import { ExecutionAuditRepository } from "../../execution/repositories/execution-audit.repository.js";
import type {
  NegotiationResponse,
} from "../interfaces/negotiation-response.interface.js";

import type {
  NegotiationListResponse,
} from "../interfaces/negotiation-list-response.interface.js";
import type { CreateNegotiationRequest,CreateNegotiationInput, CreateNegotiationResult } from "../types/create-negotiation.types.js";

import {
  ActionRequestService,
} from "../../action-request/services/action-request.service.js";

import {
  ActionRequestType,
} from "../../../generated/prisma/enums.js";

import {
  NEGOTIATION_CONTINUATION_DAYS,
  NEGOTIATION_RESPONSE_DAYS,
  addCalendarDays,
} from "../constants.js";

import {
  evaluateNegotiationEligibility,
  type NegotiationEligibility,
} from "../utils/negotiation-eligibility.js";

export class NegotiationService {

  // ==================================================
  // Get Negotiation
  // ==================================================

  static async getNegotiation(
    negotiationId: string
  ): Promise<NegotiationResponse> {

    // ================================================
    // Cache
    // ================================================

    const cached =
      await NegotiationCache.getNegotiation(
        negotiationId
      );

    if (cached) {
      return cached;
    }

    // ================================================
    // Repository
    // ================================================

    const negotiation =
      await NegotiationRepository.findDetails(
        negotiationId
      );

    if (!negotiation) {
      throw new Error(
        "Negotiation not found."
      );
    }

    // ================================================
    // Response
    // ================================================

    const response =
      NegotiationMapper.toNegotiationResponse(
        negotiation
      );

    // ================================================
    // Cache
    // ================================================

    await NegotiationCache.setNegotiation(
      negotiationId,
      response
    );

    return response;

  }

  // ==================================================
  // Get Milestone Negotiations
  // ==================================================

  static async getNegotiations(
    milestoneId: string,
    page: number,
    limit: number
  ): Promise<NegotiationListResponse> {

    // ================================================
    // Validate Milestone
    // ================================================

    const milestone =
      await NegotiationHelperRepository.findMilestone(
        milestoneId
      );

    if (!milestone) {
      throw new Error(
        "Milestone not found."
      );
    }

    // ================================================
    // Cache
    // ================================================

    const cached =
      await NegotiationCache.get(
        milestoneId,
        page,
        limit
      );

    if (cached) {
      return cached;
    }

    // ================================================
    // Repository
    // ================================================

    const {
      negotiations,
      total,
    } =
      await NegotiationRepository.findByMilestone(
        milestoneId,
        page,
        limit
      );

    // ================================================
    // Response
    // ================================================

    const response: NegotiationListResponse = {

      negotiations:
        NegotiationMapper.toNegotiationResponseList(
          negotiations
        ),

      pagination: {

        page,

        limit,

        totalItems:
          total,

        totalPages:
          Math.ceil(
            total / limit
          ),

        hasNextPage:
          page <
          Math.ceil(
            total / limit
          ),

        hasPreviousPage:
          page > 1,

      },

    };

    // ================================================
    // Cache
    // ================================================

    await NegotiationCache.set(
      milestoneId,
      page,
      limit,
      response
    );

    return response;

  }

  // ==================================================
// Negotiation Eligibility
// ==================================================

static async getNegotiationEligibility(
  milestoneId: string,
  userId: string
): Promise<NegotiationEligibility> {

  const milestone =
    await NegotiationHelperRepository.findMilestoneForNegotiation(
      milestoneId
    );

  if (!milestone) {
    throw new AppError(
      "Milestone not found.",
      404,
      ErrorCode.MILESTONE_NOT_FOUND
    );
  }

  const [
    latestSubmission,
    pendingNegotiation,
    latestNegotiation,
  ] = await Promise.all([
    NegotiationHelperRepository.findLatestSubmission(
      milestoneId
    ),
    NegotiationRepository.findPendingByMilestone(
      milestoneId
    ),
    NegotiationRepository.findLatestByMilestone(
      milestoneId
    ),
  ]);

  return evaluateNegotiationEligibility({
    isClient:
      milestone.project.createdById === userId,
    milestoneStatus:
      milestone.status,
    latestSubmissionStatus:
      latestSubmission?.status ?? null,
    hasPendingNegotiation:
      Boolean(pendingNegotiation),
    latestNegotiationNumber:
      latestNegotiation?.negotiationNumber ?? null,
  });

}

  // ==================================================
// Create Negotiation
// ==================================================

static async createNegotiation(
  tx: Prisma.TransactionClient,
  request: CreateNegotiationRequest
): Promise<CreateNegotiationResult>{

  // ================================================
  // Validate Percentage
  // ================================================

  if (
    request.proposedPercentage < 0 ||
    request.proposedPercentage > 100
  ) {
    throw new AppError(
      "Payment percentage must be between 0 and 100.",
      400,
      ErrorCode.VALIDATION_ERROR
    );
  }

  // ================================================
// Validate Payment Amount
// ================================================
if (
  request.proposedPercentage === 0 &&
  request.proposedAmount != null
) {
    throw new AppError(
        "No-payment negotiations cannot contain an amount.",
        400,
        ErrorCode.VALIDATION_ERROR
    );
}

if (
    request.proposedPercentage > 0 &&
    request.proposedAmount == null
) {
    throw new AppError(
        "Payment amount is required.",
        400,
        ErrorCode.VALIDATION_ERROR
    );
}


  // ================================================
  // Load Milestone Inside The Creation Transaction
  // ================================================

  const milestone =
    await NegotiationHelperRepository.findMilestoneForNegotiation(
      request.milestoneId,
      tx
    );

  if (!milestone) {
    throw new AppError(
      "Milestone not found.",
      404,
      ErrorCode.MILESTONE_NOT_FOUND
    );
  }

  // ================================================
  // Validate Authenticated Client And Participant
  // ================================================

  if (
    milestone.project.createdById !==
    request.userId
  ) {
    throw new AppError(
      "Only the project client can create a negotiation.",
      403,
      ErrorCode.INSUFFICIENT_PERMISSIONS
    );
  }

  if (
    milestone.agreementParticipant.agreement
      .projectId !== milestone.project.id
  ) {
    throw new AppError(
      "The assigned professional does not belong to this project.",
      409,
      ErrorCode.CONFLICT
    );
  }

  // ================================================
  // Eligibility Re-Checked Inside The Transaction
  // ================================================

  const [
    latestSubmission,
    pendingNegotiation,
    latestNegotiation,
  ] = await Promise.all([
    NegotiationHelperRepository.findLatestSubmission(
      request.milestoneId,
      tx
    ),
    NegotiationRepository.findPendingByMilestone(
      request.milestoneId,
      tx
    ),
    NegotiationRepository.findLatestByMilestone(
      request.milestoneId,
      tx
    ),
  ]);

  const eligibility =
    evaluateNegotiationEligibility({
      isClient: true,
      milestoneStatus:
        milestone.status,
      latestSubmissionStatus:
        latestSubmission?.status ?? null,
      hasPendingNegotiation:
        Boolean(pendingNegotiation),
      latestNegotiationNumber:
        latestNegotiation?.negotiationNumber ?? null,
    });

  if (!eligibility.eligible) {
    throw new AppError(
      eligibility.reason ??
        "Negotiation is not available for this milestone.",
      409,
      ErrorCode.CONFLICT
    );
  }

  // ================================================
  // Negotiation Number
  // ================================================

  const negotiationNumber =
    eligibility.negotiationNumber!;

  // ================================================
  // Response Deadline
  // ================================================

  const responseDeadline =
    addCalendarDays(
      new Date(),
      NEGOTIATION_RESPONSE_DAYS
    );

  // ================================================
// Repository Input
// ================================================

const input: CreateNegotiationInput = {

  projectId:
    milestone.project.id,

  milestoneId:
    milestone.id,

  negotiationNumber,

  initiatedById:
    request.userId,

  proposedPercentage:
    request.proposedPercentage,

  proposedAmount:
    request.proposedAmount,

  reason:
    request.reason,

  status:
    NegotiationStatus.PENDING,

  waitingStatus:
    PartyResponseStatus.WAITING_FOR_PROFESSIONAL,

  responseDeadline,

};

const negotiation =
  await (async () => {

    // ============================================
    // Create Negotiation
    // ============================================

    let createdNegotiation;

    try {
      createdNegotiation =
        await NegotiationRepository.create(
          tx,
          input
        );
    } catch (error) {
      if (
        error instanceof
          Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw new AppError(
          "A negotiation was already created for this proposal number.",
          409,
          ErrorCode.CONFLICT
        );
      }

      throw error;
    }

    // ============================================
    // Update Milestone
    // ============================================

    await NegotiationHelperRepository.updateMilestoneStatus(
      tx,
      request.milestoneId,
      MilestoneStatus.NEGOTIATION,
      [MilestoneStatus.REVISION_LIMIT_REACHED]
    );

    // ============================================
    // Execution Audit
    // ============================================

    await ExecutionAuditRepository.create(
      tx,
      {
        action:
          ExecutionAuditAction.NEGOTIATION_CREATED,

        project: {
          connect: {
            id: milestone.project.id,
          },
        },

        milestone: {
          connect: {
            id: milestone.id,
          },
        },

        actor: {
          connect: {
            id: request.userId,
          },
        },

        metadata: {

          negotiationId:
            createdNegotiation.id,

          negotiationNumber:
            createdNegotiation.negotiationNumber,

          proposedSettlement:
            createdNegotiation.proposedSettlement,

          proposedPercentage:
            createdNegotiation.proposedPercentage,

          proposedAmount:
            createdNegotiation.proposedAmount?.toString() ?? null,

        },

      }
    );

    return createdNegotiation;

  })();

return {

  response:
    NegotiationMapper.toNegotiationResponse(
      negotiation
    ),

  socket: {

    recipientUserId:
      milestone.agreementParticipant.userId,

    negotiationId:
      negotiation.id,

    projectId:
      negotiation.projectId,

    milestoneId:
      negotiation.milestoneId,

    responseDeadline:
      negotiation.responseDeadline,

    status:
      negotiation.status,

  },

};
}

// ==================================================
// Accept Negotiation
// ==================================================

static async acceptNegotiation(
  tx: Prisma.TransactionClient,
  negotiationId: string,
  userId: string
): Promise<NegotiationResponse> {

  // ================================================
  // Load Negotiation
  // ================================================

  const negotiation =
    await NegotiationHelperRepository.findNegotiationForResponse(
      negotiationId,
      tx
    );

  if (!negotiation) {

    throw new AppError(
      "Negotiation not found.",
      404,
      ErrorCode.NOT_FOUND
    );

  }

  // ================================================
  // Validate Status
  // ================================================

  if (
    negotiation.status !==
    NegotiationStatus.PENDING
  ) {

    throw new AppError(
      "Negotiation is no longer pending.",
      409,
      ErrorCode.CONFLICT
    );

  }

  // A soft-deleted milestone must never re-enter a negotiation transition.
  if (negotiation.milestone.deletedAt) {
    throw new AppError(
      "Milestone not found.",
      404,
      ErrorCode.MILESTONE_NOT_FOUND
    );
  }

  // ================================================
  // Validate Professional
  // ================================================

  if (
    negotiation.milestone
      .agreementParticipant.userId !==
      userId ||
    negotiation.milestone.projectId !==
      negotiation.projectId ||
    negotiation.milestone.agreementParticipant
      .agreement.projectId !==
      negotiation.projectId
  ) {

    throw new AppError(
      "Only the assigned professional can accept the negotiation.",
      403,
      ErrorCode.INSUFFICIENT_PERMISSIONS
    );

  }

  // ================================================
  // Validate Deadline
  // ================================================

  if (
    new Date() >
    negotiation.responseDeadline
  ) {

    throw new AppError(
      "Negotiation has expired.",
      409,
      ErrorCode.CONFLICT
    );

  }

  // ================================================
  // Accept + Action Request + Audit
  // ================================================

  const updatedNegotiation =
    await (async () => {

      // ============================================
      // Accept Negotiation
      // ============================================

      const acceptedNegotiation =
        await NegotiationRepository.accept(
          tx,
          negotiationId
        );

      // ============================================
      // Continuation Deadline
      // ============================================

      const deadline =
        addCalendarDays(
          new Date(),
          NEGOTIATION_CONTINUATION_DAYS
        );

      // ============================================
      // Create Generic Action Request
      // ============================================

      const actionRequest =
        await ActionRequestService.create(
          tx,
          {

            type:
              ActionRequestType
                .NEGOTIATION_CONTINUATION,

            negotiationId:
              acceptedNegotiation.id,

            deadline,

            participantIds: [

              negotiation.project.createdById,

              negotiation.milestone
                .agreementParticipant.userId,

            ],

          }
        );

      // ============================================
      // Audit
      // ============================================

      await ExecutionAuditRepository.create(
        tx,
        {

          action:
            ExecutionAuditAction.NEGOTIATION_ACCEPTED,

          project: {
            connect: {
              id:
                negotiation.project.id,
            },
          },

          milestone: {
            connect: {
              id:
                negotiation.milestone.id,
            },
          },

          actor: {
            connect: {
              id:
                userId,
            },
          },

          metadata: {

            negotiationId:
              acceptedNegotiation.id,

            negotiationNumber:
              acceptedNegotiation
                .negotiationNumber,

            actionRequestId:
              actionRequest.id,

            milestoneId:
              negotiation.milestone.id,

            projectId:
              negotiation.project.id,

            actionRequestDeadline:
              actionRequest.deadline,

          },

        }
      );

      return acceptedNegotiation;

    })();

  // ================================================
  // Response
  // ================================================

  return NegotiationMapper.toNegotiationResponse(
    updatedNegotiation
  );

}

// ==================================================
// Decline Negotiation
// ==================================================

static async declineNegotiation(
  tx: Prisma.TransactionClient,
  negotiationId: string,
  userId: string
): Promise<NegotiationResponse>{

  // ================================================
  // Load Negotiation
  // ================================================

  const negotiation =
    await NegotiationHelperRepository.findNegotiationForResponse(
      negotiationId,
      tx
    );

  if (!negotiation) {
    throw new AppError(
      "Negotiation not found.",
      404,
      ErrorCode.NOT_FOUND
    );
  }

  // ================================================
  // Validate Status
  // ================================================

  if (
    negotiation.status !==
    NegotiationStatus.PENDING
  ) {
    throw new AppError(
      "Negotiation is no longer pending.",
      409,
      ErrorCode.CONFLICT
    );
  }

  // A soft-deleted milestone must never re-enter a negotiation transition.
  if (negotiation.milestone.deletedAt) {
    throw new AppError(
      "Milestone not found.",
      404,
      ErrorCode.MILESTONE_NOT_FOUND
    );
  }

  // ================================================
  // Validate Professional
  // ================================================

  if (
    negotiation.milestone
      .agreementParticipant.userId !==
      userId ||
    negotiation.milestone.projectId !==
      negotiation.projectId ||
    negotiation.milestone.agreementParticipant
      .agreement.projectId !==
      negotiation.projectId
  ) {
    throw new AppError(
      "Only the assigned professional can decline the negotiation.",
      403,
      ErrorCode.INSUFFICIENT_PERMISSIONS
    );
  }

  // ================================================
  // Validate Deadline
  // ================================================

  if (
    new Date() >
    negotiation.responseDeadline
  ) {
    throw new AppError(
      "Negotiation has expired.",
      409,
      ErrorCode.CONFLICT
    );
  }

  // ================================================
  // Transaction
  // ================================================

const declinedNegotiation =
  await NegotiationRepository.decline(
    tx,
    negotiationId
  );

// ================================================
// Update Milestone
// ================================================

await NegotiationHelperRepository.updateMilestoneStatus(
  tx,
  negotiation.milestone.id,
  MilestoneStatus.UNDER_DISPUTE,
  [MilestoneStatus.NEGOTIATION]
);

// ================================================
// Execution Audit
// ================================================

await ExecutionAuditRepository.create(
  tx,
  {

    action:
      ExecutionAuditAction.NEGOTIATION_DECLINED,

    project: {
      connect: {
        id: negotiation.project.id,
      },
    },

    milestone: {
      connect: {
        id: negotiation.milestone.id,
      },
    },

    actor: {
      connect: {
        id: userId,
      },
    },

    metadata: {

      negotiationId:
        declinedNegotiation.id,

      negotiationNumber:
        declinedNegotiation.negotiationNumber,

      milestoneId:
        negotiation.milestone.id,

      projectId:
        negotiation.project.id,

    },

  }
);

// ================================================
// Response
// ================================================

return NegotiationMapper.toNegotiationResponse(
  declinedNegotiation
);

}

// ==================================================
// Expire Negotiation
// ==================================================
// ==================================================
// Expire Negotiation
// ==================================================

static async expireNegotiation(
  tx: Prisma.TransactionClient,
  negotiationId: string
): Promise<NegotiationResponse | null> {

  // ================================================
  // Load Negotiation
  // ================================================

  const negotiation =
    await NegotiationHelperRepository.findNegotiationForResponse(
      negotiationId,
      tx
    );

  if (!negotiation) {
    return null;
  }

  // ================================================
  // Validate Status
  // ================================================

  if (
    negotiation.status !==
    NegotiationStatus.PENDING
  ) {
    return null;
  }

  if (negotiation.milestone.deletedAt) {
    return null;
  }

  // ================================================
  // Validate Deadline
  // ================================================

  if (
    new Date() <
    negotiation.responseDeadline
  ) {
    return null;
  }

  // ================================================
  // Expire Negotiation
  // ================================================

  const expiredNegotiation =
    await NegotiationRepository.expire(
      tx,
      negotiationId
    );

  // ================================================
  // Update Milestone
  // ================================================

  await NegotiationHelperRepository.updateMilestoneStatus(
    tx,
    negotiation.milestone.id,
    MilestoneStatus.UNDER_DISPUTE,
    [MilestoneStatus.NEGOTIATION]
  );

  // ================================================
  // Execution Audit
  // ================================================

  await ExecutionAuditRepository.create(
    tx,
    {

      action:
        ExecutionAuditAction.NEGOTIATION_EXPIRED,

      project: {
        connect: {
          id:
            negotiation.project.id,
        },
      },

      milestone: {
        connect: {
          id:
            negotiation.milestone.id,
        },
      },

      metadata: {

        negotiationId:
          expiredNegotiation.id,

        negotiationNumber:
          expiredNegotiation.negotiationNumber,

        milestoneId:
          negotiation.milestone.id,

        projectId:
          negotiation.project.id,

      },

    }
  );

  // ================================================
  // Response
  // ================================================

  return NegotiationMapper.toNegotiationResponse(
    expiredNegotiation
  );

}

  // ==================================================
  // Transactional Flows (controller orchestration moved here)
  // ==================================================

  /**
   * Opens the transaction, runs the create transition, then performs the
   * post-commit side effects (event publication, socket emission, cache
   * invalidation). The controller only parses the request and maps the
   * response.
   */
  static async createNegotiationFlow(
    request: CreateNegotiationRequest
  ): Promise<CreateNegotiationResult> {
    const result = await prisma.$transaction(
      async (tx) =>
        this.createNegotiation(tx, request)
    );

    const negotiation = result.response;

    await NegotiationPublisher.publishNegotiationCreated({
      negotiationId: negotiation.id,
      projectId: negotiation.projectId,
      createdById: request.userId,
    });

    NegotiationSocket.emitActionRequestCreated(
      result.socket.recipientUserId,
      {
        negotiationId: result.socket.negotiationId,
        projectId: result.socket.projectId,
        milestoneId: result.socket.milestoneId,
        responseDeadline: result.socket.responseDeadline,
        status: result.socket.status,
      }
    );

    await Promise.all([
      NegotiationCache.invalidateMilestone(
        request.milestoneId
      ),
      NegotiationCache.invalidateNegotiation(
        negotiation.id
      ),
    ]);

    return result;
  }

  /**
   * Opens the transaction, runs the accept transition, then performs the
   * post-commit side effects.
   */
  static async acceptNegotiationFlow(
    negotiationId: string,
    userId: string
  ): Promise<NegotiationResponse> {
    const negotiation = await prisma.$transaction(
      async (tx) =>
        this.acceptNegotiation(
          tx,
          negotiationId,
          userId
        )
    );

    await NegotiationPublisher.publishNegotiationAccepted({
      negotiationId: negotiation.id,
      projectId: negotiation.projectId,
      createdById: userId,
    });

    if (negotiation.actionRequest?.id) {
      await ActionRequestPublisher.publishActionRequestCreated({
        actionRequestId: negotiation.actionRequest.id,
        createdById: userId,
      });
    }

    NegotiationSocket.emitNegotiationAccepted(
      negotiation.initiatedById,
      {
        negotiationId: negotiation.id,
        projectId: negotiation.projectId,
        milestoneId: negotiation.milestoneId,
      }
    );

    await Promise.all([
      NegotiationCache.invalidateNegotiation(
        negotiation.id
      ),
      NegotiationCache.invalidateMilestone(
        negotiation.milestoneId
      ),
    ]);

    return negotiation;
  }

  /**
   * Opens the transaction, runs the decline transition, then performs the
   * post-commit side effects.
   */
  static async declineNegotiationFlow(
    negotiationId: string,
    userId: string
  ): Promise<NegotiationResponse> {
    const negotiation = await prisma.$transaction(
      async (tx) =>
        this.declineNegotiation(
          tx,
          negotiationId,
          userId
        )
    );

    await NegotiationPublisher.publishNegotiationDeclined({
      negotiationId: negotiation.id,
      projectId: negotiation.projectId,
      createdById: userId,
    });

    NegotiationSocket.emitNegotiationDeclined(
      negotiation.initiatedById,
      {
        negotiationId: negotiation.id,
        projectId: negotiation.projectId,
        milestoneId: negotiation.milestoneId,
      }
    );

    await Promise.all([
      NegotiationCache.invalidateNegotiation(
        negotiation.id
      ),
      NegotiationCache.invalidateMilestone(
        negotiation.milestoneId
      ),
    ]);

    return negotiation;
  }
}