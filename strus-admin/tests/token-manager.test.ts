import test from "node:test";
import assert from "node:assert/strict";

import {
  ADMIN_TOKEN_KEYS,
  createMemoryStorage,
  createTokenManager,
} from "../src/lib/auth/token-manager";
import type { TokenStorage } from "../src/lib/auth/token-manager";

function createTrackedStorage(): TokenStorage & {
  values: Map<string, string>;
} {
  const values = new Map<string, string>();

  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
    removeItem: (key) => {
      values.delete(key);
    },
  };
}

test("admin tokens use admin-specific keys", () => {
  assert.equal(
    ADMIN_TOKEN_KEYS.accessToken,
    "strus_admin_access_token"
  );
  assert.equal(
    ADMIN_TOKEN_KEYS.refreshToken,
    "strus_admin_refresh_token"
  );

  // The admin app must not share the user application's token keys.
  assert.notEqual(ADMIN_TOKEN_KEYS.accessToken, "strus_access_token");
  assert.notEqual(
    ADMIN_TOKEN_KEYS.refreshToken,
    "strus_refresh_token"
  );
});

test("stores and reads both tokens", () => {
  const storage = createTrackedStorage();
  const manager = createTokenManager(storage);

  manager.setTokens("access-1", "refresh-1");

  assert.equal(manager.getAccessToken(), "access-1");
  assert.equal(manager.getRefreshToken(), "refresh-1");
  assert.equal(
    storage.values.get(ADMIN_TOKEN_KEYS.accessToken),
    "access-1"
  );
  assert.equal(
    storage.values.get(ADMIN_TOKEN_KEYS.refreshToken),
    "refresh-1"
  );
});

test("clearing tokens removes both keys and leaves nothing else", () => {
  const storage = createTrackedStorage();
  const manager = createTokenManager(storage);

  manager.setTokens("access-1", "refresh-1");
  manager.clearTokens();

  assert.equal(manager.getAccessToken(), null);
  assert.equal(manager.getRefreshToken(), null);
  assert.equal(storage.values.size, 0);
});

test("never persists an administrator role or status", () => {
  const storage = createTrackedStorage();
  const manager = createTokenManager(storage);

  manager.setTokens("access-1", "refresh-1");

  const persistedKeys = [...storage.values.keys()].sort();

  assert.deepEqual(persistedKeys, [
    ADMIN_TOKEN_KEYS.accessToken,
    ADMIN_TOKEN_KEYS.refreshToken,
  ]);
  assert.equal(
    [...storage.values.values()].some((value) =>
      value.includes("PLATFORM_")
    ),
    false
  );
});

test("memory storage is independent between instances", () => {
  const first = createTokenManager(createMemoryStorage());
  const second = createTokenManager(createMemoryStorage());

  first.setTokens("a", "b");

  assert.equal(first.getAccessToken(), "a");
  assert.equal(second.getAccessToken(), null);
});
