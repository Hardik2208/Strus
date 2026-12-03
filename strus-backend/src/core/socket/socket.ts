import type { Server as HttpServer } from "http";

import { Server } from "socket.io";

import { logger } from "../logger/index.js";
import {
  ALLOWED_FRONTEND_ORIGINS,
  CORS_ALLOWED_HEADERS,
  CORS_ALLOWED_METHODS,
  isAllowedFrontendOrigin,
} from "../config/frontend-origins.js";
import {
  connectRedis,
  connectRedisSubscriber,
  redis,
  redisSubscriber,
} from "../cache/redis.js";

import { WorkspaceRepository } from "../../modules/workspace/repositories/workspace.repository.js";
import { ConversationRepository } from "../../modules/communication/repositories/conversation.repository.js";

import {
  authenticateSocket,
  isSocketSessionStillAuthorized,
} from "./socket-auth.js";
import { registerSocketServer, disconnectSocketsForUser } from "./socket-registry.js";
import { SocketEvents } from "./socket-events.js";
import {
  parseConversationId,
  parseSocketBroadcast,
} from "./socket-validation.js";
import { socketRateLimit } from "../rate-limit/socket-rate-limit.js";

let io: Server;
let subscriberReady = false;

export const SOCKET_BROADCAST_CHANNEL =
  "strus:socket-broadcasts";

/**
 * Cross-instance user disconnect channel. Each API instance subscribes and
 * closes its own sockets for the user; Socket.IO's default in-memory adapter
 * cannot enumerate sockets owned by another process.
 */
export const SOCKET_USER_DISCONNECT_CHANNEL =
  "strus:socket-user-disconnects";

const USER_DISCONNECT_UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const SOCKET_SESSION_RECHECK_MS =
  60_000;

export interface SocketBroadcast {
  room: string;
  event: string;
  payload: unknown;
}

/**
 * Publishes a socket message through Redis so API instances and standalone
 * workers can all reach connected clients without sharing process memory.
 */
export async function publishSocketBroadcast(
  broadcast: SocketBroadcast
): Promise<void> {
  const validated = parseSocketBroadcast(broadcast);

  if (!validated) {
    throw new Error("Invalid socket broadcast payload.");
  }

  if (!redis.isOpen) {
    await connectRedis();
  }

  await redis.publish(
    SOCKET_BROADCAST_CHANNEL,
    JSON.stringify(validated)
  );
}

/**
 * Tells every API instance to close its live sockets for one user. The local
 * instance is also disconnected directly by the caller; this message covers
 * other instances. It is deliberately a small, validated payload rather than
 * a general-purpose command channel.
 */
export async function publishSocketUserDisconnect(
  userId: string
): Promise<void> {
  if (!USER_DISCONNECT_UUID_PATTERN.test(userId)) {
    throw new Error("Invalid user id for socket disconnect.");
  }

  if (!redis.isOpen) {
    await connectRedis();
  }

  await redis.publish(
    SOCKET_USER_DISCONNECT_CHANNEL,
    JSON.stringify({ userId })
  );
}

function parseSocketUserDisconnect(
  message: string
): string | null {
  try {
    const parsed = JSON.parse(message) as {
      userId?: unknown;
    };

    return typeof parsed.userId === "string" &&
      USER_DISCONNECT_UUID_PATTERN.test(parsed.userId)
      ? parsed.userId
      : null;
  } catch {
    return null;
  }
}

export function isSocketInitialized(): boolean {
  return Boolean(io);
}

export function initializeSocket(
  server: HttpServer
): Server {
  io = new Server(server, {
    // Socket.IO has its own CORS stack. Keep it on the same explicit
    // allowlist as the HTTP API so both frontends behave consistently.
    cors: {
      origin(origin, callback) {
        callback(
          null,
          isAllowedFrontendOrigin(
            origin,
            ALLOWED_FRONTEND_ORIGINS
          )
        );
      },
      // Socket authentication uses the handshake bearer token, not cookies.
      credentials: false,
      methods: [...CORS_ALLOWED_METHODS],
      allowedHeaders: [...CORS_ALLOWED_HEADERS],
    },
  });

  registerSocketServer(io);

  io.use(authenticateSocket);

  io.on(
    "connection",
    async (socket) => {
      const userId =
        socket.data.user.id;

      let sessionCheck:
        | NodeJS.Timeout
        | null = null;

      try {
        // ==========================================
        // Personal Room
        // ==========================================

        socket.join(
          `user:${userId}`
        );

        // ==========================================
        // Workspace Rooms
        // ==========================================

        const workspaces =
          await WorkspaceRepository.findWorkspaceIds(
            userId
          );

        for (const workspace of workspaces) {
          socket.join(
            `workspace:${workspace.workspaceId}`
          );
        }

        logger.info(
          {
            socketId: socket.id,
            userId,
            workspaces:
              workspaces.length,
          },
          "Socket connected."
        );
      } catch (error) {
        logger.error(
          {
            error,
            socketId: socket.id,
            userId,
          },
          "Failed to initialize socket."
        );

        socket.disconnect(true);

        return;
      }

      // ==========================================
      // Periodic Session Authorization
      // ==========================================

      sessionCheck = setInterval(
        async () => {
          try {
            const stillAuthorized =
              await isSocketSessionStillAuthorized(
                userId,
                socket.data.user.sessionId
              );

            if (!stillAuthorized) {
              socket.disconnect(true);
            }
          } catch (error) {
            logger.error(
              {
                error,
                socketId: socket.id,
                userId,
              },
              "Failed to recheck socket session."
            );
          }
        },
        SOCKET_SESSION_RECHECK_MS
      );

      sessionCheck.unref?.();

      // ==========================================
      // Join Conversation
      // ==========================================

      socket.on(
        SocketEvents.CONVERSATION_JOINED,
        async (
          value: unknown
        ) => {
          const conversationId =
            parseConversationId(value);

          if (!conversationId) {
            logger.warn(
              { userId },
              "Invalid conversation join payload."
            );

            return;
          }

          try {
            const rateAllowed =
              await socketRateLimit(
                userId,
                {
                  key: "socket:conversation:join",
                  maxRequests: 30,
                  windowSeconds: 60,
                }
              ).then(
                () => true,
                () => false
              );

            if (!rateAllowed) {
              logger.warn(
                { userId, conversationId },
                "Conversation join rate limit exceeded."
              );

              return;
            }

            const stillAuthorized =
              await isSocketSessionStillAuthorized(
                userId,
                socket.data.user.sessionId
              );

            if (!stillAuthorized) {
              socket.disconnect(true);

              return;
            }

            const conversation =
              await ConversationRepository.findAccessibleConversation(
                conversationId,
                userId
              );

            if (!conversation) {
              logger.warn(
                {
                  userId,
                  conversationId,
                },
                "Unauthorized conversation join."
              );

              return;
            }

            socket.join(
              `conversation:${conversationId}`
            );

            logger.info(
              {
                socketId: socket.id,
                userId,
                conversationId,
              },
              "Conversation joined."
            );
          } catch (error) {
            logger.error(
              {
                error,
                socketId: socket.id,
                userId,
                conversationId,
              },
              "Failed to join conversation."
            );
          }
        }
      );

      // ==========================================
      // Leave Conversation
      // ==========================================

      socket.on(
        SocketEvents.CONVERSATION_LEFT,
        async (
          value: unknown
        ) => {
          const conversationId =
            parseConversationId(value);

          if (!conversationId) {
            logger.warn(
              { userId },
              "Invalid conversation leave payload."
            );

            return;
          }

          const room =
            `conversation:${conversationId}`;

          try {
            const rateAllowed =
              await socketRateLimit(
                userId,
                {
                  key: "socket:conversation:leave",
                  maxRequests: 30,
                  windowSeconds: 60,
                }
              ).then(
                () => true,
                () => false
              );

            if (!rateAllowed) {
              socket.leave(room);
              logger.warn(
                { userId, conversationId },
                "Conversation leave rate limit exceeded."
              );

              return;
            }

            const stillAuthorized =
              await isSocketSessionStillAuthorized(
                userId,
                socket.data.user.sessionId
              );

            if (!stillAuthorized) {
              socket.leave(room);
              socket.disconnect(true);

              return;
            }

            const conversation =
              await ConversationRepository.findAccessibleConversation(
                conversationId,
                userId
              );

            // Leaving is always safe, even when access was revoked. Clear
            // stale membership immediately instead of waiting for forced
            // cleanup, but report the attempt for observability.
            socket.leave(room);

            if (!conversation) {
              logger.warn(
                {
                  socketId: socket.id,
                  userId,
                  conversationId,
                },
                "Unauthorized conversation leave."
              );

              return;
            }

            logger.info(
              {
                socketId: socket.id,
                userId,
                conversationId,
              },
              "Conversation left."
            );
          } catch (error) {
            socket.leave(room);

            logger.error(
              {
                error,
                socketId: socket.id,
                userId,
                conversationId,
              },
              "Failed to leave conversation."
            );
          }
        }
      );

      // ==========================================
      // Disconnect
      // ==========================================

      socket.on(
        "disconnect",
        (reason) => {
          if (sessionCheck) {
            clearInterval(sessionCheck);
            sessionCheck = null;
          }

          logger.info(
            {
              socketId: socket.id,
              userId,
              reason,
            },
            "Socket disconnected."
          );
        }
      );
    }
  );

  if (!subscriberReady) {
    subscriberReady = true;

    void (async () => {
      try {
        await connectRedisSubscriber();

        await redisSubscriber.subscribe(
          SOCKET_BROADCAST_CHANNEL,
          (message) => {
            try {
              const broadcast =
                parseSocketBroadcast(
                  JSON.parse(message)
                );

              if (!broadcast) {
                throw new Error(
                  "Invalid socket broadcast shape."
                );
              }

              io
                .to(broadcast.room)
                .emit(
                  broadcast.event,
                  broadcast.payload
                );
            } catch (error) {
              logger.error(
                { error },
                "Invalid socket broadcast payload."
              );
            }
          }
        );

        await redisSubscriber.subscribe(
          SOCKET_USER_DISCONNECT_CHANNEL,
          (message) => {
            const userId =
              parseSocketUserDisconnect(message);

            if (!userId) {
              logger.warn(
                "Invalid socket user disconnect payload."
              );

              return;
            }

            void disconnectSocketsForUser(userId).catch(
              (error) => {
                logger.error(
                  { error, userId },
                  "Failed to disconnect sockets for a suspended user."
                );
              }
            );
          }
        );
      } catch (error) {
        subscriberReady = false;

        logger.error(
          { error },
          "Failed to subscribe to socket broadcasts."
        );
      }
    })();
  }

  return io;
}

export function getIO(): Server {
  if (!io) {
    throw new Error(
      "Socket.IO not initialized."
    );
  }

  return io;
}