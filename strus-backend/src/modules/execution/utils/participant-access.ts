import { AgreementInvitationStatus } from "../../../generated/prisma/enums.js";

/**
 * Pure participant-scope helpers shared by execution planning and dispute
 * creation. Backend services remain the authority for these decisions.
 */

export function isAcceptedAgreementParticipant(
  participant: { invitationStatus: AgreementInvitationStatus } | null | undefined
): boolean {
  return (
    participant?.invitationStatus ===
    AgreementInvitationStatus.ACCEPTED
  );
}

export function hasAcceptedParticipantCoverage(
  acceptedParticipantIds: readonly string[],
  plannedParticipantIds: ReadonlySet<string>
): boolean {
  return acceptedParticipantIds.every((id) =>
    plannedParticipantIds.has(id)
  );
}
