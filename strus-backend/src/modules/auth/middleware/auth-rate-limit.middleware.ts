import type { NextFunction, Request, Response } from "express";

import { rateLimitBy } from "../../../core/rate-limit/rate-limit.middleware.js";

import { RATE_LIMITS } from "../../../core/rate-limit/rate-limit.config.js";

import { authRateLimitIdentities } from "../utils/auth-rate-limit-identity.js";

type AuthRateLimit =
  | typeof RATE_LIMITS.AUTH_REGISTER
  | typeof RATE_LIMITS.AUTH_VERIFY_EMAIL
  | typeof RATE_LIMITS.AUTH_RESEND_OTP
  | typeof RATE_LIMITS.AUTH_LOGIN
  | typeof RATE_LIMITS.AUTH_REFRESH
  | typeof RATE_LIMITS.AUTH_LOGOUT
  | typeof RATE_LIMITS.AUTH_FORGOT_PASSWORD
  | typeof RATE_LIMITS.AUTH_VERIFY_FORGOT_PASSWORD
  | typeof RATE_LIMITS.AUTH_RESET_PASSWORD
  | typeof RATE_LIMITS.AUTH_GOOGLE;

type RateLimitMiddleware = (
  req: Request,
  res: Response,
  next: NextFunction
) => Promise<void>;

/**
 * Runs each limiter in turn. A limiter calls its `next` callback on success
 * and rejects on failure, so an empty callback lets us keep both checks in a
 * single Express middleware without changing the shared rate-limit service.
 */
async function runLimitersInSequence(
  limiters: RateLimitMiddleware[],
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    for (const limiter of limiters) {
      await limiter(req, res, () => {});
    }

    next();
  } catch (error) {
    next(error);
  }
}

export function authRateLimit(
  config: AuthRateLimit,
  options: { includeEmail?: boolean } = {}
) {
  const includeEmail = options.includeEmail !== false;

  const limiters: RateLimitMiddleware[] = [
    rateLimitBy(config, (req) => authRateLimitIdentities(req).perIp),
  ];

  if (includeEmail) {
    // Both buckets must pass. The account bucket is intentionally not scoped
    // by IP so switching addresses cannot reset attempts against one account.
    limiters.push(
      rateLimitBy(config, (req) => authRateLimitIdentities(req).perAccount)
    );
  }

  return (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> =>
    runLimitersInSequence(limiters, req, res, next);
}
