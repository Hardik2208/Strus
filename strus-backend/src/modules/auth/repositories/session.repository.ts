import { Prisma } from "../../../generated/prisma/client.js";
import { prisma } from "../../../core/database/prisma.js";

import { logger } from "../../../core/logger/logger.js";

import { SessionStatus } from "../../../generated/prisma/enums.js";
import { AppError } from "../../../core/errors/AppError.js";
import { ErrorCode } from "../../../core/errors/ErrorCodes.js";

// ==================================================
// Session Activity Write Throttle
// ==================================================

/**
 * lastActivityAt is a display/idle-reference timestamp. It is NOT used for
 * session expiry — that is governed by expiresAt. Because the authenticate
 * middleware calls updateLastActivity on every request, we throttle writes to
 * at most once per SESSION_ACTIVITY_THROTTLE_MS per session to eliminate
 * unnecessary database writes while preserving idle-timeout correctness.
 *
 * The map is module-local and process-scoped. Concurrent requests for the same
 * session may both pass the throttle check, resulting in at most one extra
 * write — never a correctness problem. Timestamps cannot move backwards because
 * we always write the current time.
 *
 * Failed writes are logged but never fail the request: a valid session must
 * not be turned into an unauthorized response because activity tracking failed.
 */

const SESSION_ACTIVITY_THROTTLE_MS = 5 * 60 * 1000; // 5 minutes

const lastActivityWriteTimes = new Map<string, number>();

export function getLastActivityWriteTime(sessionId: string): number | undefined {
  return lastActivityWriteTimes.get(sessionId);
}

export function resetLastActivityWriteTime(sessionId: string): void {
  lastActivityWriteTimes.delete(sessionId);
}

export class SessionRepository {
  // ==================================================
  // Create Session
  // ==================================================

  static create(
    data: Prisma.SessionCreateInput,
    client: Prisma.TransactionClient | typeof prisma = prisma
  ) {
    return client.session.create({
      data,
    });
  }

  // ==================================================
  // Find By Refresh Token
  // ==================================================

  static findByRefreshTokenHash(
    refreshTokenHash: string
  ) {
    return prisma.session.findFirst({
      where: {
        refreshTokenHash,
        status: SessionStatus.ACTIVE,
        expiresAt: {
          gt: new Date(),
        },
      },
    });
  }

  // ==================================================
  // Find Active Session
  // ==================================================

  static findActiveById(
    sessionId: string
  ) {
    return prisma.session.findFirst({
      where: {
        id: sessionId,
        status: SessionStatus.ACTIVE,
        expiresAt: {
          gt: new Date(),
        },
      },
    });
  }

  // ==================================================
  // Update Last Activity (throttled)
  // ==================================================

  /**
   * Updates lastActivityAt at most once per throttle interval per session.
   * Failures are logged but never reject the request: session authorization is
   * governed by expiresAt and status, not lastActivityAt.
   */
  static async updateLastActivity(
    sessionId: string
  ): Promise<void> {
    const now = Date.now();

    const lastWrite = lastActivityWriteTimes.get(sessionId);

    if (
      lastWrite !== undefined &&
      now - lastWrite < SESSION_ACTIVITY_THROTTLE_MS
    ) {
      return;
    }

    try {
      await prisma.session.update({
        where: {
          id: sessionId,
        },
        data: {
          lastActivityAt: new Date(),
        },
      });

      lastActivityWriteTimes.set(sessionId, now);
    } catch (error) {
      logger.error(
        { err: error, sessionId },
        "Session last-activity update failed; request continues unaffected."
      );
    }
  }

  // ==================================================
  // Update Refresh Token
  // ==================================================

  static updateRefreshToken(
    sessionId: string,
    refreshTokenHash: string,
    expiresAt: Date,
    expectedRefreshTokenHash?: string
  ) {
    return prisma.session.updateMany({
      where: {
        id: sessionId,
        status: SessionStatus.ACTIVE,
        expiresAt: {
          gt: new Date(),
        },
        ...(expectedRefreshTokenHash
          ? {
              refreshTokenHash:
                expectedRefreshTokenHash,
            }
          : {}),
      },
      data: {
        refreshTokenHash,
        expiresAt,
        lastActivityAt: new Date(),
      },
    });
  }

  // ==================================================
  // Find Session
  // ==================================================

  static findById(
    sessionId: string
  ) {
    return prisma.session.findUnique({
      where: {
        id: sessionId,
      },
    });
  }

  // ==================================================
  // Revoke Session
  // ==================================================

  static revoke(
    sessionId: string,
    expected?: {
      refreshTokenHash?: string;
      refreshTokenHashNot?: string;
      userId?: string;
      deviceId?: string;
      requireActive?: boolean;
    }
  ) {
    const where: Prisma.SessionWhereInput = {
      id: sessionId,
    };

    if (expected?.requireActive) {
      where.status = SessionStatus.ACTIVE;
    }

    if (expected?.userId) {
      where.userId = expected.userId;
    }

    if (expected?.deviceId) {
      where.deviceId = expected.deviceId;
    }

    if (expected?.refreshTokenHash !== undefined) {
      where.refreshTokenHash = expected.refreshTokenHash;
    }

    if (expected?.refreshTokenHashNot !== undefined) {
      where.refreshTokenHash = {
        not: expected.refreshTokenHashNot,
      };
    }

    return prisma.session.updateMany({
      where,
      data: {
        status: SessionStatus.REVOKED,
        revokedAt: new Date(),
      },
    });
  }

  // ==================================================
  // Delete Session
  // ==================================================

  static delete(
    sessionId: string
  ) {
    return prisma.session.delete({
      where: {
        id: sessionId,
      },
    });
  }


  // ==================================================
// Get Active Sessions By User
// ==================================================

static findActiveSessionsByUserId(
  userId: string
) {
  return prisma.session.findMany({
    where: {
      userId,
      status: SessionStatus.ACTIVE,
    },

    include: {
      device: true,
    },

    orderBy: {
      lastActivityAt: "desc",
    },
  });
}

// ==================================================
// Revoke One Session
// ==================================================

static async revokeSession(
  userId: string,
  sessionId: string
) {
  const session = await prisma.session.findFirst({
    where: {
      id: sessionId,
      userId,
      status: SessionStatus.ACTIVE,
    },
  });

  if (!session) {
    throw new AppError(
      "Session not found.",
      404,
      ErrorCode.SESSION_NOT_FOUND
    );
  }

  return prisma.session.update({
    where: {
      id: session.id,
    },
    data: {
      status: SessionStatus.REVOKED,
      revokedAt: new Date(),
    },
  });
}

// ==================================================
// Revoke Other Sessions
// ==================================================

static revokeOtherSessions(
  userId: string,
  currentSessionId: string
) {
  return prisma.session.updateMany({
    where: {
      userId,

      status: SessionStatus.ACTIVE,

      id: {
        not: currentSessionId,
      },
    },

    data: {
      status: SessionStatus.REVOKED,
      revokedAt: new Date(),
    },
  });
}

// ==================================================
// Revoke All Sessions
// ==================================================

static revokeAllSessions(
  userId: string,
  client: Prisma.TransactionClient | typeof prisma = prisma
) {
  return client.session.updateMany({
    where: {
      userId,

      status: SessionStatus.ACTIVE,
    },

    data: {
      status: SessionStatus.REVOKED,

      revokedAt: new Date(),
    },
  });
}
}

