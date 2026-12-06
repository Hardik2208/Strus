import type { AdminApiClient } from "../../../../lib/api/api-client";
import { apiClient } from "../../../../lib/api/api-client";
import type { AdminDashboardSnapshot } from "../types/admin-dashboard.types";

export interface AdminDashboardApi {
  get(): Promise<AdminDashboardSnapshot>;
}

export function createAdminDashboardApi(
  client: AdminApiClient
): AdminDashboardApi {
  return {
    async get() {
      const response = await client.get<AdminDashboardSnapshot>(
        "/admin/dashboard"
      );

      return response.data;
    },
  };
}

export const adminDashboardApi =
  createAdminDashboardApi(apiClient);
