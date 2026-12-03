import test from "node:test";
import assert from "node:assert/strict";

import { createAdminAuthService } from "../src/features/auth/services/admin-auth.service";
import type { AdminAuthApi } from "../src/features/auth/api/admin-auth.api";
import type { PlatformAdminApi } from "../src/features/admin/api/platform-admin.api";
import type { TokenManager } from "../src/lib/auth/token-manager";
import {
  createMemoryStorage,
  createTokenManager,
} from "../src/lib/auth/token-manager";
import type {
  AuthSession,
  AuthenticatedUser,
  DeviceInformation,
} from "../src/features/auth/types/admin-auth.types";
import type { PlatformAdminMe } from "../src/features/admin/types/platform-admin.types";

const session: AuthSession = {
  accessToken: "access-1",
  refreshToken: "refresh-1",
  expiresIn: 900,
  profileCompleted: true,
};

const authenticatedUser: AuthenticatedUser = {
  id: "user_1",
  sessionId: "session_1",
  deviceId: "device_1",
  email: "admin@strus.example",
  profileCompleted: true,
};

const platformAdmin: PlatformAdminMe = {
  id: "admin_1",
  userId: "user_1",
  role: "PLATFORM_ADMIN",
  status: "ACTIVE",
  isPrimaryOwner: false,
  createdAt: "2026-01-01T00:00:00.000Z",
  user: { id: "user_1", email: "admin@strus.example" },
};

const device: DeviceInformation = {
  deviceIdentifier: "device-1",
  deviceName: "Test browser",
  platform: "MACOS",
  browser: "Test",
  operatingSystem: "macOS",
};

interface Harness {
  service: ReturnType<typeof createAdminAuthService>;
  tokens: TokenManager;
  calls: {
    login: number;
    getMe: number;
    adminMe: number;
    logout: number;
    logoutToken: string | null;
  };
  setAdminMeError: (error: unknown) => void;
  setLogoutError: (error: unknown) => void;
}

function createHarness(): Harness {
  const tokens = createTokenManager(createMemoryStorage());
  const calls = {
    login: 0,
    getMe: 0,
    adminMe: 0,
    logout: 0,
    logoutToken: null as string | null,
  };
  let adminMeError: unknown = null;
  let logoutError: unknown = null;

  const authApi: AdminAuthApi = {
    async login() {
      calls.login += 1;

      return session;
    },
    async getMe() {
      calls.getMe += 1;

      return authenticatedUser;
    },
    async logout(refreshToken) {
      calls.logout += 1;
      calls.logoutToken = refreshToken;

      if (logoutError) {
        throw logoutError;
      }
    },
  };

  const adminApi: PlatformAdminApi = {
    async getMe() {
      calls.adminMe += 1;

      if (adminMeError) {
        throw adminMeError;
      }

      return platformAdmin;
    },
  };

  return {
    service: createAdminAuthService({
      authApi,
      adminApi,
      tokens,
      getDeviceInformation: () => device,
    }),
    tokens,
    calls,
    setAdminMeError: (error) => {
      adminMeError = error;
    },
    setLogoutError: (error) => {
      logoutError = error;
    },
  };
}

test("login persists tokens and resolves the verified administrator", async () => {
  const harness = createHarness();

  const result = await harness.service.login({
    email: "admin@strus.example",
    password: "secret",
  });

  assert.deepEqual(result, {
    user: authenticatedUser,
    admin: platformAdmin,
  });
  assert.equal(harness.tokens.getAccessToken(), "access-1");
  assert.equal(harness.tokens.getRefreshToken(), "refresh-1");
  assert.equal(harness.calls.login, 1);
  assert.equal(harness.calls.getMe, 1);
  assert.equal(harness.calls.adminMe, 1);
});

test("a failed /admin/me during login clears all tokens", async () => {
  const harness = createHarness();
  harness.setAdminMeError({
    status: 403,
    code: "PLATFORM_ACCESS_DENIED",
    message: "Denied",
  });

  await assert.rejects(
    harness.service.login({
      email: "admin@strus.example",
      password: "secret",
    })
  );

  assert.equal(harness.tokens.getAccessToken(), null);
  assert.equal(harness.tokens.getRefreshToken(), null);
});

test("restore returns null without calling the API when no token exists", async () => {
  const harness = createHarness();

  assert.equal(await harness.service.restore(), null);
  assert.equal(harness.calls.getMe, 0);
  assert.equal(harness.calls.adminMe, 0);
});

test("restore re-verifies identity and administrator access", async () => {
  const harness = createHarness();
  harness.tokens.setTokens("access-1", "refresh-1");

  assert.deepEqual(await harness.service.restore(), {
    user: authenticatedUser,
    admin: platformAdmin,
  });
  assert.equal(harness.calls.getMe, 1);
  assert.equal(harness.calls.adminMe, 1);
});

test("restore clears nothing on success", async () => {
  const harness = createHarness();
  harness.tokens.setTokens("access-1", "refresh-1");

  await harness.service.restore();

  assert.equal(harness.tokens.getAccessToken(), "access-1");
});

test("logout revokes the refresh token and clears local tokens", async () => {
  const harness = createHarness();
  harness.tokens.setTokens("access-1", "refresh-1");

  await harness.service.logout();

  assert.equal(harness.calls.logout, 1);
  assert.equal(harness.calls.logoutToken, "refresh-1");
  assert.equal(harness.tokens.getAccessToken(), null);
  assert.equal(harness.tokens.getRefreshToken(), null);
});

test("logout clears local tokens even when revocation fails", async () => {
  const harness = createHarness();
  harness.tokens.setTokens("access-1", "refresh-1");
  harness.setLogoutError(new Error("network down"));

  await assert.rejects(harness.service.logout());

  assert.equal(harness.tokens.getAccessToken(), null);
  assert.equal(harness.tokens.getRefreshToken(), null);
});

test("logout without a refresh token still clears local state", async () => {
  const harness = createHarness();
  harness.tokens.setTokens("access-1", "");

  await harness.service.logout();

  assert.equal(harness.calls.logout, 0);
  assert.equal(harness.tokens.getAccessToken(), null);
});
