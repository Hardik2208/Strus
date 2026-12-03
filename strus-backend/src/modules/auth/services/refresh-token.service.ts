import {
  ACCESS_TOKEN_TTL_SECONDS,
  REFRESH_TOKEN_TTL_MS,
} from "../../../core/config/env.js";

import { AppError } from "../../../core/errors/AppError.js";
import { ErrorCode } from "../../../core/errors/ErrorCodes.js";

import { SessionRepository } from "../repositories/session.repository.js";
import { AuthRepository } from "../repositories/auth.repository.js";

import { SessionStatus, UserStatus } from "../../../generated/prisma/enums.js";

import { JwtUtil } from "../utils/jwt.util.js";
import { TokenUtil } from "../utils/token.util.js";

import type { TokenResponse } from "../types/auth-response.js";

export class RefreshTokenService {
  // ==================================================
  // Refresh Access Token
  // ==================================================

  static async refresh(
    refreshToken: string
  ): Promise<TokenResponse> {
    // ------------------------------------------
    // Verify Refresh Token
    // ------------------------------------------

    const payload =
      JwtUtil.verifyRefreshToken(
        refreshToken
      );

    // ------------------------------------------
    // Find Session
    // ------------------------------------------

    const tokenHash =
      TokenUtil.hash(refreshToken);

    const session =
      await SessionRepository.findByRefreshTokenHash(
        tokenHash
      );

    if (!session) {
      // A token that no longer matches an active session but still
      // identifies that session is a replay of a rotated token.
      const stale =
        await SessionRepository.findById(
          payload.sessionId
        );

      if (
        stale &&
        stale.status === SessionStatus.ACTIVE &&
        stale.userId === payload.userId &&
        stale.deviceId === payload.deviceId &&
        stale.refreshTokenHash !== tokenHash
      ) {
        await SessionRepository.revoke(
          stale.id,
          {
            requireActive: true,
            userId: payload.userId,
            deviceId: payload.deviceId,
            refreshTokenHashNot: tokenHash,
          }
        );
      }

      throw new AppError(
        "Invalid refresh token.",
        401,
        ErrorCode.INVALID_TOKEN
      );
    }

    const user =
      await AuthRepository.findUserById(
        payload.userId
      );

    if (
      !user ||
      user.status !== UserStatus.ACTIVE ||
      user.deletedAt
    ) {
      throw new AppError(
        "Account is inactive.",
        403,
        ErrorCode.FORBIDDEN
      );
    }

    // ------------------------------------------
    // Generate New Tokens
    // ------------------------------------------

    const accessToken =
      JwtUtil.signAccessToken({
        userId: payload.userId,

        sessionId: session.id,

        deviceId: session.deviceId,
      });

    const newRefreshToken =
      JwtUtil.signRefreshToken({
        userId: payload.userId,

        sessionId: session.id,

        deviceId: session.deviceId,
      });

    // ------------------------------------------
    // Rotate Refresh Token
    // ------------------------------------------

    const rotated =
      await SessionRepository.updateRefreshToken(
        session.id,

        TokenUtil.hash(newRefreshToken),

        new Date(
  Date.now() + REFRESH_TOKEN_TTL_MS
),
        session.refreshTokenHash
      );

    if (rotated && rotated.count === 0) {
      throw new AppError(
        "Invalid refresh token.",
        401,
        ErrorCode.INVALID_TOKEN
      );
    }

    return {
      accessToken,

      refreshToken: newRefreshToken,

      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
    };
  }
}