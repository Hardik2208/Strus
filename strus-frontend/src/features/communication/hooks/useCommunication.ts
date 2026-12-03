import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';

import { communicationService } from '../api/communication.service';
import type {
  Conversation,
  ReadReceipt,
} from '../types/communication.types';

import { calculateUnreadCount } from '../utils/communication';

import {
  communicationRootKey,
  projectConversationKey,
  projectMessagesKey,
  readReceiptsKey,
  workspaceConversationKey,
  workspaceMessagesKey,
} from '../utils/communication-keys';

export type CommunicationScope = 'workspace' | 'project';

// ------------------------------------------
// Workspace Communication
// ------------------------------------------

export const useWorkspaceConversation = (workspaceId: string) =>
  useQuery({
    queryKey: workspaceConversationKey(workspaceId),
    queryFn: async () =>
      (await communicationService.getWorkspaceConversation(workspaceId)).data,
    enabled: Boolean(workspaceId),
  });

export const useWorkspaceConversationMessages = (
  workspaceId: string,
  conversationId?: string
) =>
  useInfiniteQuery({
    queryKey: workspaceMessagesKey(workspaceId, conversationId ?? ''),
    initialPageParam: undefined as number | undefined,
    queryFn: async ({ pageParam }) =>
      (
        await communicationService.getMessages(
          conversationId!,
          pageParam
        )
      ).data,
    getNextPageParam: (lastPage) =>
      lastPage.pagination.hasMore
        ? lastPage.pagination.nextCursor ?? undefined
        : undefined,
    enabled: Boolean(workspaceId && conversationId),
  });

export const useSendWorkspaceMessage = (
  workspaceId: string,
  conversationId?: string
) => {
  const client = useQueryClient();

  return useMutation({
    mutationFn: communicationService.sendMessage.bind(
      null,
      conversationId!
    ),
    onSuccess: () => {
      client.invalidateQueries({
        queryKey: workspaceMessagesKey(
          workspaceId,
          conversationId ?? ''
        ),
      });

      client.invalidateQueries({
        queryKey: workspaceConversationKey(workspaceId),
      });
    },
  });
};

// ------------------------------------------
// Project Communication
// ------------------------------------------

export const useProjectConversation = (projectId: string) =>
  useQuery({
    queryKey: projectConversationKey(projectId),
    queryFn: async () =>
      (await communicationService.getProjectConversation(projectId)).data,
    enabled: Boolean(projectId),
  });

export const useProjectConversationMessages = (
  projectId: string,
  conversationId?: string
) =>
  useInfiniteQuery({
    queryKey: projectMessagesKey(projectId, conversationId ?? ''),
    initialPageParam: undefined as number | undefined,
    queryFn: async ({ pageParam }) =>
      (
        await communicationService.getMessages(
          conversationId!,
          pageParam
        )
      ).data,
    getNextPageParam: (lastPage) =>
      lastPage.pagination.hasMore
        ? lastPage.pagination.nextCursor ?? undefined
        : undefined,
    enabled: Boolean(projectId && conversationId),
  });

export const useSendProjectMessage = (
  projectId: string,
  conversationId?: string
) => {
  const client = useQueryClient();

  return useMutation({
    mutationFn: communicationService.sendMessage.bind(
      null,
      conversationId!
    ),
    onSuccess: () => {
      client.invalidateQueries({
        queryKey: projectMessagesKey(
          projectId,
          conversationId ?? ''
        ),
      });

      client.invalidateQueries({
        queryKey: projectConversationKey(projectId),
      });
    },
  });
};

// ------------------------------------------
// Shared Message Management
// ------------------------------------------

export const useEditMessage = () => {
  const client = useQueryClient();

  return useMutation({
    mutationFn: ({
      messageId,
      content,
    }: {
      messageId: string;
      content: string;
    }) => communicationService.editMessage(messageId, content),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: communicationRootKey });
    },
  });
};

export const useDeleteMessage = () => {
  const client = useQueryClient();

  return useMutation({
    mutationFn: (messageId: string) =>
      communicationService.deleteMessage(messageId),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: communicationRootKey });
    },
  });
};

/**
 * Automatically records the highest sequence the user has actually viewed.
 * The backend enforces monotonicity; this optimistic update only removes the
 * unread badge sooner.
 */
export const useMarkConversationRead = (
  scope: CommunicationScope,
  scopeId: string
) => {
  const client = useQueryClient();

  const conversationKey =
    scope === 'workspace'
      ? workspaceConversationKey(scopeId)
      : projectConversationKey(scopeId);

  return useMutation({
    mutationFn: ({
      conversationId,
      lastReadSequence,
    }: {
      conversationId: string;
      lastReadSequence: number;
    }) =>
      communicationService.markRead(
        conversationId,
        lastReadSequence
      ),
    onSuccess: (_response, variables) => {
      client.setQueryData<Conversation>(
        conversationKey,
        (current) =>
          current
            ? {
                ...current,
                lastReadSequence: variables.lastReadSequence,
                unreadCount: calculateUnreadCount(
                  current.latestSequence,
                  variables.lastReadSequence
                ),
              }
            : current
      );
    },
  });
};

export const useReadReceipts = (
  messageId: string | undefined,
  enabled = true
) =>
  useQuery<ReadReceipt[]>({
    queryKey: readReceiptsKey(messageId ?? ''),
    queryFn: async () =>
      (await communicationService.getReadReceipts(messageId!)).data,
    enabled: Boolean(messageId) && enabled,
    staleTime: 15_000,
  });
