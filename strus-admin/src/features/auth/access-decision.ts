import {
  ADMIN_ERROR_CODES,
  isForbiddenError,
  normalizeApiError,
} from "../../lib/api/api-error";

export type AdminAccessFailure =
  | "forbidden"
  | "expired"
  | "error";

/**
 * Classifies failures that can occur while resolving administrator access.
 *
 * Login credential failures are deliberately not treated as expired sessions:
 * they belong on the login form, not on the access-denied or session-expired
 * screens.
 */
export function classifyAdminAccessFailure(
  error: unknown
): AdminAccessFailure {
  const normalized = normalizeApiError(error);

  if (
    normalized.code === ADMIN_ERROR_CODES.invalidCredentials ||
    normalized.code === ADMIN_ERROR_CODES.passwordNotSet ||
    normalized.code === ADMIN_ERROR_CODES.emailNotVerified ||
    normalized.code === ADMIN_ERROR_CODES.rateLimited ||
    normalized.code === ADMIN_ERROR_CODES.rateLimitExceeded
  ) {
    return "error";
  }

  if (isForbiddenError(normalized)) {
    return "forbidden";
  }

  if (
    normalized.status === 401 ||
    normalized.code === ADMIN_ERROR_CODES.unauthorized ||
    normalized.code === ADMIN_ERROR_CODES.tokenExpired ||
    normalized.code === ADMIN_ERROR_CODES.sessionExpired ||
    normalized.code === ADMIN_ERROR_CODES.sessionRevoked
  ) {
    return "expired";
  }

  return "error";
}
