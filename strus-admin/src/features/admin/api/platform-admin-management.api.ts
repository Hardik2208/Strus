import type { AdminApiClient } from "../../../lib/api/api-client";
import { apiClient } from "../../../lib/api/api-client";
import type {
  ChangePlatformAdminRoleInput,
  CreatePlatformAdminInput,
  PlatformAdminCandidate,
  PlatformAdminDetail,
  PlatformAdminListResponse,
  RegrantPlatformAdminInput,
} from "../types/platform-admin-management.types";

export interface PlatformAdminManagementApi {
  list(
    query: {
      q?: string;
      role?: string;
      status?: string;
      cursor?: string;
      limit?: number;
    }
  ): Promise<PlatformAdminListResponse>;
  lookupCandidate(email: string): Promise<{
    user: PlatformAdminCandidate;
    eligible: boolean;
    reason: string | null;
  }>;
  get(adminId: string): Promise<PlatformAdminDetail>;
  create(
    input: CreatePlatformAdminInput
  ): Promise<PlatformAdminDetail>;
  changeRole(
    adminId: string,
    input: ChangePlatformAdminRoleInput
  ): Promise<PlatformAdminDetail>;
  suspend(adminId: string, reason: string): Promise<PlatformAdminDetail>;
  restore(adminId: string, reason: string): Promise<PlatformAdminDetail>;
  revoke(adminId: string, reason: string): Promise<PlatformAdminDetail>;
  regrant(
    adminId: string,
    input: RegrantPlatformAdminInput
  ): Promise<PlatformAdminDetail>;
}

function buildListUrl(query: {
  q?: string;
  role?: string;
  status?: string;
  cursor?: string;
  limit?: number;
}): string {
  const params = new URLSearchParams();

  if (query.q) {
    params.set("q", query.q);
  }

  if (query.role) {
    params.set("role", query.role);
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

  return suffix ? `/admin/administrators?${suffix}` : "/admin/administrators";
}

export function createPlatformAdminManagementApi(
  client: AdminApiClient
): PlatformAdminManagementApi {
  return {
    async list(query) {
      const response = await client.get<PlatformAdminListResponse>(
        buildListUrl(query)
      );

      return response.data;
    },

    async lookupCandidate(email) {
      const response = await client.get<{
        user: PlatformAdminCandidate;
        eligible: boolean;
        reason: string | null;
      }>(
        `/admin/administrators/lookup?email=${encodeURIComponent(email)}`
      );

      return response.data;
    },

    async get(adminId) {
      const response = await client.get<PlatformAdminDetail>(
        `/admin/administrators/${encodeURIComponent(adminId)}`
      );

      return response.data;
    },

    async create(input) {
      const response = await client.post<PlatformAdminDetail>(
        "/admin/administrators",
        input
      );

      return response.data;
    },

    async changeRole(adminId, input) {
      const response = await client.post<PlatformAdminDetail>(
        `/admin/administrators/${encodeURIComponent(adminId)}/role`,
        input
      );

      return response.data;
    },

    async suspend(adminId, reason) {
      const response = await client.post<PlatformAdminDetail>(
        `/admin/administrators/${encodeURIComponent(adminId)}/suspend`,
        { reason }
      );

      return response.data;
    },

    async restore(adminId, reason) {
      const response = await client.post<PlatformAdminDetail>(
        `/admin/administrators/${encodeURIComponent(adminId)}/restore`,
        { reason }
      );

      return response.data;
    },

    async revoke(adminId, reason) {
      const response = await client.post<PlatformAdminDetail>(
        `/admin/administrators/${encodeURIComponent(adminId)}/revoke`,
        { reason }
      );

      return response.data;
    },

    async regrant(adminId, input) {
      const response = await client.post<PlatformAdminDetail>(
        `/admin/administrators/${encodeURIComponent(adminId)}/regrant`,
        input
      );

      return response.data;
    },
  };
}

export const platformAdminManagementApi = createPlatformAdminManagementApi(
  apiClient
);
