import { ConversationStatus } from "../../../generated/prisma/enums.js";
import type { Prisma } from "../../../generated/prisma/client.js";

export function canReadConversationHistory(
  status: ConversationStatus
): boolean {
  return (
    status === ConversationStatus.ACTIVE ||
    status === ConversationStatus.READ_ONLY
  );
}

/**
 * Read pointers are sequence-based and must never move backwards.
 */
export function shouldAdvanceReadSequence(
  current: number | null,
  requested: number
): boolean {
  return current === null || requested > current;
}

/**
 * Database-side form of the non-decreasing read rule. The conditional update
 * remains atomic, so concurrent readers cannot regress the stored sequence.
 */
export function buildReadAdvanceWhere(
  conversationId: string,
  userId: string,
  requested: number
): Prisma.ConversationParticipantWhereInput {
  return {
    conversationId,
    userId,
    OR: [
      { lastReadSequence: null },
      { lastReadSequence: { lt: requested } },
    ],
  };
}
