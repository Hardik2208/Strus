import crypto from "node:crypto";

import {
  ACCESS_TOKEN_TTL_SECONDS,
  REFRESH_TOKEN_TTL_MS,
} from "../../../core/config/env.js";
import { prisma } from "../../../core/database/prisma.js";
import { AppError } from "../../../core/errors/AppError.js";
import { ErrorCode } from "../../../core/errors/ErrorCodes.js";
import {
  disconnectSocketsForUser,
} from "../../../core/socket/socket-registry.js";
import { publishSocketUserDisconnect } from "../../../core/socket/socket.js";

import { UserStatus } from "../../../generated/prisma/enums.js";

import { AuthRepository } from "../repositories/auth.repository.js";
import { SessionRepository } from "../repositories/session.repository.js";

import { JwtUtil } from "../utils/jwt.util.js";
import { TokenUtil } from "../utils/token.util.js";

import type { AuthResponse } from "../types/auth-response.js";
import type { CreateSessionRequest } from "../types/create-session-request.js";

export class SessionService {
  // ==================================================
  // Create Authenticated Session
  // ==================================================

  static async create(
    data: CreateSessionRequest
  ): Promise<AuthResponse> {
    return prisma.$transaction(async (tx) => {
      // ------------------------------------------
      // Serialize With Account Status Mutations
      // ------------------------------------------

      const user =
        await AuthRepository.lockUserForAuth(
          tx,
          data.userId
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
      // Find/Create Device
      // ------------------------------------------

      const device =
        await AuthRepository.upsertDevice(
          data.userId,
          data.deviceIdentifier,
          {
            deviceIdentifier:
              data.deviceIdentifier,

            deviceName:
              data.deviceName,

            platform:
              data.platform,

            browser:
              data.browser,

            operatingSystem:
              data.operatingSystem,

            lastSeenAt: new Date(),

            user: {
              connect: {
                id: data.userId,
              },
            },
          },
          tx
        );

      // ------------------------------------------
      // Generate Session Id
      // ------------------------------------------

      const sessionId =
        crypto.randomUUID();

      // ------------------------------------------
      // Generate JWT Tokens
      // ------------------------------------------

      const accessToken =
        JwtUtil.signAccessToken({
          userId: data.userId,

          sessionId,

          deviceId: device.id,
        });

      const refreshToken =
        JwtUtil.signRefreshToken({
          userId: data.userId,

          sessionId,

          deviceId: device.id,
        });

      // ------------------------------------------
      // Persist Session
      // ------------------------------------------

      await SessionRepository.create(
        {
          id: sessionId,

          refreshTokenHash:
            TokenUtil.hash(refreshToken),

          expiresAt: new Date(
            Date.now() +
              REFRESH_TOKEN_TTL_MS
          ),

          lastActivityAt:
            new Date(),

          user: {
            connect: {
              id: data.userId,
            },
          },

          device: {
            connect: {
              id: device.id,
            },
          },
        },
        tx
      );

      // ------------------------------------------
      // Update Last Login
      // ------------------------------------------

      await AuthRepository.updateLastLogin(
        data.userId,
        tx
      );

      // ------------------------------------------
      // Return Tokens
      // ------------------------------------------

      return {
        accessToken,

        refreshToken,

        expiresIn: ACCESS_TOKEN_TTL_SECONDS,

        profileCompleted:
          user.profileCompleted,
      };
    });
  }

  // ==================================================
  // Get Active Sessions
  // ==================================================

  static async getSessions(
    userId: string,
    currentSessionId: string
  ) {
    const sessions =
      await SessionRepository.findActiveSessionsByUserId(
        userId
      );

    return sessions.map(
      (session) => ({
        id: session.id,

        deviceIdentifier:
          session.device.deviceIdentifier,

        deviceName:
          session.device.deviceName,

        platform:
          session.device.platform,

        browser:
          session.device.browser,

        operatingSystem:
          session.device.operatingSystem,

        createdAt:
          session.createdAt,

        lastActivityAt:
          session.lastActivityAt,

        expiresAt:
          session.expiresAt,

        isCurrent:
          session.id ===
          currentSessionId,
      })
    );
  }

  // ==================================================
  // Logout One Device
  // ==================================================

  static async logoutSession(
    userId: string,
    sessionId: string
  ) {
    await SessionRepository.revokeSession(
      userId,
      sessionId
    );

    await disconnectSocketsForUser(
      userId,
      { sessionId }
    );

    await publishSocketUserDisconnect(userId);
  }

  // ==================================================
  // Logout Other Devices
  // ==================================================

  static async logoutOtherSessions(
    userId: string,
    currentSessionId: string
  ) {
    await SessionRepository.revokeOtherSessions(
      userId,
      currentSessionId
    );

    await disconnectSocketsForUser(
      userId,
      { exceptSessionId: currentSessionId }
    );

    await publishSocketUserDisconnect(userId);
  }
}