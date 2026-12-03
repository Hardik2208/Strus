import type { AdminApiClient } from "../../../lib/api/api-client";
import type { PlatformAdminMe } from "../types/platform-admin.types";

export interface PlatformAdminApi {
  getMe(): Promise<PlatformAdminMe>;
}

export function createPlatformAdminApi(
  client: AdminApiClient
): PlatformAdminApi {
  return {
    async getMe() {
      const response =
        await client.get<PlatformAdminMe>("/admin/me");

      return response.data;
    },
  };
}
