import type {
  Conversation,
  Message,
  ReadReceipt,
} from '../types/communication.types';

import {
  calculateUnreadCount,
  shouldAdvanceReadSequence,
} from './communication';

export interface CommunicationReadEvent {
  conversationId: string;
  userId: string;
  lastReadSequence: number;
  readAt: string;
}

/**
 * Apply our own read event to the cached conversation summary. Events from
 * other participants affect their receipt rows, not our unread pointer.
 */
export const applyOwnReadEventToConversation = (
  conversation: Conversation | undefined,
  event: CommunicationReadEvent,
  currentUserId: string | undefined
): Conversation | undefined => {
  if (
    !conversation ||
    !currentUserId ||
    event.conversationId !== conversation.id ||
    event.userId !== currentUserId
  ) {
    return conversation;
  }

  const nextLastReadSequence = shouldAdvanceReadSequence(
    conversation.lastReadSequence,
    event.lastReadSequence
  )
    ? event.lastReadSequence
    : conversation.lastReadSequence;

  return {
    ...conversation,
    lastReadSequence: nextLastReadSequence,
    unreadCount: calculateUnreadCount(
      conversation.latestSequence,
      nextLastReadSequence
    ),
  };
};

/**
 * Keep the conversation summary consistent when a realtime message arrives.
 * Incoming messages increase unread state; our own sends do not.
 */
export const applySentMessageToConversation = (
  conversation: Conversation | undefined,
  message: Message,
  currentUserId: string | undefined
): Conversation | undefined => {
  if (!conversation || message.conversationId !== conversation.id) {
    return conversation;
  }

  const latestSequence = shouldAdvanceReadSequence(
    conversation.latestSequence,
    message.sequence
  )
    ? message.sequence
    : conversation.latestSequence;

  const isOwnMessage =
    Boolean(currentUserId) && message.sender.id === currentUserId;

  return {
    ...conversation,
    latestSequence,
    lastActivityAt: message.createdAt,
    unreadCount: isOwnMessage
      ? conversation.unreadCount
      : calculateUnreadCount(
          latestSequence,
          conversation.lastReadSequence
        ),
    lastMessage: {
      id: message.id,
      sequence: message.sequence,
      content: message.content ?? '',
      createdAt: message.createdAt,
      sender: {
        id: message.sender.id,
        profile: {
          firstName: message.sender.firstName ?? null,
          lastName: message.sender.lastName ?? null,
          avatarUrl: message.sender.avatarUrl ?? null,
        },
      },
    },
  };
};

/** Receipts list includes the reader; UI counts only other participants. */
export const visibleReadReceipts = (
  receipts: readonly ReadReceipt[],
  currentUserId: string | undefined
): ReadReceipt[] =>
  receipts.filter(
    (receipt) =>
      Boolean(receipt.readAt) &&
      (!currentUserId || receipt.id !== currentUserId)
  );

export const readReceiptName = (receipt: ReadReceipt): string => {
  const fullName = [receipt.firstName, receipt.lastName]
    .filter(Boolean)
    .join(' ')
    .trim();

  return fullName || receipt.username || 'Workspace member';
};
