import type { AdminApiClient } from "../../../../lib/api/api-client";
import { apiClient } from "../../../../lib/api/api-client";
import type {
  AdminUserDetail,
  AdminUserListQuery,
  AdminUserListResponse,
} from "../types/admin-user.types";

export interface AdminUsersApi {
  list(
    query: AdminUserListQuery
  ): Promise<AdminUserListResponse>;
  get(userId: string): Promise<AdminUserDetail>;
  suspend(
    userId: string,
    reason: string
  ): Promise<AdminUserDetail>;
  reactivate(
    userId: string,
    reason: string
  ): Promise<AdminUserDetail>;
}

function buildListUrl(query: AdminUserListQuery): string {
  const params = new URLSearchParams();

  if (query.q) {
    params.set("q", query.q);
  }

  if (query.status) {
    params.set("status", query.status);
  }

  if (query.cursor) {
    params.set("cursor", query.cursor);
  }

  if (query.limit) {
    params.set("limit", String(query.limit));
  }

  const suffix = params.toString();

  return suffix
    ? `/admin/users?${suffix}`
    : "/admin/users";
}

export function createAdminUsersApi(
  client: AdminApiClient
): AdminUsersApi {
  return {
    async list(query) {
      const response = await client.get<AdminUserListResponse>(
        buildListUrl(query)
      );

      return response.data;
    },

    async get(userId) {
      const response = await client.get<AdminUserDetail>(
        `/admin/users/${encodeURIComponent(userId)}`
      );

      return response.data;
    },

    async suspend(userId, reason) {
      const response = await client.post<AdminUserDetail>(
        `/admin/users/${encodeURIComponent(userId)}/suspend`,
        { reason }
      );

      return response.data;
    },

    async reactivate(userId, reason) {
      const response = await client.post<AdminUserDetail>(
        `/admin/users/${encodeURIComponent(userId)}/reactivate`,
        { reason }
      );

      return response.data;
    },
  };
}

export const adminUsersApi = createAdminUsersApi(apiClient);
