import { AppError } from "../../../core/errors/AppError.js";
import { ErrorCode } from "../../../core/errors/ErrorCodes.js";
import { disconnectSocketsForUser } from "../../../core/socket/socket-registry.js";
import { publishSocketUserDisconnect } from "../../../core/socket/socket.js";

import { SessionRepository } from "../repositories/session.repository.js";

import { JwtUtil } from "../utils/jwt.util.js";
import { TokenUtil } from "../utils/token.util.js";

export class LogoutService {
  static async logout(
    refreshToken: string
  ): Promise<void> {
    const payload =
      JwtUtil.verifyRefreshToken(
        refreshToken
      );

    const session =
      await SessionRepository.findById(
        payload.sessionId
      );

    if (!session) {
      throw new AppError(
        "Invalid refresh token.",
        401,
        ErrorCode.INVALID_TOKEN
      );
    }

    if (
      session.refreshTokenHash !==
      TokenUtil.hash(refreshToken)
    ) {
      throw new AppError(
        "Invalid refresh token.",
        401,
        ErrorCode.INVALID_TOKEN
      );
    }

    // Preserve the session record for audit while invalidating it.
    const revoked =
      await SessionRepository.revoke(
        session.id,
        {
          refreshTokenHash:
            session.refreshTokenHash,
        }
      );

    if (revoked && revoked.count === 0) {
      throw new AppError(
        "Invalid refresh token.",
        401,
        ErrorCode.INVALID_TOKEN
      );
    }

    // Disconnect local sockets immediately and notify other instances via
    // Redis Pub/Sub so revoked sockets are closed everywhere.
    await disconnectSocketsForUser(
      payload.userId,
      { sessionId: session.id }
    );

    await publishSocketUserDisconnect(payload.userId);
  }

  // ==================================================
// Logout All Devices
// ==================================================

static async logoutAll(
  userId: string
): Promise<void> {

  await SessionRepository.revokeAllSessions(
    userId
  );

  await disconnectSocketsForUser(
    userId
  );
}
}