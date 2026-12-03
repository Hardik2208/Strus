import axios, { AxiosError } from "axios";
import type { InternalAxiosRequestConfig } from "axios";
import { env } from "../config/env";
import { tokenManager } from "../auth/token-manager";
import { socketManager } from "../../core/realtime/socket-manager";
import { useAuthStore } from "../../features/auth/store/auth.store";
import { mapAuthError } from "./api-error";
import type { ApiFailure } from "./api-error";

export type NormalizedApiError = ApiFailure & {
  response: {
    status?: number;
    data?: unknown;
  };
};

export const apiClient = axios.create({
  baseURL: env.API_BASE_URL,
  headers: {
    "Content-Type": "application/json",
  },
});

let isRefreshing = false;

type RefreshSubscriber = {
  resolve: (token: string) => void;
  reject: (error: NormalizedApiError) => void;
};

let refreshSubscribers: RefreshSubscriber[] = [];

const subscribeTokenRefresh = (
  resolve: (token: string) => void,
  reject: (error: NormalizedApiError) => void
) => {
  refreshSubscribers.push({ resolve, reject });
};

const onRefreshed = (token: string) => {
  refreshSubscribers.forEach(({ resolve }) => resolve(token));
  refreshSubscribers = [];
};

const onRefreshFailed = (
  error: NormalizedApiError
) => {
  const subscribers = refreshSubscribers;
  refreshSubscribers = [];
  subscribers.forEach(({ reject }) => reject(error));
};

const normalizeApiError = (
  error: unknown
): NormalizedApiError => {
  const axiosError =
    error instanceof AxiosError ? error : null;

  const responseData = axiosError?.response?.data as
    | ApiFailure
    | undefined;

  const directFailure =
    typeof error === "object" && error !== null
      ? (error as Partial<NormalizedApiError>)
      : undefined;

  const code =
    responseData?.code ??
    directFailure?.code ??
    (axiosError ? "NETWORK_ERROR" : "INTERNAL_SERVER_ERROR");

  return {
    success: false,
    code,
    message:
      responseData?.message ??
      directFailure?.message ??
      mapAuthError(code),
    response: {
      status: axiosError?.response?.status,
      data: responseData,
    },
  };
};

function clearExpiredSession(): void {
  tokenManager.clearTokens();
  socketManager.disconnect();
  useAuthStore.getState().clearAuth();
}

apiClient.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    const token = tokenManager.getAccessToken();

    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`;
    }

    // Let the browser generate the multipart boundary.
    // Do not send the global application/json header with FormData.
    if (
      typeof FormData !== "undefined" &&
      config.data instanceof FormData
    ) {
      config.headers.delete("Content-Type");
    }

    return config;
  },
  (error) => Promise.reject(error)
);

apiClient.interceptors.response.use(
  (response) => response.data,

  async (error: AxiosError) => {
    const originalRequest = error.config as
      | (InternalAxiosRequestConfig & { _retry?: boolean })
      | undefined;

    const responseData = error.response?.data as
      | ApiFailure
      | undefined;

    const errorCode = responseData?.code;

    const isUnauthorized = error.response?.status === 401;

    const isAuthEndpoint =
      originalRequest?.url?.includes('/auth/login') ||
      originalRequest?.url?.includes('/auth/refresh-token') ||
      originalRequest?.url?.includes('/auth/google');

    const isExplicitlyRevoked =
      errorCode === 'SESSION_REVOKED' ||
      errorCode === 'INVALID_CREDENTIALS' ||
      errorCode === 'PASSWORD_NOT_SET';

    if (
      isUnauthorized &&
      !isAuthEndpoint &&
      !isExplicitlyRevoked &&
      originalRequest &&
      !originalRequest._retry
    ) {
      originalRequest._retry = true;

      try {
        const newAccessToken = await refreshAccessToken();

        originalRequest.headers.Authorization =
          `Bearer ${newAccessToken}`;

        return apiClient(originalRequest);
      } catch (refreshError) {
        return Promise.reject(refreshError);
      }
    }

    if (
      isUnauthorized &&
      errorCode === 'SESSION_REVOKED'
    ) {
      clearExpiredSession();
      window.location.assign('/login');
    }

    return Promise.reject(
      responseData
        ? {
            ...responseData,
            response: {
              status: error.response?.status,
              data: responseData,
            },
          }
        : normalizeApiError(error)
    );
  }
);

/**
 * Single-flight refresh shared by the 401 interceptor and the proactive
 * refresh hook. Two independent refresh requests would rotate the same token
 * concurrently and the backend replay guard would revoke the session.
 */
export const refreshAccessToken = async (): Promise<string> => {
  if (isRefreshing) {
    return new Promise((resolve, reject) => {
      subscribeTokenRefresh(resolve, reject);
    });
  }

  isRefreshing = true;

  try {
    const refreshToken = tokenManager.getRefreshToken();

    if (!refreshToken) {
      throw normalizeApiError({
        code: "SESSION_REVOKED",
        message: "No refresh token available.",
      });
    }

    const response = await axios.post(
      `${env.API_BASE_URL}/auth/refresh-token`,
      { refreshToken }
    );

    const { accessToken, refreshToken: newRefreshToken } =
      response.data.data;

    tokenManager.setTokens(accessToken, newRefreshToken);

    onRefreshed(accessToken);

    return accessToken;
  } catch (error) {
    const failure = normalizeApiError(error);

    onRefreshFailed(failure);
    clearExpiredSession();
    window.location.assign('/login');

    throw failure;
  } finally {
    isRefreshing = false;
  }
};
