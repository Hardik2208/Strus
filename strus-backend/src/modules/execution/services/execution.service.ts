import { Prisma } from "../../../generated/prisma/client.js";

import {
  ExecutionAuditAction,
  ProjectSetupStage,
} from "../../../generated/prisma/enums.js";
import {
  hasAcceptedParticipantCoverage,
  isAcceptedAgreementParticipant,
} from "../utils/participant-access.js";

import { AppError } from "../../../core/errors/AppError.js";
import { ErrorCode } from "../../../core/errors/ErrorCodes.js";
import { ExecutionRepository } from "../repositories/execution.repository.js";
import { ExecutionAuditRepository } from "../repositories/execution-audit.repository.js";

export class ExecutionService {
  // ==================================================
  // Validate Project Ready To Start
  // ==================================================

  static async ensureProjectReady(
    tx: Prisma.TransactionClient,
    projectId: string
  ): Promise<void> {
    const agreement =
      await ExecutionRepository.findAgreementByProjectId(
        tx,
        projectId
      );

    if (!agreement) {
      throw new AppError(
        "Agreement not found.",
        404,
        ErrorCode.AGREEMENT_NOT_FOUND
      );
    }

    const milestones =
      await ExecutionRepository.findProjectMilestones(
        tx,
        projectId
      );

    if (milestones.length === 0) {
      throw new AppError(
        "Execution plan has not been created.",
        400,
        ErrorCode.INVALID_PROJECT_SETUP_STAGE
      );
    }

    const acceptedParticipantIds =
      agreement.participants
        .filter((participant) =>
          isAcceptedAgreementParticipant(participant)
        )
        .map((participant) => participant.id);

    const plannedParticipantIds = new Set(
      milestones.map(
        (milestone) =>
          milestone.agreementParticipantId
      )
    );

    if (
      !hasAcceptedParticipantCoverage(
        acceptedParticipantIds,
        plannedParticipantIds
      )
    ) {
      throw new AppError(
        "Every accepted professional must have at least one milestone before execution can start.",
        400,
        ErrorCode.INVALID_PROJECT_SETUP_STAGE
      );
    }

    let totalAllocation = new Prisma.Decimal(0);

    for (const milestone of milestones) {
      totalAllocation = totalAllocation.plus(
        milestone.paymentAllocation
      );
    }

    if (
      !totalAllocation.equals(agreement.budget)
    ) {
      throw new AppError(
        "Milestone payment allocation must equal the agreement budget.",
        400,
        ErrorCode.INVALID_PAYMENT_ALLOCATION
      );
    }

    // TODO
    // Validate milestone specifications

    // TODO
    // Validate dependencies

    // TODO
    // Validate project assets

    await ExecutionRepository.updateSetupStage(
      tx,
      projectId,
      ProjectSetupStage.READY_TO_START
    );
  }

  // ==================================================
// Start Execution
// ==================================================

static async startExecution(
  tx: Prisma.TransactionClient,
  projectId: string,
  userId: string
): Promise<void> {

  const now = new Date();

  const startedMilestones =
    await ExecutionRepository.startFirstMilestones(
      tx,
      projectId,
      userId,
      now
    );

  for (const milestone of startedMilestones) {
    await ExecutionAuditRepository.create(tx, {
      project: {
        connect: { id: projectId },
      },
      actor: {
        connect: { id: userId },
      },
      milestone: {
        connect: { id: milestone.id },
      },
      action: ExecutionAuditAction.MILESTONE_STARTED,
    });
  }
}

}