import { AgreementInvitationStatus } from "../../../generated/prisma/enums.js";

export function buildPendingInvitationClaimWhere(id: string) {
  return {
    id,
    invitationStatus: AgreementInvitationStatus.PENDING,
  };
}
