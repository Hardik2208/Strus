import { MessageStatus } from "../../../generated/prisma/enums.js";

export interface ReplyTargetState {
  conversationId: string;
  deletedAt: Date | null;
  status: MessageStatus;
}

/**
 * Reply targets must exist, belong to the same conversation and not be
 * deleted. The database query is the authority; this pure helper keeps the
 * decision testable without a live database.
 */
export function isReplyTargetValid(
  target: ReplyTargetState | null | undefined,
  conversationId: string
): boolean {
  return Boolean(
    target &&
      target.conversationId === conversationId &&
      target.deletedAt === null &&
      target.status !== MessageStatus.DELETED
  );
}
