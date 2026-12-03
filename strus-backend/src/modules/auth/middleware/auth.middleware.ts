import type {
  NextFunction,
  Request,
  Response,
} from "express";

import {
  UserStatus,
  SessionStatus,
} from "../../../generated/prisma/enums.js";

import { AppError } from "../../../core/errors/AppError.js";
import { ErrorCode } from "../../../core/errors/ErrorCodes.js";

import { RATE_LIMITS } from "../../../core/rate-limit/rate-limit.config.js";
import { RateLimitService } from "../../../core/rate-limit/rate-limit.service.js";

import { AuthRepository } from "../repositories/auth.repository.js";
import { SessionRepository } from "../repositories/session.repository.js";

import { JwtUtil } from "../utils/jwt.util.js";

const MUTATION_METHODS = new Set([
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
]);

export async function enforceAuthenticatedMutationRateLimit(
  req: Request,
  res: Response
): Promise<void> {
  if (
    !MUTATION_METHODS.has(req.method.toUpperCase())
  ) {
    return;
  }

  if (!req.user?.id) {
    throw new AppError(
      "Unauthorized.",
      401,
      ErrorCode.UNAUTHORIZED
    );
  }

  const result =
    await RateLimitService.check(
      req.user.id,
      RATE_LIMITS.AUTHENTICATED_MUTATION
    );

  if (!result.allowed) {
    res.setHeader(
      "Retry-After",
      String(result.retryAfter)
    );

    throw new AppError(
      "Too many requests. Please try again later.",
      429,
      ErrorCode.RATE_LIMIT_EXCEEDED
    );
  }
}

export async function authenticate(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    // ============================================
    // Authorization Header
    // ============================================

    const authorization =
      req.headers.authorization;

    if (
      !authorization ||
      !authorization.startsWith("Bearer ")
    ) {
      throw new AppError(
        "Unauthorized.",
        401,
        ErrorCode.UNAUTHORIZED
      );
    }

    const token =
      authorization.split(" ")[1]!;

    // ============================================
    // Verify JWT
    // ============================================

    let payload;

try {
  payload = JwtUtil.verifyAccessToken(token);
} catch (error) {
  if (
    error instanceof Error &&
    error.name === "TokenExpiredError"
  ) {
    throw new AppError(
      "Access token has expired.",
      401,
      ErrorCode.TOKEN_EXPIRED
    );
  }

  throw new AppError(
    "Invalid access token.",
    401,
    ErrorCode.INVALID_TOKEN
  );
}

    // ============================================
    // Verify Session
    // ============================================

    const session =
      await SessionRepository.findActiveById(
        payload.sessionId
      );

    if (
  !session ||
  session.status !== SessionStatus.ACTIVE
) {
  throw new AppError(
    "Your session has ended. Please sign in again.",
    401,
    ErrorCode.SESSION_REVOKED
  );
}

    // ============================================
    // Verify User
    // ============================================

    const user =
      await AuthRepository.findUserById(
        payload.userId
      );

    if (!user) {
      throw new AppError(
        "Unauthorized.",
        401,
        ErrorCode.UNAUTHORIZED
      );
    }

    if (
      user.status !== UserStatus.ACTIVE ||
      user.deletedAt
    ) {
      throw new AppError(
        "Account is inactive.",
        403,
        ErrorCode.FORBIDDEN
      );
    }

    // ============================================
    // Sliding Session Activity
    // ============================================

    await SessionRepository.updateLastActivity(
      session.id
    );

    // ============================================
    // Attach User
    // ============================================

    req.user = {
      id: user.id,

      sessionId: session.id,

      deviceId: session.deviceId,

      email: user.email,

      profileCompleted:
        user.profileCompleted,
    };

    await enforceAuthenticatedMutationRateLimit(
      req,
      res
    );

    next();
  } catch (error) {
    next(error);
  }
}