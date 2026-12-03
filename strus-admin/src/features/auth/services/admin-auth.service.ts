import { getDeviceInformation } from "../../../lib/device/device-info";
import type { TokenManager } from "../../../lib/auth/token-manager";
import { tokenManager } from "../../../lib/auth/token-manager";
import { apiClient } from "../../../lib/api/api-client";
import {
  createAdminAuthApi,
  type AdminAuthApi,
} from "../api/admin-auth.api";
import {
  createPlatformAdminApi,
  type PlatformAdminApi,
} from "../../admin/api/platform-admin.api";
import type {
  AuthenticatedAdmin,
  DeviceInformation,
  LoginCredentials,
} from "../types/admin-auth.types";

export interface AdminAuthService {
  login(
    credentials: LoginCredentials
  ): Promise<AuthenticatedAdmin>;
  restore(): Promise<AuthenticatedAdmin | null>;
  logout(): Promise<void>;
}

export interface AdminAuthServiceDependencies {
  authApi: AdminAuthApi;
  adminApi: PlatformAdminApi;
  tokens: TokenManager;
  getDeviceInformation: () => DeviceInformation;
}

export function createAdminAuthService(
  dependencies: AdminAuthServiceDependencies
): AdminAuthService {
  const {
    authApi,
    adminApi,
    tokens,
    getDeviceInformation: readDeviceInformation,
  } = dependencies;

  return {
    async login(credentials) {
      const device = readDeviceInformation();

      try {
        const session = await authApi.login(
          credentials,
          device
        );

        tokens.setTokens(
          session.accessToken,
          session.refreshToken
        );

        const user = await authApi.getMe();
        const admin = await adminApi.getMe();

        return { user, admin };
      } catch (error) {
        // A failed /auth/me or /admin/me must never leave tokens behind.
        // That would keep a denied account in an ambiguous half-signed-in
        // state and would let a later page load retry with the same token.
        tokens.clearTokens();
        throw error;
      }
    },

    async restore() {
      if (!tokens.getAccessToken()) {
        return null;
      }

      const user = await authApi.getMe();
      const admin = await adminApi.getMe();

      return { user, admin };
    },

    async logout() {
      const refreshToken = tokens.getRefreshToken();

      try {
        if (refreshToken) {
          await authApi.logout(refreshToken);
        }
      } finally {
        tokens.clearTokens();
      }
    },
  };
}

export const adminAuthService = createAdminAuthService({
  authApi: createAdminAuthApi(apiClient),
  adminApi: createPlatformAdminApi(apiClient),
  tokens: tokenManager,
  getDeviceInformation,
});
