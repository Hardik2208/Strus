/**
 * Centralized API configuration for the Strus user frontend.
 *
 * The backend origin and API base path come exclusively from
 * `VITE_API_BASE_URL`. Every API client, service, hook and realtime module
 * imports this module; none of them may define the backend origin themselves.
 *
 * The value is validated at module load so a missing or malformed
 * configuration fails clearly during application initialization instead of
 * silently falling back to localhost in production.
 */

function normalizeApiBaseUrl(value: string | undefined): string {
  const trimmed = value?.trim();

  if (!trimmed) {
    throw new Error(
      "VITE_API_BASE_URL is required. Set it in .env.development or .env.production."
    );
  }

  let parsed: URL;

  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(
      "VITE_API_BASE_URL must be an absolute http(s) URL."
    );
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("VITE_API_BASE_URL must use http or https.");
  }

  // Strip trailing slashes so callers can safely append `/path`.
  return trimmed.replace(/\/+$/, "");
}

export const API_BASE_URL = normalizeApiBaseUrl(
  import.meta.env.VITE_API_BASE_URL
);

/**
 * Origin of the backend (scheme + host + port), derived from the API base URL.
 * The realtime socket connects to the origin, not the `/api/v1` path.
 */
export const API_ORIGIN = new URL(API_BASE_URL).origin;

export const env = {
  API_BASE_URL,
  API_ORIGIN,
  GOOGLE_CLIENT_ID: import.meta.env.VITE_GOOGLE_CLIENT_ID,
} as const;
