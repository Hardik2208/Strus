import cors from "cors";

import {
  ALLOWED_FRONTEND_ORIGINS,
  CORS_ALLOWED_HEADERS,
  CORS_ALLOWED_METHODS,
  CORS_PREFLIGHT_MAX_AGE_SECONDS,
  isAllowedFrontendOrigin,
} from "../config/frontend-origins.js";

/**
 * Explicit allowlist shared with Socket.IO. A disallowed browser origin gets
 * no Access-Control-Allow-Origin header, so the browser blocks the response;
 * unrelated origins are never reflected back.
 */
export const corsMiddleware = cors({
  origin(origin, callback) {
    callback(
      null,
      isAllowedFrontendOrigin(origin, ALLOWED_FRONTEND_ORIGINS)
    );
  },
  // Authentication uses bearer tokens in the Authorization header and
  // refresh tokens in the request body. The API does not use cookies, so
  // credentialed CORS mode is deliberately not enabled.
  credentials: false,
  methods: [...CORS_ALLOWED_METHODS],
  allowedHeaders: [...CORS_ALLOWED_HEADERS],
  optionsSuccessStatus: 204,
  maxAge: CORS_PREFLIGHT_MAX_AGE_SECONDS,
});
