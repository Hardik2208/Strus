export interface NegotiationPartyContext {
  projectCreatedById: string;
  assignedProfessionalId: string;
}

/**
 * Negotiations are private to the project client and the professional assigned
 * to the milestone. This mirrors the party rule already enforced by negotiation
 * writes and action-request participant creation.
 */
export function isNegotiationParty(
  userId: string,
  context: NegotiationPartyContext
): boolean {
  return (
    userId === context.projectCreatedById ||
    userId === context.assignedProfessionalId
  );
}
