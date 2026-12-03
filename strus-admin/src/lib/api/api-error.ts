import axios from "axios";

export interface ApiSuccess<T> {
  success: true;
  message?: string;
  data: T;
}

export interface ApiFailure {
  success: false;
  message?: string;
  code?: string;
}

export interface AdminApiError {
  code: string;
  message: string;
  status?: number;
}

export const ADMIN_ERROR_CODES = {
  unauthorized: "UNAUTHORIZED",
  forbidden: "FORBIDDEN",
  invalidCredentials: "INVALID_CREDENTIALS",
  tokenExpired: "TOKEN_EXPIRED",
  sessionExpired: "SESSION_EXPIRED",
  sessionRevoked: "SESSION_REVOKED",
  rateLimited: "RATE_LIMITED",
  rateLimitExceeded: "RATE_LIMIT_EXCEEDED",
  platformAccessDenied: "PLATFORM_ACCESS_DENIED",
  accountSuspended: "ACCOUNT_SUSPENDED",
  emailNotVerified: "EMAIL_NOT_VERIFIED",
  passwordNotSet: "PASSWORD_NOT_SET",
  networkError: "NETWORK_ERROR",
} as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function normalizeApiError(error: unknown): AdminApiError {
  if (axios.isAxiosError(error)) {
    const responseData = error.response?.data;

    if (isRecord(responseData)) {
      return {
        code:
          typeof responseData.code === "string"
            ? responseData.code
            : "REQUEST_FAILED",
        message:
          typeof responseData.message === "string"
            ? responseData.message
            : "The request could not be completed.",
        status: error.response?.status,
      };
    }

    return {
      code: error.response ? "REQUEST_FAILED" : ADMIN_ERROR_CODES.networkError,
      message: error.response
        ? "The request could not be completed."
        : "Unable to reach the Strus API.",
      status: error.response?.status,
    };
  }

  if (isRecord(error)) {
    return {
      code:
        typeof error.code === "string"
          ? error.code
          : "REQUEST_FAILED",
      message:
        typeof error.message === "string"
          ? error.message
          : "The request could not be completed.",
      status:
        typeof error.status === "number"
          ? error.status
          : undefined,
    };
  }

  return {
    code: "REQUEST_FAILED",
    message: "The request could not be completed.",
  };
}

export function isForbiddenError(error: unknown): boolean {
  const normalized = normalizeApiError(error);

  return (
    normalized.status === 403 ||
    normalized.code === ADMIN_ERROR_CODES.forbidden ||
    normalized.code === ADMIN_ERROR_CODES.platformAccessDenied
  );
}

export function isSessionExpiredError(error: unknown): boolean {
  const normalized = normalizeApiError(error);

  if (
    normalized.code === ADMIN_ERROR_CODES.invalidCredentials ||
    normalized.code === ADMIN_ERROR_CODES.passwordNotSet
  ) {
    return false;
  }

  return (
    normalized.status === 401 ||
    normalized.code === ADMIN_ERROR_CODES.unauthorized ||
    normalized.code === ADMIN_ERROR_CODES.tokenExpired ||
    normalized.code === ADMIN_ERROR_CODES.sessionExpired ||
    normalized.code === ADMIN_ERROR_CODES.sessionRevoked
  );
}

export function getAdminErrorMessage(error: unknown): string {
  const normalized = normalizeApiError(error);

  switch (normalized.code) {
    case ADMIN_ERROR_CODES.invalidCredentials:
    case ADMIN_ERROR_CODES.passwordNotSet:
      return "The email or password is incorrect.";
    case ADMIN_ERROR_CODES.emailNotVerified:
      return "Verify your Strus email address before signing in.";
    case ADMIN_ERROR_CODES.accountSuspended:
      return "This account is suspended.";
    case ADMIN_ERROR_CODES.platformAccessDenied:
    case ADMIN_ERROR_CODES.forbidden:
      return "This account does not have active platform administrator access.";
    case ADMIN_ERROR_CODES.unauthorized:
    case ADMIN_ERROR_CODES.tokenExpired:
    case ADMIN_ERROR_CODES.sessionExpired:
    case ADMIN_ERROR_CODES.sessionRevoked:
      return "Your session has expired. Sign in again.";
    case ADMIN_ERROR_CODES.rateLimited:
    case ADMIN_ERROR_CODES.rateLimitExceeded:
      return "Too many attempts. Wait a moment and try again.";
    case ADMIN_ERROR_CODES.networkError:
      return "Unable to reach the Strus API. Check your connection and try again.";
    default:
      return normalized.message;
  }
}
