import { AppError } from "../../../core/errors/AppError.js";
import { ErrorCode } from "../../../core/errors/ErrorCodes.js";

export const INVALID_LOGOUT_TOKEN_MESSAGE =
  "Invalid or expired refresh token.";

const APP_ERROR_CODES = new Set<ErrorCode>([
  ErrorCode.INVALID_TOKEN,
  ErrorCode.TOKEN_EXPIRED,
  ErrorCode.SESSION_REVOKED,
  ErrorCode.SESSION_NOT_FOUND,
]);

const JWT_ERROR_NAMES = new Set([
  "JsonWebTokenError",
  "TokenExpiredError",
  "NotBeforeError",
]);

/**
 * Logout accepts a token from an unauthenticated caller. Malformed, expired,
 * and revoked tokens all return the same response so callers cannot probe
 * session state through error differences.
 */
export function uniformLogoutTokenError(error: unknown): AppError | null {
  if (error instanceof AppError && APP_ERROR_CODES.has(error.code)) {
    return new AppError(
      INVALID_LOGOUT_TOKEN_MESSAGE,
      401,
      ErrorCode.INVALID_TOKEN
    );
  }

  if (
    error instanceof Error &&
    JWT_ERROR_NAMES.has(error.name)
  ) {
    return new AppError(
      INVALID_LOGOUT_TOKEN_MESSAGE,
      401,
      ErrorCode.INVALID_TOKEN
    );
  }

  return null;
}
