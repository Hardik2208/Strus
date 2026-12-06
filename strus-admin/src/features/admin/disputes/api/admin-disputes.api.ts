import type { AdminApiClient } from "../../../../lib/api/api-client";
import { apiClient } from "../../../../lib/api/api-client";
import type {
  AdminDisputeDetail,
  AdminDisputeEvidenceUrl,
  AdminDisputeListQuery,
  AdminDisputeListResponse,
} from "../types/admin-dispute.types";

export interface AdminDisputesApi {
  list(
    query: AdminDisputeListQuery
  ): Promise<AdminDisputeListResponse>;
  get(disputeId: string): Promise<AdminDisputeDetail>;
  beginReview(
    disputeId: string,
    reason: string
  ): Promise<AdminDisputeDetail>;
  getEvidenceUrl(
    disputeId: string,
    submissionId: string,
    attachmentId: string
  ): Promise<AdminDisputeEvidenceUrl>;
}

function buildListUrl(query: AdminDisputeListQuery): string {
  const params = new URLSearchParams();

  if (query.q) {
    params.set("q", query.q);
  }

  if (query.status) {
    params.set("status", query.status);
  }

  if (query.origin) {
    params.set("origin", query.origin);
  }

  if (query.cursor) {
    params.set("cursor", query.cursor);
  }

  if (query.limit) {
    params.set("limit", String(query.limit));
  }

  const suffix = params.toString();

  return suffix
    ? `/admin/disputes?${suffix}`
    : "/admin/disputes";
}

export function createAdminDisputesApi(
  client: AdminApiClient
): AdminDisputesApi {
  return {
    async list(query) {
      const response =
        await client.get<AdminDisputeListResponse>(
          buildListUrl(query)
        );

      return response.data;
    },

    async get(disputeId) {
      const response = await client.get<AdminDisputeDetail>(
        `/admin/disputes/${encodeURIComponent(disputeId)}`
      );

      return response.data;
    },

    async beginReview(disputeId, reason) {
      const response = await client.post<AdminDisputeDetail>(
        `/admin/disputes/${encodeURIComponent(
          disputeId
        )}/review`,
        { reason }
      );

      return response.data;
    },

    async getEvidenceUrl(
      disputeId,
      submissionId,
      attachmentId
    ) {
      const response =
        await client.get<AdminDisputeEvidenceUrl>(
          `/admin/disputes/${encodeURIComponent(
            disputeId
          )}/submissions/${encodeURIComponent(
            submissionId
          )}/attachments/${encodeURIComponent(
            attachmentId
          )}/url`
        );

      return response.data;
    },
  };
}

export const adminDisputesApi =
  createAdminDisputesApi(apiClient);
