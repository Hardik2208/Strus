import type {
  NextFunction,
  Request,
  Response,
} from "express";

import { AppError } from "../errors/AppError.js";
import { ErrorCode } from "../errors/ErrorCodes.js";

import { RateLimitService } from "./rate-limit.service.js";

// Public endpoints have no authenticated user, so callers provide
// an identity resolver (for example IP plus normalized email).
export function rateLimitBy(
  config: {
    key: string;
    maxRequests: number;
    windowSeconds: number;
  },
  identity: (req: Request) => string
) {
  return async (
    req: Request,
    res: Response,
    next: NextFunction
  ) => {
    const result =
      await RateLimitService.check(
        identity(req),
        config
      );

    if (
      !result.allowed ||
      result.requests > config.maxRequests
    ) {
      res.setHeader(
        "Retry-After",
        String(result.retryAfter)
      );

      throw new AppError(
        "Too many requests. Please try again later.",
        429,
        ErrorCode.RATE_LIMITED
      );
    }

    next();
  };
}

export function rateLimit(config: {
  key: string;
  maxRequests: number;
  windowSeconds: number;
}) {
  return async (
    req: Request,
    res: Response,
    next: NextFunction
  ) => {
    const result =
      await RateLimitService.check(
        req.user.id,
        config
      );

    if (!result.allowed) {
      res.setHeader(
        "Retry-After",
        String(result.retryAfter)
      );

      throw new AppError(
        "Rate limit exceeded.",
        429,
        ErrorCode.RATE_LIMIT_EXCEEDED
      );
    }

    next();
  };
}