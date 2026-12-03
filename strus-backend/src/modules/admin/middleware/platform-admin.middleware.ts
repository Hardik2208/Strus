import type {
  NextFunction,
  Request,
  Response,
} from "express";

import { AppError } from "../../../core/errors/AppError.js";
import { ErrorCode } from "../../../core/errors/ErrorCodes.js";

import { RATE_LIMITS } from "../../../core/rate-limit/rate-limit.config.js";
import { RateLimitService } from "../../../core/rate-limit/rate-limit.service.js";

import { PlatformAdminService } from "../services/platform-admin.service.js";

import type { PlatformAdminRole } from "../../../generated/prisma/enums.js";

/**
 * Resolves platform authorization from PlatformAdmin and attaches it to
 * req.platformAdmin. Identity remains on req.user; privilege never does.
 */
export function requirePlatformAdmin() {
  return async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      if (!req.user?.id) {
        throw new AppError(
          "Unauthorized.",
          401,
          ErrorCode.UNAUTHORIZED
        );
      }

      const admin =
        await PlatformAdminService.requireActiveByUserId(
          req.user.id
        );

      req.platformAdmin =
        PlatformAdminService.toContext(admin);

      next();
    } catch (error) {
      next(error);
    }
  };
}

/**
 * Restricts a route to the single designated primary owner. Must run after
 * requirePlatformAdmin, which resolves the row from PostgreSQL on this
 * request. The provisioning service independently re-verifies the owner
 * inside the mutation transaction.
 */
export function requirePrimaryOwner() {
  return (
    req: Request,
    _res: Response,
    next: NextFunction
  ): void => {
    const admin = req.platformAdmin;

    if (!admin || !admin.isPrimaryOwner) {
      next(
        new AppError(
          "Only the designated primary platform owner can perform this operation.",
          403,
          ErrorCode.PLATFORM_PRIMARY_OWNER_REQUIRED
        )
      );
      return;
    }

    next();
  };
}

/**
 * Restricts a route to specific platform roles. Must run after
 * requirePlatformAdmin. Workspace roles are irrelevant here.
 */
export function requirePlatformRole(
  ...allowedRoles: PlatformAdminRole[]
) {
  return (
    req: Request,
    _res: Response,
    next: NextFunction
  ): void => {
    const admin = req.platformAdmin;

    if (!admin || !allowedRoles.includes(admin.role)) {
      next(
        new AppError(
          "Platform access denied.",
          403,
          ErrorCode.PLATFORM_ACCESS_DENIED
        )
      );
      return;
    }

    next();
  };
}

async function enforceAdminRateLimit(
  req: Request,
  res: Response,
  next: NextFunction,
  limit: (typeof RATE_LIMITS)[keyof typeof RATE_LIMITS]
): Promise<void> {
  try {
    if (!req.user?.id) {
      throw new AppError(
        "Unauthorized.",
        401,
        ErrorCode.UNAUTHORIZED
      );
    }

    const result = await RateLimitService.check(
      req.user.id,
      limit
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
  } catch (error) {
    next(error);
  }
}

export function enforceAdminReadRateLimit(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  return enforceAdminRateLimit(
    req,
    res,
    next,
    RATE_LIMITS.ADMIN_READ
  );
}

export function enforceAdminMutationRateLimit(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  return enforceAdminRateLimit(
    req,
    res,
    next,
    RATE_LIMITS.ADMIN_MUTATION
  );
}
