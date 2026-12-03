import type { Server } from "socket.io";

import { logger } from "../logger/index.js";

let io: Server | undefined;

export function registerSocketServer(
  server: Server
): void {
  io = server;
}

interface DisconnectOptions {
  sessionId?: string;
  exceptSessionId?: string;
}

/**
 * Closes live sockets after their database session has been revoked. HTTP
 * authentication already rejects revoked sessions; this prevents an open
 * socket from continuing to receive room broadcasts with a stale identity.
 */
export async function disconnectSocketsForUser(
  userId: string,
  options: DisconnectOptions = {}
): Promise<void> {
  if (!io) {
    return;
  }

  const sockets =
    await io
      .in(`user:${userId}`)
      .fetchSockets();

  for (const socket of sockets) {
    const socketSessionId =
      socket.data.user?.sessionId as
        | string
        | undefined;

    if (
      options.sessionId &&
      socketSessionId !== options.sessionId
    ) {
      continue;
    }

    if (
      options.exceptSessionId &&
      socketSessionId ===
        options.exceptSessionId
    ) {
      continue;
    }

    try {
      socket.disconnect(true);
    } catch (error) {
      logger.error(
        {
          err: error,
          socketId: socket.id,
          userId,
        },
        "Failed to disconnect a revoked socket."
      );
    }
  }
}
