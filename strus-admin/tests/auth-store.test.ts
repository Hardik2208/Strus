import test from "node:test";
import assert from "node:assert/strict";

import { createAdminAuthStore } from "../src/features/auth/store/admin-auth.store";
import type { AdminAuthService } from "../src/features/auth/services/admin-auth.service";
import type { TokenManager } from "../src/lib/auth/token-manager";
import {
  createMemoryStorage,
  createTokenManager,
} from "../src/lib/auth/token-manager";
import type { AuthenticatedAdmin } from "../src/features/auth/types/admin-auth.types";

const authenticated: AuthenticatedAdmin = {
  user: {
    id: "user_1",
    sessionId: "session_1",
    deviceId: "device_1",
    email: "admin@strus.example",
    profileCompleted: true,
  },
  admin: {
    id: "admin_1",
    userId: "user_1",
    role: "PLATFORM_ADMIN",
    status: "ACTIVE",
    isPrimaryOwner: false,
    createdAt: "2026-01-01T00:00:00.000Z",
    user: { id: "user_1", email: "admin@strus.example" },
  },
};

interface Harness {
  store: ReturnType<typeof createAdminAuthStore>;
  tokens: TokenManager;
  state: {
    restoreResult: AuthenticatedAdmin | null;
    restoreError: unknown;
    loginError: unknown;
    logoutError: unknown;
    restore: number;
    login: number;
    logout: number;
  };
}

function createHarness(): Harness {
  const tokens = createTokenManager(createMemoryStorage());
  const state: Harness["state"] = {
    restoreResult: authenticated,
    restoreError: null,
    loginError: null,
    logoutError: null,
    restore: 0,
    login: 0,
    logout: 0,
  };

  const service: AdminAuthService = {
    async login() {
      state.login += 1;

      if (state.loginError) {
        throw state.loginError;
      }

      return authenticated;
    },
    async restore() {
      state.restore += 1;

      if (state.restoreError) {
        throw state.restoreError;
      }

      return state.restoreResult;
    },
    async logout() {
      state.logout += 1;

      if (state.logoutError) {
        throw state.logoutError;
      }
    },
  };

  return {
    store: createAdminAuthStore({ service, tokens }),
    tokens,
    state,
  };
}

test("administrator context starts empty and loading", () => {
  const harness = createHarness();
  const state = harness.store.getState();

  assert.equal(state.status, "loading");
  assert.equal(state.user, null);
  assert.equal(state.admin, null);
  assert.equal(state.error, null);
});

test("initialize without a stored token becomes anonymous without an API call", async () => {
  const harness = createHarness();

  await harness.store.getState().initialize();

  assert.equal(harness.store.getState().status, "anonymous");
  assert.equal(harness.state.restore, 0);
});

test("initialize restores a backend-verified administrator", async () => {
  const harness = createHarness();
  harness.tokens.setTokens("access-1", "refresh-1");

  await harness.store.getState().initialize();

  const state = harness.store.getState();

  assert.equal(state.status, "authenticated");
  assert.deepEqual(state.admin, authenticated.admin);
  assert.deepEqual(state.user, authenticated.user);
  assert.equal(state.error, null);
});

test("a forbidden access check clears tokens and administrator context", async () => {
  const harness = createHarness();
  harness.tokens.setTokens("access-1", "refresh-1");
  harness.state.restoreError = {
    status: 403,
    code: "PLATFORM_ACCESS_DENIED",
    message: "Denied",
  };

  await harness.store.getState().initialize();

  const state = harness.store.getState();

  assert.equal(state.status, "forbidden");
  assert.equal(state.admin, null);
  assert.equal(state.user, null);
  assert.match(state.error ?? "", /active platform administrator/);
  assert.equal(harness.tokens.getAccessToken(), null);
  assert.equal(harness.tokens.getRefreshToken(), null);
});

test("a suspended or revoked administrator cannot stay signed in", async () => {
  const harness = createHarness();
  harness.tokens.setTokens("access-1", "refresh-1");
  harness.state.restoreError = {
    status: 403,
    code: "PLATFORM_ACCESS_DENIED",
    message: "Administrator is suspended",
  };

  await harness.store.getState().initialize();

  assert.equal(harness.store.getState().status, "forbidden");
  assert.equal(harness.tokens.getAccessToken(), null);
});

test("an inactive or deleted user is denied without admin context", async () => {
  const harness = createHarness();
  harness.tokens.setTokens("access-1", "refresh-1");
  harness.state.restoreError = {
    status: 403,
    code: "FORBIDDEN",
    message: "Account is inactive",
  };

  await harness.store.getState().initialize();

  assert.equal(harness.store.getState().status, "forbidden");
  assert.equal(harness.store.getState().admin, null);
  assert.equal(harness.tokens.getAccessToken(), null);
});

test("an expired session becomes expired and clears tokens", async () => {
  const harness = createHarness();
  harness.tokens.setTokens("access-1", "refresh-1");
  harness.state.restoreError = {
    status: 401,
    code: "SESSION_EXPIRED",
    message: "Expired",
  };

  await harness.store.getState().initialize();

  assert.equal(harness.store.getState().status, "expired");
  assert.equal(harness.tokens.getAccessToken(), null);
});

test("a network failure is retryable and never leaves admin context", async () => {
  const harness = createHarness();
  harness.tokens.setTokens("access-1", "refresh-1");
  harness.state.restoreError = {
    code: "NETWORK_ERROR",
    message: "Offline",
  };

  await harness.store.getState().initialize();

  const state = harness.store.getState();

  assert.equal(state.status, "error");
  assert.equal(state.admin, null);
  assert.equal(state.user, null);
  assert.match(state.error ?? "", /Unable to reach/);
  assert.equal(harness.tokens.getAccessToken(), null);
});

test("initialize is idempotent after success", async () => {
  const harness = createHarness();
  harness.tokens.setTokens("access-1", "refresh-1");

  await harness.store.getState().initialize();
  await harness.store.getState().initialize();

  assert.equal(harness.state.restore, 1);
});

test("concurrent initialize calls share one access check", async () => {
  const harness = createHarness();
  harness.tokens.setTokens("access-1", "refresh-1");

  let resolveRestore!: (value: AuthenticatedAdmin) => void;

  // The fake service is async, so returning a promise keeps the store's
  // single restore call pending until both initialize callers are attached.
  harness.state.restoreResult = new Promise<AuthenticatedAdmin>(
    (resolve) => {
      resolveRestore = resolve;
    }
  ) as unknown as AuthenticatedAdmin;

  const first = harness.store.getState().initialize();
  const second = harness.store.getState().initialize();

  resolveRestore(authenticated);
  await Promise.all([first, second]);

  assert.equal(harness.state.restore, 1);
  assert.equal(harness.store.getState().status, "authenticated");
});

test("retry re-runs the access check after a transient failure", async () => {
  const harness = createHarness();
  harness.tokens.setTokens("access-1", "refresh-1");
  harness.state.restoreError = {
    code: "NETWORK_ERROR",
    message: "Offline",
  };

  await harness.store.getState().initialize();
  assert.equal(harness.store.getState().status, "error");

  // A transient failure clears local credentials, so retry only succeeds
  // once a session is available again.
  harness.tokens.setTokens("access-2", "refresh-2");
  harness.state.restoreError = null;
  await harness.store.getState().retry();

  assert.equal(harness.store.getState().status, "authenticated");
  assert.equal(harness.state.restore, 2);
});

test("retry without any stored session falls back to anonymous", async () => {
  const harness = createHarness();
  harness.tokens.setTokens("access-1", "refresh-1");
  harness.state.restoreError = {
    code: "NETWORK_ERROR",
    message: "Offline",
  };

  await harness.store.getState().initialize();
  await harness.store.getState().retry();

  assert.equal(harness.store.getState().status, "anonymous");
  assert.equal(harness.state.restore, 1);
});

test("successful login stores only backend-verified administrator state", async () => {
  const harness = createHarness();

  await harness.store.getState().login({
    email: "admin@strus.example",
    password: "secret",
  });

  const state = harness.store.getState();

  assert.equal(state.status, "authenticated");
  assert.deepEqual(state.admin, authenticated.admin);
});

test("a denied login ends in forbidden state and throws", async () => {
  const harness = createHarness();
  harness.state.loginError = {
    status: 403,
    code: "PLATFORM_ACCESS_DENIED",
    message: "Denied",
  };

  await assert.rejects(
    harness.store.getState().login({
      email: "user@strus.example",
      password: "secret",
    })
  );

  assert.equal(harness.store.getState().status, "forbidden");
  assert.equal(harness.store.getState().admin, null);
  assert.equal(harness.tokens.getAccessToken(), null);
});

test("ordinary-user denial does not create an authenticated admin shell", async () => {
  const harness = createHarness();
  harness.state.loginError = {
    status: 403,
    code: "FORBIDDEN",
    message: "Not an administrator",
  };

  await assert.rejects(
    harness.store.getState().login({
      email: "user@strus.example",
      password: "secret",
    })
  );

  assert.equal(harness.store.getState().status, "forbidden");
  assert.equal(harness.store.getState().user, null);
  assert.equal(harness.store.getState().admin, null);
});

test("invalid credentials stay on the login screen", async () => {
  const harness = createHarness();
  harness.state.loginError = {
    status: 401,
    code: "INVALID_CREDENTIALS",
    message: "Invalid credentials",
  };

  await assert.rejects(
    harness.store.getState().login({
      email: "admin@strus.example",
      password: "wrong",
    })
  );

  const state = harness.store.getState();

  assert.equal(state.status, "anonymous");
  assert.equal(state.admin, null);
  assert.match(state.error ?? "", /email or password/);
});

test("a failed login never retains administrator context", async () => {
  const harness = createHarness();

  await harness.store.getState().login({
    email: "admin@strus.example",
    password: "secret",
  });
  assert.equal(harness.store.getState().status, "authenticated");

  harness.state.loginError = {
    status: 401,
    code: "INVALID_CREDENTIALS",
    message: "Invalid credentials",
  };

  await assert.rejects(
    harness.store.getState().login({
      email: "admin@strus.example",
      password: "wrong",
    })
  );

  assert.equal(harness.store.getState().admin, null);
  assert.equal(harness.store.getState().user, null);
});

test("logout clears local credentials even when revocation fails", async () => {
  const harness = createHarness();
  harness.tokens.setTokens("access-1", "refresh-1");
  await harness.store.getState().initialize();
  harness.state.logoutError = new Error("network down");

  await harness.store.getState().logout();

  const state = harness.store.getState();

  assert.equal(harness.state.logout, 1);
  assert.equal(state.status, "anonymous");
  assert.equal(state.user, null);
  assert.equal(state.admin, null);
  assert.equal(harness.tokens.getAccessToken(), null);
});

test("session expiry marks the store expired and wipes credentials", async () => {
  const harness = createHarness();
  harness.tokens.setTokens("access-1", "refresh-1");
  await harness.store.getState().initialize();

  harness.store.getState().markSessionExpired();

  assert.equal(harness.store.getState().status, "expired");
  assert.equal(harness.store.getState().admin, null);
  assert.equal(harness.tokens.getAccessToken(), null);
  assert.equal(harness.tokens.getRefreshToken(), null);
});
