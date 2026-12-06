import {
  Prisma,
} from "../../../generated/prisma/client.js";

import type {
  Milestone,
} from "../../../generated/prisma/client.js";

import {
  ExecutionAuditAction,
  ProjectSetupStage,
} from "../../../generated/prisma/enums.js";

import { ErrorCode } from "../../../core/errors/ErrorCodes.js";
import { AppError } from "../../../core/errors/AppError.js";
import { MilestoneCache } from "../cache/milestone.cache.js";
import type { CreateExecutionPlanDto } from "../dtos/create-execution-plan.dto.js";
import { MilestoneSpecificationService } from "./milestone-specification.service.js";
import { ExecutionRepository } from "../repositories/execution.repository.js";
import { ExecutionAuditRepository } from "../repositories/execution-audit.repository.js";
import { ExecutionPermissionService } from "./execution-permission.service.js";

import { ExecutionValidator } from "../validators/execution.validator.js";
import {
  hasAcceptedParticipantCoverage,
  isAcceptedAgreementParticipant,
} from "../utils/participant-access.js";

export class MilestoneService {
  // ==================================================
  // Create Execution Plan
  // ==================================================

  static async createExecutionPlan(
  tx: Prisma.TransactionClient,
  projectId: string,
  userId: string,
  dto: CreateExecutionPlanDto
): Promise<Milestone[]> {
  await ExecutionPermissionService.ensureExecutionPlanCreatable(
    projectId,
    userId
  );

  await ExecutionRepository.claimSetupStage(
    tx,
    projectId,
    ProjectSetupStage.PROFESSIONALS_ASSIGNED,
    ProjectSetupStage.MILESTONES_CREATED
  );

  return this.createExecutionPlanInternal(
    tx,
    projectId,
    userId,
    dto
  );
}

// ==================================================
// Get Execution Plan
// ==================================================

static async getExecutionPlan(
  tx: Prisma.TransactionClient,
  projectId: string,
  userId: string
): Promise<Milestone[]> {
  const { scope } =
    await ExecutionPermissionService.getExecutionViewerScope(
      projectId,
      userId
    );

  return ExecutionRepository.findProjectMilestones(
    tx,
    projectId,
    scope
  );
}

// ==================================================
// Update Execution Plan
// ==================================================

static async updateExecutionPlan(
  tx: Prisma.TransactionClient,
  projectId: string,
  userId: string,
  dto: CreateExecutionPlanDto
): Promise<Milestone[]> {
  await ExecutionPermissionService.ensureExecutionPlanEditable(
    projectId,
    userId
  );

  // The stage claim is the serialization point: activation moves the project
  // to READY_TO_START, so a stale edit must not recreate MILESTONES_CREATED.
  await ExecutionRepository.claimSetupStage(
    tx,
    projectId,
    ProjectSetupStage.MILESTONES_CREATED,
    ProjectSetupStage.MILESTONES_CREATED
  );

  await ExecutionRepository.hardDeleteProjectMilestonesForReplacement(
    tx,
    projectId
  );

  return this.createExecutionPlanInternal(
    tx,
    projectId,
    userId,
    dto
  );
}

// ==================================================
// Delete Execution Plan
// ==================================================

static async deletePlan(
  tx: Prisma.TransactionClient,
  projectId: string,
  userId: string
): Promise<void> {
  await ExecutionPermissionService.ensureExecutionPlanEditable(
  projectId,
  userId
);

await ExecutionRepository.hardDeleteProjectMilestonesForReplacement(
  tx,
  projectId
);

await ExecutionRepository.claimSetupStage(
  tx,
  projectId,
  ProjectSetupStage.MILESTONES_CREATED,
  ProjectSetupStage.PROFESSIONALS_ASSIGNED
);


await ExecutionAuditRepository.create(tx, {
  project: {
    connect: {
      id: projectId,
    },
  },

  actor: {
    connect: {
      id: userId,
    },
  },

  action:
    ExecutionAuditAction.MILESTONE_DELETED,
});
}

private static async createExecutionPlanInternal(
  tx: Prisma.TransactionClient,
  projectId: string,
  userId: string,
  dto: CreateExecutionPlanDto
): Promise<Milestone[]> {
  // ------------------------------------------
  // Agreement
  // ------------------------------------------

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

  // ------------------------------------------
  // Validation
  // ------------------------------------------

  // Accumulate money with exact Decimal arithmetic. Using a JavaScript
  // number here would introduce floating-point error across milestones and
  // make the budget comparison unreliable for large or high-precision values.
  let totalAllocation = new Prisma.Decimal(0);

  const participantIds = new Set<string>();

  const acceptedParticipantIds =
    agreement.participants
      .filter((participant) =>
        isAcceptedAgreementParticipant(participant)
      )
      .map((participant) => participant.id);

  const validParticipants = new Set(
    acceptedParticipantIds
  );

  const milestonesToCreate: Prisma.MilestoneCreateManyInput[] = [];

  for (const professional of dto.professionals) {
    if (
      participantIds.has(
        professional.agreementParticipantId
      )
    ) {
      throw new AppError(
        "Duplicate professional found.",
        400,
        ErrorCode.INVALID_REQUEST
      );
    }

    participantIds.add(
      professional.agreementParticipantId
    );

    if (
      !validParticipants.has(
        professional.agreementParticipantId
      )
    ) {
      throw new AppError(
        "Invalid agreement participant.",
        400,
        ErrorCode.INVALID_REQUEST
      );
    }

    professional.milestones.forEach(
      (milestone, index) => {
        ExecutionValidator.validateAllocatedDays(
          milestone.allocatedDays
        );

        ExecutionValidator.validatePaymentAllocation(
          milestone.paymentAllocation
        );

        ExecutionValidator.validateRevisionLimit(
          milestone.revisionLimit
        );

        totalAllocation = totalAllocation.plus(
          new Prisma.Decimal(milestone.paymentAllocation)
        );

        milestonesToCreate.push({
          projectId,

          agreementParticipantId:
            professional.agreementParticipantId,

          order: index + 1,

          allocatedDays:
            milestone.allocatedDays,

          paymentAllocation:
            milestone.paymentAllocation,

          revisionLimit:
            milestone.revisionLimit,

          createdById: userId,

          updatedById: userId,
        });
      }
    );
  }

  if (
    !hasAcceptedParticipantCoverage(
      acceptedParticipantIds,
      participantIds
    )
  ) {
    throw new AppError(
      "Every accepted professional must appear in the execution plan.",
      400,
      ErrorCode.INVALID_REQUEST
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

  await ExecutionRepository.createMilestones(
    tx,
    milestonesToCreate
  );

  const milestones =
    await ExecutionRepository.findProjectMilestones(
      tx,
      projectId
    );

  await MilestoneSpecificationService.create(
    tx,
    dto,
    milestones
  );

  // Setup stage is advanced by claimSetupStage at the start of creation.
  // Re-writing it here could regress an ACTIVE project that was activated
  // while this transaction was in flight.

  await ExecutionAuditRepository.create(tx, {
    project: {
      connect: {
        id: projectId,
      },
    },

    actor: {
      connect: {
        id: userId,
      },
    },

    action:
      ExecutionAuditAction.MILESTONE_CREATED,

    metadata: {
      professionals:
        dto.professionals.length,

      milestones:
        milestones.length,
    },
  });

  await MilestoneCache.invalidateExecutionPlan(projectId);

  // Re-read after specification rows are inserted so create/update responses
  // contain the same checklist data as GET /execution-plan.
  return ExecutionRepository.findProjectMilestones(tx, projectId);
}
}