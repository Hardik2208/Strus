import { apiClient } from '../../../lib/api/api-client';
import type { ApiSuccess } from '../../../lib/api/api-error';
import type {
  CreateDisputePayload,
  DisputeListResponse,
  DisputeView,
} from '../types/dispute.types';

export const resolutionService = {
  getNegotiations: (milestoneId: string) => apiClient.get<any, ApiSuccess<any>>(`/negotiation/milestones/${milestoneId}/negotiations`),
  getNegotiationEligibility: (milestoneId: string) => apiClient.get<any, ApiSuccess<any>>(`/negotiation/milestones/${milestoneId}/eligibility`),
  createNegotiation: (milestoneId: string, payload: { proposedPercentage: number; proposedAmount?: number; reason: string }) => apiClient.post(`/negotiation/milestones/${milestoneId}/negotiations`, payload),
  acceptNegotiation: (id: string) => apiClient.patch(`/negotiation/${id}/accept`),
  declineNegotiation: (id: string) => apiClient.patch(`/negotiation/${id}/decline`),
  getDisputes: (milestoneId: string) => apiClient.get<unknown, ApiSuccess<DisputeListResponse>>(`/disputes/milestones/${milestoneId}`),
  getDispute: (disputeId: string) => apiClient.get<unknown, ApiSuccess<DisputeView>>(`/disputes/${disputeId}`),
  createDispute: (milestoneId: string, payload: CreateDisputePayload) => apiClient.post<CreateDisputePayload, ApiSuccess<DisputeView>>(`/disputes/milestones/${milestoneId}`, payload),
  respondToActionRequest: (actionRequestId: string, decision: 'CONTINUE' | 'TERMINATE') => apiClient.post(`/action-requests/${actionRequestId}/respond`, { decision }),
};
