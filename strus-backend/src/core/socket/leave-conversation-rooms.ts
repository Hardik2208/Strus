import { getIO } from "./socket.js";

export async function leaveConversationRooms(
  userId: string,
  conversationId?: string | null
): Promise<void> {
  if (!conversationId) {
    return;
  }

  const sockets = await getIO()
    .in(`user:${userId}`)
    .fetchSockets();

  for (const socket of sockets) {
    socket.leave(`conversation:${conversationId}`);
  }
}
