import { useEffect } from 'react';

import {
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query';

import { socketManager } from '../../../core/realtime/socket-manager';
import { SOCKET_EVENTS } from '../../../core/realtime/socket-events';

import { useAuthStore } from '../../auth/store/auth.store';

import type {
  Conversation,
  Message,
  MessagePage,
} from '../types/communication.types';

import {
  appendMessageToFirstPage,
  markMessageDeletedInPages,
  patchMessageInPages,
} from '../utils/communication';

import {
  applyOwnReadEventToConversation,
  applySentMessageToConversation,
  type CommunicationReadEvent,
} from '../utils/communication-cache';

import {
  readReceiptsRootKey,
  workspaceConversationKey,
  workspaceMessagesKey,
} from '../utils/communication-keys';

interface MessageEventPayload {
  message: Message;
}

interface DeletedMessageEventPayload {
  messageId: string;
  conversationId: string;
  deletedAt: string;
}

export const useWorkspaceCommunicationRealtime = (
  workspaceId: string,
  conversationId?: string
) => {
  const queryClient = useQueryClient();
  const currentUserId = useAuthStore(
    (state) => state.user?.id
  );

  useEffect(() => {
    if (!workspaceId || !conversationId) return;

    const messagesKey = workspaceMessagesKey(
      workspaceId,
      conversationId
    );
    const conversationKey =
      workspaceConversationKey(workspaceId);

    const joinConversation = () => {
      socketManager.emit(
        SOCKET_EVENTS.CONVERSATION_JOINED,
        conversationId
      );

      // Socket.IO does not replay events missed while disconnected.
      queryClient.invalidateQueries({ queryKey: messagesKey });
      queryClient.invalidateQueries({
        queryKey: conversationKey,
      });
    };

    socketManager.connect();

    const unsubscribeStatus = socketManager.onStatusChange(
      (status) => {
        if (status === 'connected') joinConversation();
      }
    );

    const unsubscribeMessageSent = socketManager.subscribe(
      SOCKET_EVENTS.MESSAGE_SENT,
      (event) => {
        const { message } = event.data as MessageEventPayload;

        if (
          !message ||
          message.conversationId !== conversationId
        ) {
          return;
        }

        queryClient.setQueryData<InfiniteData<MessagePage>>(
          messagesKey,
          (oldData) =>
            oldData
              ? {
                  ...oldData,
                  pages: appendMessageToFirstPage(
                    oldData.pages,
                    message
                  ),
                }
              : oldData
        );

        queryClient.setQueryData<Conversation>(
          conversationKey,
          (oldData) =>
            applySentMessageToConversation(
              oldData,
              message,
              currentUserId
            )
        );
      }
    );

    const unsubscribeMessageUpdated = socketManager.subscribe(
      SOCKET_EVENTS.MESSAGE_UPDATED,
      (event) => {
        const { message } = event.data as MessageEventPayload;

        if (
          !message ||
          message.conversationId !== conversationId
        ) {
          return;
        }

        queryClient.setQueryData<InfiniteData<MessagePage>>(
          messagesKey,
          (oldData) =>
            oldData
              ? {
                  ...oldData,
                  pages: patchMessageInPages(
                    oldData.pages,
                    message
                  ),
                }
              : oldData
        );
      }
    );

    const unsubscribeMessageDeleted = socketManager.subscribe(
      SOCKET_EVENTS.MESSAGE_DELETED,
      (event) => {
        const payload =
          event.data as DeletedMessageEventPayload;

        if (
          !payload?.messageId ||
          payload.conversationId !== conversationId
        ) {
          return;
        }

        queryClient.setQueryData<InfiniteData<MessagePage>>(
          messagesKey,
          (oldData) =>
            oldData
              ? {
                  ...oldData,
                  pages: markMessageDeletedInPages(
                    oldData.pages,
                    payload.messageId,
                    payload.deletedAt
                  ),
                }
              : oldData
        );

        queryClient.invalidateQueries({
          queryKey: conversationKey,
        });
      }
    );

    const unsubscribeMessageRead = socketManager.subscribe(
      SOCKET_EVENTS.MESSAGE_READ,
      (event) => {
        const payload = event.data as CommunicationReadEvent;

        if (
          !payload ||
          payload.conversationId !== conversationId
        ) {
          return;
        }

        queryClient.setQueryData<Conversation>(
          conversationKey,
          (oldData) =>
            applyOwnReadEventToConversation(
              oldData,
              payload,
              currentUserId
            )
        );

        if (payload.userId !== currentUserId) {
          queryClient.invalidateQueries({
            queryKey: readReceiptsRootKey,
          });
        }
      }
    );

    return () => {
      unsubscribeStatus();
      unsubscribeMessageSent();
      unsubscribeMessageUpdated();
      unsubscribeMessageDeleted();
      unsubscribeMessageRead();

      socketManager.emit(
        SOCKET_EVENTS.CONVERSATION_LEFT,
        conversationId
      );
    };
  }, [workspaceId, conversationId, currentUserId, queryClient]);
};
