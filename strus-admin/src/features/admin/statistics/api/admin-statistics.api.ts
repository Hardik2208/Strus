import type { AdminApiClient } from "../../../../lib/api/api-client";
import { apiClient } from "../../../../lib/api/api-client";
import type { AdminStatisticsSnapshot } from "../types/admin-statistics.types";

export interface AdminStatisticsApi {
  get(): Promise<AdminStatisticsSnapshot>;
}

export function createAdminStatisticsApi(
  client: AdminApiClient
): AdminStatisticsApi {
  return {
    async get() {
      const response = await client.get<AdminStatisticsSnapshot>(
        "/admin/statistics"
      );

      return response.data;
    },
  };
}

export const adminStatisticsApi =
  createAdminStatisticsApi(apiClient);
