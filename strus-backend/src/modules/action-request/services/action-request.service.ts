import { prisma } from "../../../core/database/prisma.js";

import { ErrorFactory } from "../../../core/errors/ErrorFactory.js";
import { invalidateAfterCommit } from "../../../core/cache/invalidate-after-commit.js";

import { NegotiationRepository } from "../../negotiation/repositories/negotiation.repository.js";
import { NegotiationCache } from "../../negotiation/cache/negotiation.cache.js";
import { MilestoneCache } from "../../execution/cache/milestone.cache.js";

import {
  ActionParticipantStatus,
  ActionRequestStatus,
  ActionRequestType,
  OutboxMessageKind,
} from "../../../generated/prisma/enums.js";

import {
  NotificationJobType,
} from "../../event/types/notification.types.js";

import type {
  CreateActionRequestInput,
  RespondActionRequestInput,
} from "../types/action-request.types.js";

import {
  ActionRequestRepository,
} from "../repositories/action-request.repository.js";

import {
  ActionRequestParticipantRepository,
} from "../repositories/action-request-participant.repository.js";

import {
  enqueueOutboxMessage,
} from "../../outbox/repositories/outbox.repository.js";
import {
  enqueueEventJob,
} from "../../event/utils/add-event-job.js";

export const ACTION_REQUEST_DUPLICATE_RESPONSE_MESSAGE =
  "You have already responded to this action request.";

function isRecordNotFoundError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2025"
  );
}

export class ActionRequestService {

  // ==================================================
  // Create Action Request
  // ==================================================

  static async create(
    tx: Parameters<
      typeof ActionRequestRepository.create
    >[0],
    input: CreateActionRequestInput
  ) {

    // ================================================
    // Validate Participants
    // ================================================

    const participantIds =
      input.participantIds;

    if (
      !Array.isArray(participantIds) ||
      participantIds.length !== 2 ||
      !participantIds.every(
        (participantId) =>
          typeof participantId === "string" &&
          participantId.trim().length > 0
      )
    ) {

      throw ErrorFactory.badRequest(
        "An action request requires exactly two participants."
      );

    }

    const [
      firstParticipantId,
      secondParticipantId,
    ] = participantIds;

    if (
      firstParticipantId ===
      secondParticipantId
    ) {

      throw ErrorFactory.badRequest(
        "Action request participants must be different users."
      );

    }

    // ================================================
    // Validate Deadline
    // ================================================

    if (
      !(input.deadline instanceof Date) ||
      Number.isNaN(input.deadline.getTime()) ||
      input.deadline.getTime() <=
      Date.now()
    ) {

      throw ErrorFactory.badRequest(
        "Action request deadline must be in the future."
      );

    }

    // ================================================
    // Validate Domain Association
    // ================================================

    if (
      input.type ===
      ActionRequestType.NEGOTIATION_CONTINUATION
    ) {

      if (!input.negotiationId) {

        throw ErrorFactory.badRequest(
          "Negotiation continuation requires negotiationId."
        );

      }

      if (input.disputeResultId) {

        throw ErrorFactory.badRequest(
          "Negotiation continuation cannot contain disputeResultId."
        );

      }

    }

    if (
      input.type ===
      ActionRequestType.DISPUTE_CONTINUATION
    ) {

      if (!input.disputeResultId) {

        throw ErrorFactory.badRequest(
          "Dispute continuation requires disputeResultId."
        );

      }

      if (input.negotiationId) {

        throw ErrorFactory.badRequest(
          "Dispute continuation cannot contain negotiationId."
        );

      }

    }

    // ================================================
    // Create Request
    // ================================================

    const actionRequest =
      await ActionRequestRepository.create(
        tx,
        {

          type:
            input.type,

          deadline:
            input.deadline,

          negotiation:
            input.negotiationId
              ? {
                  connect: {
                    id:
                      input.negotiationId,
                  },
                }
              : undefined,

          disputeResult:
            input.disputeResultId
              ? {
                  connect: {
                    id:
                      input.disputeResultId,
                  },
                }
              : undefined,

        }
      );

    // ================================================
    // Create Participants
    // ================================================

    await ActionRequestParticipantRepository.createMany(
      tx,
      [

        {
          actionRequestId:
            actionRequest.id,

          userId:
            firstParticipantId,
        },

        {
          actionRequestId:
            actionRequest.id,

          userId:
            secondParticipantId,
        },

      ]
    );

    // ================================================
    // Return Complete Request
    // ================================================

    const createdRequest =
      await ActionRequestRepository.findByIdTx(
        tx,
        actionRequest.id
      );

    if (!createdRequest) {

      throw ErrorFactory.internal(
        "Failed to load created action request."
      );

    }

    return createdRequest;

  }

  // ==================================================
  // Find By Id
  // ==================================================

  static async findById(
    actionRequestId: string
  ) {

    const actionRequest =
      await ActionRequestRepository.findById(
        actionRequestId
      );

    if (!actionRequest) {

      throw ErrorFactory.notFound(
        "Action request not found."
      );

    }

    return actionRequest;

  }

  // ==================================================
  // Respond
  // ==================================================

  static async respond(
    request: RespondActionRequestInput
  ) {

    try {

      return await prisma.$transaction(
        async (tx) => {

          // ==========================================
          // Serialize Lifecycle Changes
          // ==========================================

          await ActionRequestRepository.lockByIdForUpdate(
            tx,
            request.actionRequestId
          );

          // ==========================================
          // Load Request
          // ==========================================

          const actionRequest =
            await ActionRequestRepository.findByIdTx(
              tx,
              request.actionRequestId
            );

          if (!actionRequest) {

            throw ErrorFactory.notFound(
              "Action request not found."
            );

          }

          // ==========================================
          // Validate Request Status
          // ==========================================

          if (
            actionRequest.status !==
            ActionRequestStatus.PENDING
          ) {

            throw ErrorFactory.conflict(
              "Action request is no longer pending."
            );

          }

          // ==========================================
          // Validate Deadline
          // ==========================================

          if (
            actionRequest.deadline.getTime() <=
            Date.now()
          ) {

            throw ErrorFactory.conflict(
              "Action request has expired."
            );

          }

          // ==========================================
          // Find Participant
          // ==========================================

          const participant =
            await ActionRequestParticipantRepository
              .findParticipantTx(
                tx,
                request.actionRequestId,
                request.userId
              );

          if (!participant) {

            throw ErrorFactory.forbidden(
              "You are not a participant of this action request."
            );

          }

          // ==========================================
          // Prevent Duplicate Response
          // ==========================================

          if (
            participant.status !==
            ActionParticipantStatus.PENDING
          ) {

            throw ErrorFactory.conflict(
              ACTION_REQUEST_DUPLICATE_RESPONSE_MESSAGE
            );

          }

          // ==========================================
          // Update Participant
          // ==========================================

          const updatedParticipant =
            await ActionRequestParticipantRepository.updatePending(
              tx,
              participant.id,
              {

                decision:
                  request.decision,

                status:
                  ActionParticipantStatus.RESPONDED,

                respondedAt:
                  new Date(),

              }
            );

          if (updatedParticipant.count !== 1) {

            throw ErrorFactory.conflict(
              ACTION_REQUEST_DUPLICATE_RESPONSE_MESSAGE
            );

          }

          // ==========================================
          // Check All Participants
          // ==========================================

          const participants =
            await ActionRequestParticipantRepository
              .findByRequestTx(
                tx,
                request.actionRequestId
              );

          const allResponded =
            participants.length === 2 &&
            participants.every(
              (item) =>
                item.status ===
                ActionParticipantStatus.RESPONDED
            );

          // ==========================================
          // Complete Request
          // ==========================================

          if (allResponded) {

            await ActionRequestRepository.complete(
              tx,
              request.actionRequestId
            );

            // Durable work is committed with the decision itself. If the API
            // crashes after commit, the dispatcher still applies the domain
            // outcome and emits the response notification.
            await enqueueOutboxMessage(
              tx,
              {
                dedupeKey: `action-request-domain:${request.actionRequestId}`,
                kind:
                  OutboxMessageKind.ACTION_REQUEST_DOMAIN_OUTCOME,
                aggregateType: "ActionRequest",
                aggregateId:
                  request.actionRequestId,
                payload: {
                  actionRequestId:
                    request.actionRequestId,
                },
              }
            );

            await enqueueEventJob(
              tx,
              {
                type:
                  NotificationJobType.ACTION_REQUEST_RESPONDED,
                payload: {
                  actionRequestId:
                    request.actionRequestId,
                  createdById:
                    request.userId,
                },
              }
            );

          }

          // ==========================================
          // Return Updated Request
          // ==========================================

          const updatedRequest =
            await ActionRequestRepository.findByIdTx(
              tx,
              request.actionRequestId
            );

          if (!updatedRequest) {

            throw ErrorFactory.internal(
              "Failed to load updated action request."
            );

          }

          return updatedRequest;

        }
      );

    } catch (error) {

      if (isRecordNotFoundError(error)) {

        throw ErrorFactory.conflict(
          "Action request is no longer pending."
        );

      }

      throw error;

    }

  }

  // ==================================================
  // Expire
  // ==================================================

  static async expire(
    actionRequestId: string
  ) {

    try {

      const expiredRequest =
        await prisma.$transaction(
          async (tx) => {

          // ==========================================
          // Serialize Lifecycle Changes
          // ==========================================

          await ActionRequestRepository.lockByIdForUpdate(
            tx,
            actionRequestId
          );

          // ==========================================
          // Load Request
          // ==========================================

          const actionRequest =
            await ActionRequestRepository.findByIdTx(
              tx,
              actionRequestId
            );

          if (!actionRequest) {

            throw ErrorFactory.notFound(
              "Action request not found."
            );

          }

          // ==========================================
          // Already Processed
          // ==========================================

          if (
            actionRequest.status !==
            ActionRequestStatus.PENDING
          ) {

            return actionRequest;

          }

          // ==========================================
          // Verify Deadline
          // ==========================================

          if (
            actionRequest.deadline.getTime() >
            Date.now()
          ) {

            throw ErrorFactory.conflict(
              "Action request has not expired yet."
            );

          }

          // ==========================================
          // Expire Request
          // ==========================================

          await ActionRequestRepository.expire(
            tx,
            actionRequestId
          );

          // ==========================================
          // Expire Pending Participants
          // ==========================================

          await ActionRequestParticipantRepository
            .expirePending(
              tx,
              actionRequestId
            );

          // ==========================================
          // Return Updated Request
          // ==========================================

          const expiredRequest =
            await ActionRequestRepository.findByIdTx(
              tx,
              actionRequestId
            );

          if (!expiredRequest) {

            throw ErrorFactory.internal(
              "Failed to load expired action request."
            );

          }

          return expiredRequest;

        }
      );

      if (
        expiredRequest.status ===
          ActionRequestStatus.EXPIRED &&
        expiredRequest.negotiationId
      ) {

        const negotiation =
          await NegotiationRepository.findDetails(
            expiredRequest.negotiationId
          );

        if (negotiation) {

          await invalidateAfterCommit(
            "action-request.expire.invalidate",
            [
              () =>
                NegotiationCache
                  .invalidateNegotiation(
                    negotiation.id
                  ),
              () =>
                NegotiationCache
                  .invalidateMilestone(
                    negotiation.milestoneId
                  ),
              () =>
                MilestoneCache
                  .invalidateMilestone(
                    negotiation.milestoneId
                  ),
            ]
          );

        }

      }

      return expiredRequest;

    } catch (error) {

      if (isRecordNotFoundError(error)) {

        throw ErrorFactory.conflict(
          "Action request is no longer pending."
        );

      }

      throw error;

    }

  }

}