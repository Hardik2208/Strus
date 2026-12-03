import type {
  NextFunction,
  Response,
} from "express";

import type {
  AuthenticatedRequest,
} from "../../auth/interfaces/auth.interface.js";

import {
  actionRequestIdParamSchema,
  respondActionRequestSchema,
  type RespondActionRequestDto,
} from "../dtos/respond-action-request.dto.js";

import {
  ActionRequestService,
  ACTION_REQUEST_DUPLICATE_RESPONSE_MESSAGE,
} from "../services/action-request.service.js";

import type {
  RespondActionRequestInput,
} from "../types/action-request.types.js";

import { AppError } from "../../../core/errors/AppError.js";
import { ErrorCode } from "../../../core/errors/ErrorCodes.js";
import { logger } from "../../../core/logger/index.js";

import {
  ActionRequestPublisher,
} from "../../event/publishers/action-request.publisher.js";

import {
  NegotiationContinuationService,
} from "../services/negotiation-continuation.service.js";

import {
  ActionRequestMapper,
} from "../mappers/action-request.mapper.js";

type RespondedActionRequest =
  | Awaited<
      ReturnType<typeof ActionRequestService.respond>
    >
  | Awaited<
      ReturnType<typeof ActionRequestService.findById>
    >;

function isDuplicateResponseError(
  error: unknown
): boolean {
  return (
    error instanceof AppError &&
    error.code === ErrorCode.CONFLICT &&
    (error.message ===
      ACTION_REQUEST_DUPLICATE_RESPONSE_MESSAGE ||
      error.message ===
        "Action request is no longer pending.")
  );
}

export class ActionRequestController {

  // ==================================================
  // Respond To Action Request
  // ==================================================

  static async respond(
    req: AuthenticatedRequest<
      {
        actionRequestId: string;
      },
      unknown,
      RespondActionRequestDto
    >,
    res: Response,
    next: NextFunction
  ): Promise<void> {

    try {

      const params =
        actionRequestIdParamSchema.parse(
          req.params
        );

      const actionRequestId =
        params.actionRequestId;

      const userId =
        req.user.id;

      const dto =
        respondActionRequestSchema.parse(
          req.body
        );

      const input:
        RespondActionRequestInput = {
          actionRequestId,
          userId,
          decision: dto.decision,
        };

      let actionRequest: RespondedActionRequest;

      let duplicateResponse = false;

      try {

        actionRequest =
          await ActionRequestService.respond(
            input
          );

      } catch (error) {

        if (!isDuplicateResponseError(error)) {
          throw error;
        }

        // The decision was already committed by an earlier request. Return
        // the persisted state instead of reapplying domain work or reporting
        // a misleading failure.
        duplicateResponse = true;

        try {
          actionRequest =
            await ActionRequestService.findById(
              actionRequestId
            );
        } catch (reconcileError) {
          logger.error(
            {
              err: reconcileError,
              actionRequestId,
              userId,
            },
            "Action request duplicate retry reconciliation failed."
          );

          throw error;
        }

      }

      // Domain application is owned by the durable outbox dispatcher. The
      // response reflects persisted audit state, never in-memory work.
      const domainOutcome =
        await NegotiationContinuationService
          .getDomainOutcomeState(actionRequest);

      // Best-effort notification only. Its failure cannot invalidate the
      // already committed decision or the durable domain-outcome message.
      // Duplicate retries must not emit a second "responded" notification.
      if (!duplicateResponse) {
        await this.publishRespondedSafely(
          actionRequest,
          userId
        );
      }

      res.status(200).json({
        success: true,
        message: duplicateResponse
          ? "Action request response was already recorded."
          : "Action request response submitted successfully.",
        data:
          ActionRequestMapper
            .toActionRequestResponse(
              actionRequest
            ),
        domainOutcomeApplied:
          domainOutcome.applied,
        domainOutcomePending:
          domainOutcome.pending,
      });

    } catch (error) {

      next(error);

    }

  }

  // ==================================================
  // Notification
  // ==================================================

  private static async publishRespondedSafely(
    actionRequest: { id: string },
    userId: string
  ): Promise<void> {

    try {

      await ActionRequestPublisher
        .publishActionRequestResponded({
          actionRequestId: actionRequest.id,
          createdById: userId,
        });

    } catch (error) {

      logger.error(
        {
          err: error,
          actionRequestId: actionRequest.id,
        },
        "Action request response notification enqueue failed."
      );

    }

  }

}
