import type {
  Milestone,
  MilestoneAcceptanceCriteria,
  MilestoneDeliverable,
  MilestoneRequirement,
} from "../../../generated/prisma/client.js";

import { buildEffectiveDeadlineInfo } from "../utils/milestone-extension-workflow.js";

type MilestoneWithSpecifications = Milestone & {
  requirements?: MilestoneRequirement[];
  deliverables?: MilestoneDeliverable[];
  acceptanceCriteria?: MilestoneAcceptanceCriteria[];
};

export class MilestoneMapper {
  static toResponse(
    milestone: MilestoneWithSpecifications
  ) {
    const deadline = buildEffectiveDeadlineInfo(
      milestone.startedAt,
      milestone.allocatedDays,
      milestone.extensionDays
    );

    return {
      id: milestone.id,

      projectId:
        milestone.projectId,

      agreementParticipantId:
        milestone.agreementParticipantId,

      order: milestone.order,

      allocatedDays:
        milestone.allocatedDays,

      extensionDays:
        milestone.extensionDays,

      effectiveTotalDays:
        deadline.effectiveTotalDays,

      effectiveDeadline:
        deadline.effectiveDeadline,

      paymentAllocation:
        milestone.paymentAllocation,

      revisionLimit:
        milestone.revisionLimit,

      revisionCount:
        milestone.revisionCount,

      status:
        milestone.status,

      startedAt:
        milestone.startedAt,

      submittedAt:
        milestone.submittedAt,

      completedAt:
        milestone.completedAt,

      createdAt:
        milestone.createdAt,

      updatedAt:
        milestone.updatedAt,

      ...(milestone.requirements
        ? { requirements: milestone.requirements }
        : {}),

      ...(milestone.deliverables
        ? { deliverables: milestone.deliverables }
        : {}),

      ...(milestone.acceptanceCriteria
        ? {
            acceptanceCriteria:
              milestone.acceptanceCriteria,
          }
        : {}),
    };
  }

  static toResponseList(
    milestones: MilestoneWithSpecifications[]
  ) {
    return milestones.map((milestone) =>
      this.toResponse(
        milestone
      )
    );
  }
}