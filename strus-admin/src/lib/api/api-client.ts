import axios from "axios";
import type { InternalAxiosRequestConfig } from "axios";

import { env } from "../config/env";
import { sessionEvents } from "../auth/session-events";
import type { TokenManager } from "../auth/token-manager";
import { tokenManager } from "../auth/token-manager";
import { normalizeApiError } from "./api-error";
import type { ApiSuccess } from "./api-error";

export interface AdminApiClient {
  get<T>(url: string): Promise<ApiSuccess<T>>;
  post<T>(url: string, body?: unknown): Promise<ApiSuccess<T>>;
  delete<T>(url: string): Promise<ApiSuccess<T>>;
}

export interface ApiClientOptions {
  baseURL: string;
  tokens: TokenManager;
  onSessionExpired?: () => void;
}

type RetryableRequest = InternalAxiosRequestConfig & {
  _retry?: boolean;
};

const AUTH_ENDPOINTS = [
  "/auth/login",
  "/auth/refresh-token",
  "/auth/google",
];

function isAuthEndpoint(url: string | undefined): boolean {
  return AUTH_ENDPOINTS.some((endpoint) => url?.includes(endpoint));
}

function clearExpiredSession(
  tokens: TokenManager,
  onSessionExpired?: () => void
): void {
  tokens.clearTokens();
  onSessionExpired?.();
  sessionEvents.emitExpired();
}

export function createApiClient({
  baseURL,
  tokens,
  onSessionExpired,
}: ApiClientOptions): AdminApiClient {
  const instance = axios.create({
    baseURL,
    headers: {
      "Content-Type": "application/json",
    },
  });

  let refreshPromise: Promise<string> | null = null;

  const refreshAccessToken = (): Promise<string> => {
    if (refreshPromise) {
      return refreshPromise;
    }

    const pending = (async () => {
      const refreshToken = tokens.getRefreshToken();

      if (!refreshToken) {
        throw {
          code: "SESSION_REVOKED",
          message: "No refresh token available.",
          status: 401,
        };
      }

      const response = await axios.post<{
        data: {
          accessToken: string;
          refreshToken: string;
        };
      }>(`${baseURL}/auth/refresh-token`, { refreshToken });

      const nextTokens = response.data.data;

      tokens.setTokens(
        nextTokens.accessToken,
        nextTokens.refreshToken
      );

      return nextTokens.accessToken;
    })();

    refreshPromise = pending.finally(() => {
      refreshPromise = null;
    });

    return refreshPromise;
  };

  instance.interceptors.request.use(
    (config) => {
      const token = tokens.getAccessToken();

      if (token && config.headers) {
        config.headers.Authorization = `Bearer ${token}`;
      }

      return config;
    },
    (error) => Promise.reject(error)
  );

  instance.interceptors.response.use(
    (response) => response.data,
    async (error) => {
      if (!axios.isAxiosError(error)) {
        return Promise.reject(normalizeApiError(error));
      }

      const request = error.config as RetryableRequest | undefined;
      const failure = normalizeApiError(error);
      const status = error.response?.status;
      const isUnauthorized = status === 401;
      const isExplicitlyRevoked =
        failure.code === "SESSION_REVOKED" ||
        failure.code === "INVALID_CREDENTIALS" ||
        failure.code === "PASSWORD_NOT_SET";

      if (
        isUnauthorized &&
        !isAuthEndpoint(request?.url) &&
        !isExplicitlyRevoked &&
        request &&
        !request._retry
      ) {
        request._retry = true;

        try {
          const accessToken = await refreshAccessToken();

          request.headers.Authorization = `Bearer ${accessToken}`;

          return instance(request);
        } catch (refreshError) {
          clearExpiredSession(tokens, onSessionExpired);
          return Promise.reject(normalizeApiError(refreshError));
        }
      }

      if (isUnauthorized && !isAuthEndpoint(request?.url)) {
        clearExpiredSession(tokens, onSessionExpired);
      }

      return Promise.reject(failure);
    }
  );

  return {
    get: <T>(url: string) =>
      instance.get<unknown, ApiSuccess<T>>(url),
    post: <T>(url: string, body?: unknown) =>
      instance.post<unknown, ApiSuccess<T>>(url, body),
    delete: <T>(url: string) =>
      instance.delete<unknown, ApiSuccess<T>>(url),
  };
}

let cachedApiClient: AdminApiClient | null = null;

function getApiClient(): AdminApiClient {
  if (!cachedApiClient) {
    cachedApiClient = createApiClient({
      baseURL: env.apiBaseUrl,
      tokens: tokenManager,
    });
  }

  return cachedApiClient;
}

/**
 * Lazily constructed client. The real instance is created on first method
 * access so importing this module does not require a resolved environment
 * (the Node test runner has no `import.meta.env`). In a Vite build the
 * environment is resolved on the first API call and fails clearly if
 * `VITE_API_BASE_URL` is missing or invalid.
 */
export const apiClient: AdminApiClient = new Proxy(
  {} as AdminApiClient,
  {
    get(_target, property) {
      const client = getApiClient();
      const value = (
        client as unknown as Record<string | symbol, unknown>
      )[property];

      return typeof value === "function"
        ? value.bind(client)
        : value;
    },
  }
);
