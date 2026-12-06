/**
 * Centralized API configuration for the Strus admin frontend.
 *
 * The backend origin and API base path come exclusively from
 * `VITE_API_BASE_URL`. Every API client, service and page imports this
 * module; none of them may define the backend origin themselves.
 *
 * The value is validated lazily on first access so a missing or malformed
 * configuration fails clearly during application initialization instead of
 * silently falling back to localhost in production.
 */

export interface AdminEnv {
  apiBaseUrl: string;
  userAppUrl: string;
}

export interface AdminEnvSource {
  VITE_API_BASE_URL?: string;
  VITE_USER_APP_URL?: string;
}

const DEFAULT_USER_APP_URL = "http://localhost:5173";

function normalizeHttpUrl(
  value: string | undefined,
  fallback: string,
  variableName: string
): string {
  const trimmed = value?.trim();

  if (!trimmed) {
    return fallback;
  }

  let parsed: URL;

  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(
      `${variableName} must be an absolute http(s) URL.`
    );
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(
      `${variableName} must use http or https.`
    );
  }

  // Strip trailing slashes so callers can safely append `/path`.
  return trimmed.replace(/\/+$/, "");
}

function requireApiBaseUrl(value: string | undefined): string {
  const trimmed = value?.trim();

  if (!trimmed) {
    throw new Error(
      "VITE_API_BASE_URL is required. Set it in .env.development or .env.production."
    );
  }

  return normalizeHttpUrl(trimmed, "", "VITE_API_BASE_URL");
}

export function createAdminEnv(
  source: AdminEnvSource = {}
): AdminEnv {
  return {
    apiBaseUrl: requireApiBaseUrl(source.VITE_API_BASE_URL),
    userAppUrl: normalizeHttpUrl(
      source.VITE_USER_APP_URL,
      DEFAULT_USER_APP_URL,
      "VITE_USER_APP_URL"
    ),
  };
}

const runtimeEnv = (
  import.meta as ImportMeta & {
    env?: AdminEnvSource;
  }
).env;

let cachedEnv: AdminEnv | null = null;

/**
 * Resolve the environment on first access. Vite always defines
 * `import.meta.env` at build time; Node's test runner leaves it undefined and
 * tests call `createAdminEnv` with an explicit source, so this module-level
 * accessor is never reached in tests.
 */
export function getEnv(): AdminEnv {
  if (!cachedEnv) {
    cachedEnv = createAdminEnv(runtimeEnv ?? {});
  }

  return cachedEnv;
}

export const env: AdminEnv = {
  get apiBaseUrl() {
    return getEnv().apiBaseUrl;
  },
  get userAppUrl() {
    return getEnv().userAppUrl;
  },
};
