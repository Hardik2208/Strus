export interface TokenStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface TokenManager {
  getAccessToken(): string | null;
  getRefreshToken(): string | null;
  setTokens(accessToken: string, refreshToken: string): void;
  clearTokens(): void;
}

/**
 * Admin tokens use their own keys. The admin application is deployed on a
 * separate origin, and distinct keys prevent accidental reuse if both
 * applications are ever served from the same origin during local testing.
 */
export const ADMIN_TOKEN_KEYS = {
  accessToken: "strus_admin_access_token",
  refreshToken: "strus_admin_refresh_token",
} as const;

export function createMemoryStorage(): TokenStorage {
  const values = new Map<string, string>();

  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
    removeItem: (key) => {
      values.delete(key);
    },
  };
}

function resolveDefaultStorage(): TokenStorage {
  if (typeof window === "undefined") {
    return createMemoryStorage();
  }

  try {
    return window.sessionStorage;
  } catch {
    // Storage can be unavailable in hardened or private browser contexts.
    return createMemoryStorage();
  }
}

export function createTokenManager(
  storage: TokenStorage = resolveDefaultStorage()
): TokenManager {
  return {
    getAccessToken: () =>
      storage.getItem(ADMIN_TOKEN_KEYS.accessToken),
    getRefreshToken: () =>
      storage.getItem(ADMIN_TOKEN_KEYS.refreshToken),
    setTokens: (accessToken, refreshToken) => {
      storage.setItem(ADMIN_TOKEN_KEYS.accessToken, accessToken);
      storage.setItem(ADMIN_TOKEN_KEYS.refreshToken, refreshToken);
    },
    clearTokens: () => {
      storage.removeItem(ADMIN_TOKEN_KEYS.accessToken);
      storage.removeItem(ADMIN_TOKEN_KEYS.refreshToken);
    },
  };
}

export const tokenManager = createTokenManager();
