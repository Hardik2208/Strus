import type {
  ActionParticipantStatus,
  ActionRequestStatus,
  ActionDecision,
  NegotiationStatus,
  PartyResponseStatus,
  SettlementProposal,
} from "../../../generated/prisma/enums.js";

// ==================================================
// Negotiation Response
// ==================================================

export interface NegotiationResponse {

  id: string;

  projectId: string;

  milestoneId: string;

  negotiationNumber: number;

  initiatedById: string;

  assignedProfessionalId?: string | null;

  proposedSettlement: SettlementProposal;

  proposedPercentage: number;

  proposedAmount: string | null;

  reason: string;

  status: NegotiationStatus;

  waitingStatus: PartyResponseStatus;

  respondedAt: Date | null;

  responseDeadline: Date;

  createdAt: Date;

  updatedAt: Date;

  actionRequest?: NegotiationActionRequestResponse | null;

}

export interface NegotiationActionRequestParticipantResponse {

  userId: string;

  decision: ActionDecision | null;

  status: ActionParticipantStatus;

  respondedAt: Date | null;

}

export interface NegotiationActionRequestResponse {

  id: string;

  status: ActionRequestStatus;

  deadline: Date;

  completedAt: Date | null;

  negotiationId: string | null;

  createdAt: Date;

  participants: NegotiationActionRequestParticipantResponse[];

}

export interface CreateNegotiationResult {

  response: NegotiationResponse;

  recipientUserId: string;

}