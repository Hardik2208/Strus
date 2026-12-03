import type { AdminApiClient } from "../../../lib/api/api-client";
import type {
  AuthSession,
  AuthenticatedUser,
  DeviceInformation,
  LoginCredentials,
} from "../types/admin-auth.types";

export interface AdminAuthApi {
  login(
    credentials: LoginCredentials,
    device: DeviceInformation
  ): Promise<AuthSession>;
  getMe(): Promise<AuthenticatedUser>;
  logout(refreshToken: string): Promise<void>;
}

export function createAdminAuthApi(
  client: AdminApiClient
): AdminAuthApi {
  return {
    async login(credentials, device) {
      const response = await client.post<AuthSession>(
        "/auth/login",
        {
          ...credentials,
          ...device,
        }
      );

      return response.data;
    },

    async getMe() {
      const response =
        await client.get<AuthenticatedUser>("/auth/me");

      return response.data;
    },

    async logout(refreshToken) {
      await client.post<null>("/auth/logout", {
        refreshToken,
      });
    },
  };
}
