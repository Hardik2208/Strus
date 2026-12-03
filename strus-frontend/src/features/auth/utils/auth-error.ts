import { AUTH_ERROR_CODES } from '../../../lib/api/api-error';

const SESSION_ERROR_CODES = new Set<string>([
  AUTH_ERROR_CODES.INVALID_TOKEN,
  AUTH_ERROR_CODES.TOKEN_EXPIRED,
  AUTH_ERROR_CODES.INVALID_CREDENTIALS,
  AUTH_ERROR_CODES.SESSION_REVOKED,
  AUTH_ERROR_CODES.SESSION_NOT_FOUND,
  AUTH_ERROR_CODES.USER_NOT_FOUND,
  'UNAUTHORIZED',
  'SESSION_EXPIRED',
]);

/**
 * Only a 401 from the authenticated /auth/me flow means the stored session is
 * no longer usable. Network failures and 5xx responses must leave local auth
 * state untouched so a transient outage does not sign the user out.
 */
export function isAuthSessionError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;

  const candidate = error as {
    code?: string;
    status?: number;
    response?: {
      status?: number;
      code?: string;
      data?: { code?: string };
    };
  };

  const status = candidate.response?.status ?? candidate.status;
  if (status !== 401) return false;

  const code =
    candidate.code ??
    candidate.response?.code ??
    candidate.response?.data?.code;

  return !code || SESSION_ERROR_CODES.has(code);
}
