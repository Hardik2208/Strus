import type {
  ActionRequest,
  ActionRequestParticipant,
  Negotiation,
} from "../../../generated/prisma/client.js";

import type {
  NegotiationResponse,
} from "../interfaces/negotiation-response.interface.js";

type NegotiationWithActionRequest = Negotiation & {
  milestone?: {
    agreementParticipant?: {
      userId: string;
    } | null;
  } | null;
  actionRequest?:
    | (ActionRequest & {
        participants?: ActionRequestParticipant[];
      })
    | null;
};

export class NegotiationMapper {

  // ==================================================
  // Negotiation Response
  // ==================================================

  static toNegotiationResponse(
    negotiation: NegotiationWithActionRequest
  ): NegotiationResponse {

    return {

      id:
        negotiation.id,

      projectId:
        negotiation.projectId,

      milestoneId:
        negotiation.milestoneId,

      negotiationNumber:
        negotiation.negotiationNumber,

      initiatedById:
        negotiation.initiatedById,

      assignedProfessionalId:
        negotiation.milestone
          ?.agreementParticipant?.userId ?? null,

      proposedSettlement:
        negotiation.proposedSettlement,

      proposedPercentage:
        negotiation.proposedPercentage,

      proposedAmount:
        negotiation.proposedAmount
          ? negotiation.proposedAmount.toString()
          : null,

      reason:
        negotiation.reason,

      status:
        negotiation.status,

      waitingStatus:
        negotiation.waitingStatus,

      respondedAt:
        negotiation.respondedAt,

      responseDeadline:
        negotiation.responseDeadline,

      createdAt:
        negotiation.createdAt,

      updatedAt:
        negotiation.updatedAt,

      actionRequest:
        negotiation.actionRequest
          ? {
              id:
                negotiation.actionRequest.id,

              status:
                negotiation.actionRequest.status,

              deadline:
                negotiation.actionRequest.deadline,

              completedAt:
                negotiation.actionRequest.completedAt,

              negotiationId:
                negotiation.actionRequest.negotiationId,

              createdAt:
                negotiation.actionRequest.createdAt,

              participants:
                (
                  negotiation.actionRequest
                    .participants ?? []
                ).map((participant) => ({
                  userId:
                    participant.userId,

                  decision:
                    participant.decision,

                  status:
                    participant.status,

                  respondedAt:
                    participant.respondedAt,

                })),

            }
          : null,

    };

  }

  // ==================================================
  // Negotiation Response List
  // ==================================================

  static toNegotiationResponseList(
    negotiations: Negotiation[]
  ): NegotiationResponse[] {

    return negotiations.map(
      negotiation =>
        this.toNegotiationResponse(
          negotiation
        )
    );

  }

}