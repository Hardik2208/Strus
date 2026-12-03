import { ActionDecision } from "../../../generated/prisma/enums.js";

export interface NegotiationContinuationDecision {
  userId: string;
  decision: ActionDecision | null;
}

export interface NegotiationContinuationOutcome {
  shouldContinue: boolean;
  shouldTerminate: boolean;
}

/**
 * Both participants must respond before the generic ActionRequest is marked
 * COMPLETED. A single TERMINATE vote ends the engagement; only unanimous
 * CONTINUE resumes the milestone under the accepted settlement.
 */
export function interpretNegotiationContinuation(
  decisions: NegotiationContinuationDecision[]
): NegotiationContinuationOutcome {
  const values = decisions.map((participant) => participant.decision);

  const shouldTerminate = values.includes(ActionDecision.TERMINATE);
  const shouldContinue =
    !shouldTerminate &&
    decisions.length === 2 &&
    values.every((value) => value === ActionDecision.CONTINUE);

  return { shouldContinue, shouldTerminate };
}
