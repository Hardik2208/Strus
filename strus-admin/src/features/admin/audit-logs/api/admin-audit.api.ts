import type { AdminApiClient } from "../../../../lib/api/api-client";
import { apiClient } from "../../../../lib/api/api-client";
import type {
  AdminAuditItem,
  AdminAuditListQuery,
  AdminAuditListResponse,
} from "../types/admin-audit.types";

export interface AdminAuditApi {
  list(
    query: AdminAuditListQuery
  ): Promise<AdminAuditListResponse>;
  get(auditId: string): Promise<AdminAuditItem>;
}

function buildListUrl(query: AdminAuditListQuery): string {
  const params = new URLSearchParams();

  if (query.action) {
    params.set("action", query.action);
  }

  if (query.actorType) {
    params.set("actorType", query.actorType);
  }

  if (query.source) {
    params.set("source", query.source);
  }

  if (query.actorAdminId) {
    params.set("actorAdminId", query.actorAdminId);
  }

  if (query.targetAdminId) {
    params.set("targetAdminId", query.targetAdminId);
  }

  if (query.targetUserId) {
    params.set("targetUserId", query.targetUserId);
  }

  if (query.from) {
    params.set("from", query.from);
  }

  if (query.to) {
    params.set("to", query.to);
  }

  if (query.cursor) {
    params.set("cursor", query.cursor);
  }

  if (query.limit) {
    params.set("limit", String(query.limit));
  }

  const suffix = params.toString();

  return suffix
    ? `/admin/audit-logs?${suffix}`
    : "/admin/audit-logs";
}

export function createAdminAuditApi(
  client: AdminApiClient
): AdminAuditApi {
  return {
    async list(query) {
      const response =
        await client.get<AdminAuditListResponse>(
          buildListUrl(query)
        );

      return response.data;
    },

    async get(auditId) {
      const response = await client.get<AdminAuditItem>(
        `/admin/audit-logs/${encodeURIComponent(auditId)}`
      );

      return response.data;
    },
  };
}

export const adminAuditApi = createAdminAuditApi(apiClient);
