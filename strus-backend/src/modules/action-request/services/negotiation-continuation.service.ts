import { prisma } from "../../../core/database/prisma.js";
import { invalidateAfterCommit } from "../../../core/cache/invalidate-after-commit.js";
import { ErrorFactory } from "../../../core/errors/ErrorFactory.js";
import { AppError } from "../../../core/errors/AppError.js";
import { ErrorCode } from "../../../core/errors/ErrorCodes.js";
import { logger } from "../../../core/logger/index.js";

import {
  ActionDecision,
  ActionRequestStatus,
  ActionRequestType,
  ExecutionAuditAction,
  MilestoneStatus,
  ProjectStatus,
} from "../../../generated/prisma/enums.js";

import { NegotiationRepository } from "../../negotiation/repositories/negotiation.repository.js";
import { NegotiationCache } from "../../negotiation/cache/negotiation.cache.js";
import { ExecutionAuditRepository } from "../../execution/repositories/execution-audit.repository.js";
import { ExecutionRepository } from "../../execution/repositories/execution.repository.js";
import { ProjectRepository } from "../../project/repositories/project.repository.js";
import { ProjectPublisher } from "../../event/publishers/project.publisher.js";
import { MilestoneCache } from "../../execution/cache/milestone.cache.js";
import { ProjectCache } from "../../project/cache/project.cache.js";

import {
  interpretNegotiationContinuation,
  type NegotiationContinuationOutcome,
} from "../utils/negotiation-continuation.js";

interface CompletedNegotiationContinuation {
  id: string;
  type: ActionRequestType;
  status: ActionRequestStatus;
  negotiationId: string | null;
  participants: Array<{
    userId: string;
    decision: ActionDecision | null;
    respondedAt: Date | null;
  }>;
}

export interface NegotiationDomainOutcomeState {
  applied: boolean | null;
  pending: boolean;
}

/**
 * The ActionRequest module records two-party decisions. The owning Negotiation
 * domain interprets the completed decision and applies its business outcome.
 */
export class NegotiationContinuationService {

  /**
   * Reads the persisted outcome state. The API must not infer this from an
   * in-memory continuation result because the dispatcher may have applied the
   * audit concurrently.
   */
  static async getDomainOutcomeState(
    actionRequest: {
      id: string;
      status: ActionRequestStatus;
      type: ActionRequestType;
    }
  ): Promise<NegotiationDomainOutcomeState> {
    if (
      actionRequest.status !==
      ActionRequestStatus.COMPLETED
    ) {
      return {
        applied: null,
        pending: false,
      };
    }

    if (
      actionRequest.type !==
      ActionRequestType.NEGOTIATION_CONTINUATION
    ) {
      return {
        applied: false,
        pending: false,
      };
    }

    const audit =
      await prisma.executionAudit.findFirst({
        where: {
          action:
            ExecutionAuditAction.NEGOTIATION_CONTINUED,
          metadata: {
            path: ["actionRequestId"],
            equals: actionRequest.id,
          },
        },
        select: {
          id: true,
        },
      });

    return {
      applied: Boolean(audit),
      pending: !audit,
    };
  }

  static async applyCompletedRequest(
    actionRequest: CompletedNegotiationContinuation
  ): Promise<NegotiationContinuationOutcome | null> {
    if (
      actionRequest.type !==
        ActionRequestType.NEGOTIATION_CONTINUATION ||
      actionRequest.status !==
        ActionRequestStatus.COMPLETED ||
      !actionRequest.negotiationId
    ) {
      return null;
    }

    const outcome =
      interpretNegotiationContinuation(
        actionRequest.participants
      );

    if (
      !outcome.shouldContinue &&
      !outcome.shouldTerminate
    ) {
      return null;
    }

    const negotiation =
      await NegotiationRepository.findDetails(
        actionRequest.negotiationId
      );

    if (!negotiation) {
      throw ErrorFactory.internal(
        "Negotiation for completed action request was not found."
      );
    }

    const actor =
      [...actionRequest.participants].sort(
        (left, right) =>
          (right.respondedAt?.getTime() ?? 0) -
          (left.respondedAt?.getTime() ?? 0)
      )[0] ?? actionRequest.participants[0];

    const actorId = actor?.userId ?? negotiation.initiatedById;

    const applied =
      await prisma.$transaction(async (tx) => {
        const alreadyApplied =
          await tx.executionAudit.findFirst({
            where: {
              projectId:
                negotiation.projectId,
              action:
                ExecutionAuditAction.NEGOTIATION_CONTINUED,
              metadata: {
                path: ["actionRequestId"],
                equals:
                  actionRequest.id,
              },
            },
            select: {
              id: true,
            },
          });

        if (alreadyApplied) {
          return false;
        }

        if (outcome.shouldTerminate) {
          try {
            // Same guarded status path as ordinary project transitions: a
            // terminal or concurrently changed project must not be
            // overwritten by a continuation replay.
            await ProjectRepository.updateStatus(
              tx,
              negotiation.projectId,
              ProjectStatus.MUTUALLY_TERMINATED,
              [ProjectStatus.ACTIVE]
            );
          } catch (error) {
            if (
              error instanceof AppError &&
              error.code === ErrorCode.CONFLICT &&
              error.message ===
                "Project status changed before the transition could be applied."
            ) {
              return false;
            }

            throw error;
          }
        } else {
          try {
            await ExecutionRepository.updateMilestone(
              tx,
              negotiation.milestoneId,
              {
                status:
                  MilestoneStatus.IN_PROGRESS,
                updatedById:
                  actorId,
              },
              [MilestoneStatus.NEGOTIATION]
            );
          } catch (error) {
            // A concurrent replay may win the milestone claim after this
            // transaction's audit lookup. Treat that as an already-applied
            // outcome instead of surfacing a conflict to the responder.
            if (
              error instanceof AppError &&
              error.code === ErrorCode.CONFLICT &&
              error.message ===
                "Milestone is no longer in the expected state."
            ) {
              return false;
            }

            throw error;
          }
        }

        await ExecutionAuditRepository.create(
          tx,
          {
            action:
              ExecutionAuditAction.NEGOTIATION_CONTINUED,
            project: {
              connect: {
                id:
                  negotiation.projectId,
              },
            },
            milestone: {
              connect: {
                id:
                  negotiation.milestoneId,
              },
            },
            actor: {
              connect: {
                id:
                  actorId,
              },
            },
            metadata: {
              negotiationId:
                negotiation.id,
              actionRequestId:
                actionRequest.id,
              outcome:
                outcome.shouldTerminate
                  ? "TERMINATED"
                  : "CONTINUED",
              decisions:
                actionRequest.participants.map(
                  (participant) => ({
                    userId:
                      participant.userId,
                    decision:
                      participant.decision,
                  })
                ),
            },
          }
        );

        return true;
      });

    if (!applied) {
      return null;
    }

    if (outcome.shouldTerminate) {
      // The audit has already committed. A notification failure must not fail
      // the outbox message and trigger another domain application attempt.
      try {
        await ProjectPublisher.publishProjectUpdated(
          {
            createdById: actorId,
            projectId: negotiation.projectId,
          },
          {
            jobId:
              `evt_project_terminated_${actionRequest.id}`,
          }
        );
      } catch (error) {
        logger.error(
          {
            err: error,
            actionRequestId: actionRequest.id,
            projectId: negotiation.projectId,
          },
          "Negotiation continuation project notification enqueue failed after audit commit."
        );
      }
    }

    await invalidateAfterCommit(
      "negotiation.continuation.invalidate",
      [
        () =>
          NegotiationCache.invalidateNegotiation(
            negotiation.id
          ),
        () =>
          NegotiationCache.invalidateMilestone(
            negotiation.milestoneId
          ),
        () =>
          MilestoneCache.invalidateMilestone(
            negotiation.milestoneId
          ),
        () =>
          MilestoneCache.invalidateExecutionPlan(
            negotiation.projectId
          ),
        () =>
          ProjectCache.syncProject(
            negotiation.projectId
          ),
      ]
    );

    return outcome;
  }
}
