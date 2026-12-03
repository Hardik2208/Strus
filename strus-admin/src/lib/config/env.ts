export interface AdminEnv {
  apiBaseUrl: string;
  userAppUrl: string;
}

export const DEFAULT_API_BASE_URL = "http://localhost:3000/api/v1";
export const DEFAULT_USER_APP_URL = "http://localhost:5173";

export interface AdminEnvSource {
  VITE_API_BASE_URL?: string;
  VITE_USER_APP_URL?: string;
}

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

  return trimmed.replace(/\/+$/, "");
}

export function createAdminEnv(
  source: AdminEnvSource = {}
): AdminEnv {
  return {
    apiBaseUrl: normalizeHttpUrl(
      source.VITE_API_BASE_URL,
      DEFAULT_API_BASE_URL,
      "VITE_API_BASE_URL"
    ),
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

export const env = createAdminEnv(runtimeEnv ?? {});
