import { env } from "./env.js";

/**
 * Browser Origin headers never carry a trailing slash. Normalize configured
 * URLs so a value such as `https://app.example.com/` still matches.
 */
export function normalizeOrigin(origin: string): string {
  return origin.trim().replace(/\/+$/, "");
}

/**
 * Builds the explicit frontend allowlist. The main application and the
 * independently deployed admin console are the only browser origins the
 * backend accepts. There is deliberately no wildcard or origin reflection.
 */
export function resolveAllowedFrontendOrigins(input: {
  frontendUrl: string;
  adminFrontendUrl?: string;
}): string[] {
  const origins = [
    input.frontendUrl,
    ...(input.adminFrontendUrl
      ? [input.adminFrontendUrl]
      : []),
  ]
    .map(normalizeOrigin)
    .filter(Boolean);

  return Array.from(new Set(origins));
}

export function isAllowedFrontendOrigin(
  origin: string | undefined,
  allowedOrigins: readonly string[] = ALLOWED_FRONTEND_ORIGINS
): boolean {
  // Non-browser clients (curl, server-to-server, health probes) do not send
  // an Origin header. CORS never granted them browser privileges anyway.
  if (!origin) {
    return true;
  }

  return allowedOrigins.includes(normalizeOrigin(origin));
}

export const ALLOWED_FRONTEND_ORIGINS =
  resolveAllowedFrontendOrigins({
    frontendUrl: env.FRONTEND_URL,
    adminFrontendUrl: env.ADMIN_FRONTEND_URL,
  });

export const CORS_ALLOWED_METHODS = [
  "GET",
  "HEAD",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "OPTIONS",
] as const;

export const CORS_ALLOWED_HEADERS = [
  "Content-Type",
  "Authorization",
] as const;

export const CORS_PREFLIGHT_MAX_AGE_SECONDS = 600;
