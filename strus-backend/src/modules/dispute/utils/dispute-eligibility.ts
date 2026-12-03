import {
  DisputeOrigin,
  MilestoneStatus,
  SubmissionStatus,
} from "../../../generated/prisma/enums.js";

export interface DisputeEligibilityInput {
  milestoneStatus: MilestoneStatus;
  latestSubmissionStatus: SubmissionStatus | null;
  hasExistingDispute: boolean;
}

export interface DisputeEligibilityResult {
  eligible: boolean;
  origin: DisputeOrigin | null;
  reason: string | null;
}

export function evaluateDisputeEligibility(
  input: DisputeEligibilityInput
): DisputeEligibilityResult {
  if (input.hasExistingDispute) {
    return {
      eligible: false,
      origin: null,
      reason: "A dispute already exists for this milestone.",
    };
  }

  if (!input.latestSubmissionStatus) {
    if (input.milestoneStatus !== MilestoneStatus.IN_PROGRESS) {
      return {
        eligible: false,
        origin: null,
        reason:
          "Pre-submission disputes can only be created for milestones in progress.",
      };
    }

    return {
      eligible: true,
      origin: DisputeOrigin.PRE_SUBMISSION,
      reason: null,
    };
  }

  if (
    input.latestSubmissionStatus === SubmissionStatus.REJECTED &&
    input.milestoneStatus === MilestoneStatus.REVISION_LIMIT_REACHED
  ) {
    return {
      eligible: true,
      origin: DisputeOrigin.POST_SUBMISSION,
      reason: null,
    };
  }

  return {
    eligible: false,
    origin: null,
    reason: "This milestone is not eligible for dispute creation.",
  };
}
