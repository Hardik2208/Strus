import {
  MilestoneStatus,
  SubmissionStatus,
} from "../../../generated/prisma/enums.js";

import {
  MAX_NEGOTIATIONS_PER_MILESTONE,
} from "../constants.js";

export interface NegotiationEligibilityInput {
  isClient: boolean;
  milestoneStatus: MilestoneStatus;
  latestSubmissionStatus?: SubmissionStatus | null;
  hasPendingNegotiation: boolean;
  latestNegotiationNumber?: number | null;
}

export interface NegotiationEligibility {
  eligible: boolean;
  reason: string | null;
  maxNegotiations: number;
  negotiationNumber: number | null;
}

/**
 * Pure eligibility gate shared by the create service and the read-only
 * eligibility endpoint. The frontend may use the result to show the form;
 * the service always re-checks it inside the creation transaction.
 */
export function evaluateNegotiationEligibility(
  input: NegotiationEligibilityInput
): NegotiationEligibility {
  const blocked = (reason: string): NegotiationEligibility => ({
    eligible: false,
    reason,
    maxNegotiations: MAX_NEGOTIATIONS_PER_MILESTONE,
    negotiationNumber: null,
  });

  if (!input.isClient) {
    return blocked("Only the project client can initiate a negotiation.");
  }

  if (input.milestoneStatus !== MilestoneStatus.REVISION_LIMIT_REACHED) {
    return blocked(
      "Negotiation is available after revisions are exhausted."
    );
  }

  if (
    input.latestSubmissionStatus !==
    SubmissionStatus.REJECTED
  ) {
    return blocked(
      "The latest submission must be rejected before negotiating."
    );
  }

  if (input.hasPendingNegotiation) {
    return blocked(
      "A negotiation is already pending for this milestone."
    );
  }

  const latestNumber =
    input.latestNegotiationNumber ?? 0;

  if (
    latestNumber >=
    MAX_NEGOTIATIONS_PER_MILESTONE
  ) {
    return blocked("Maximum negotiation limit reached.");
  }

  return {
    eligible: true,
    reason: null,
    maxNegotiations: MAX_NEGOTIATIONS_PER_MILESTONE,
    negotiationNumber: latestNumber + 1,
  };
}
