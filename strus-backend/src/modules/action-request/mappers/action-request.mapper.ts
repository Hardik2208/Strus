import type {
  ActionRequest,
  ActionRequestParticipant,
} from "../../../generated/prisma/client.js";

import type {
  ActionRequestResponse,
} from "../types/action-request.types.js";

type ActionRequestWithParticipants =
  ActionRequest & {
    participants: ActionRequestParticipant[];
  };

export class ActionRequestMapper {

  // ==================================================
  // Public Action Request Response
  // ==================================================

  static toActionRequestResponse(
    actionRequest: ActionRequestWithParticipants
  ): ActionRequestResponse {

    return {

      id:
        actionRequest.id,

      type:
        actionRequest.type,

      status:
        actionRequest.status,

      deadline:
        actionRequest.deadline,

      completedAt:
        actionRequest.completedAt,

      negotiationId:
        actionRequest.negotiationId,

      disputeResultId:
        actionRequest.disputeResultId,

      createdAt:
        actionRequest.createdAt,

      updatedAt:
        actionRequest.updatedAt,

      participants:
        actionRequest.participants.map(
          (participant) => ({

            id:
              participant.id,

            userId:
              participant.userId,

            decision:
              participant.decision,

            status:
              participant.status,

            respondedAt:
              participant.respondedAt,

            createdAt:
              participant.createdAt,

          })
        ),

    };

  }

}
