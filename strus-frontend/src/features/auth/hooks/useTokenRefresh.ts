import { useEffect } from 'react';

import { useAuthStore } from '../store/auth.store';
import { tokenManager } from '../../../lib/auth/token-manager';
import { socketManager } from '../../../core/realtime/socket-manager';
import {
  refreshAccessToken,
  type NormalizedApiError,
} from '../../../lib/api/api-client';
import { AUTH_ERROR_CODES } from '../../../lib/api/api-error';
import { logDevError } from '../../../lib/logging/dev-logger';

const FALLBACK_REFRESH_DELAY_MS = 14 * 60 * 1000;
const RETRY_REFRESH_DELAY_MS = 30 * 1000;
const MIN_REFRESH_DELAY_MS = 10 * 1000;

function getAccessTokenExpiryMs(token: string | null): number | null {
  if (!token) return null;

  const parts = token.split('.');
  if (parts.length !== 3) return null;

  try {
    const encodedPayload = parts[1]!.replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(atob(encodedPayload)) as { exp?: number };

    if (typeof payload.exp !== 'number') return null;

    return payload.exp * 1000;
  } catch {
    return null;
  }
}

function getNextRefreshDelay(expiryMs: number | null): number {
  if (!expiryMs) return FALLBACK_REFRESH_DELAY_MS;

  const remaining = expiryMs - Date.now();

  if (remaining <= 0) return MIN_REFRESH_DELAY_MS;

  return Math.max(MIN_REFRESH_DELAY_MS, Math.floor(remaining * 0.8));
}

function clearSession(): void {
  tokenManager.clearTokens();
  socketManager.disconnect();
  useAuthStore.getState().clearAuth();
}

export function useTokenRefresh() {
  const { user } = useAuthStore();

  useEffect(() => {
    if (!user) return;

    let timeoutId: ReturnType<typeof setTimeout>;

    const scheduleRefresh = (delayMs?: number) => {
      const expiryMs = getAccessTokenExpiryMs(tokenManager.getAccessToken());
      const delay = delayMs ?? getNextRefreshDelay(expiryMs);

      timeoutId = setTimeout(async () => {
        if (!tokenManager.getRefreshToken()) {
          clearSession();
          return;
        }

        try {
          // Shares the 401 interceptor's single-flight refresh, so a timer
          // cannot rotate the same refresh token while a retry is in flight.
          await refreshAccessToken();
          scheduleRefresh();
        } catch (error) {
          const failure = error as NormalizedApiError;

          // Never log the raw error: it may contain the refresh token in its
          // request config or response body.
          logDevError('Failed to proactively refresh token', {
            status: failure.response?.status,
            code: failure.code,
            message: 'Proactive token refresh failed.',
          });

          const definitiveFailures = new Set<string>([
            AUTH_ERROR_CODES.INVALID_TOKEN,
            AUTH_ERROR_CODES.TOKEN_EXPIRED,
            AUTH_ERROR_CODES.SESSION_REVOKED,
          ]);

          if (failure.code && definitiveFailures.has(failure.code)) {
            clearSession();
            return;
          }

          // Transport errors and 5xx responses are retryable.
          scheduleRefresh(RETRY_REFRESH_DELAY_MS);
        }
      }, delay);
    };

    scheduleRefresh();

    return () => {
      clearTimeout(timeoutId);
    };
  }, [user]);
}
