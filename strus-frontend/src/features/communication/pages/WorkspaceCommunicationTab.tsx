import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';

import {
  Paperclip,
  Reply,
  Send,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';

import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';

import { workspaceService } from '../../workspace/api/workspace.service';
import type {
  WorkspaceRole,
  WorkspaceMember,
} from '../../workspace/types/workspace.types';

import { MessageItem } from '../components/MessageItem';

import { useWorkspaceCommunicationRealtime } from '../hooks/useWorkspaceCommunicationRealtime';
import { useAuthStore } from '../../auth/store/auth.store';

import {
  useMarkConversationRead,
  useSendWorkspaceMessage,
  useWorkspaceConversation,
  useWorkspaceConversationMessages,
} from '../hooks/useCommunication';

import type { Message } from '../types/communication.types';

import {
  ACCEPTED_ATTACHMENT_FILE_TYPES,
  COMMUNICATION_LIMITS,
  communicationErrorMessage,
  messagePreview,
  validateAttachments,
} from '../utils/communication';

import { workspaceMemberRolesKey } from '../utils/communication-keys';

interface WorkspaceCommunicationTabProps {
  memberRole: WorkspaceRole;
}

export const WorkspaceCommunicationTab: React.FC<
  WorkspaceCommunicationTabProps
> = ({ memberRole }) => {
  const { workspaceId } = useParams<{ workspaceId: string }>();
  const currentUserId = useAuthStore(
    (state) => state.user?.id
  );

  const [content, setContent] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [replyingTo, setReplyingTo] =
    useState<Message | null>(null);
  const [isNearBottom, setIsNearBottom] = useState(true);

  const fileInput = useRef<HTMLInputElement>(null);
  const messagesContainerRef =
    useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const isNearBottomRef = useRef(true);
  const initialScrollDoneRef = useRef(false);
  const previousMessageCountRef = useRef(0);
  const previousScrollHeightRef = useRef<number | null>(
    null
  );
  const lastMarkedSequenceRef = useRef(0);

  const conversation = useWorkspaceConversation(
    workspaceId || ''
  );
  const conversationId = conversation.data?.id;

  useWorkspaceCommunicationRealtime(
    workspaceId || '',
    conversationId
  );

  const messages = useWorkspaceConversationMessages(
    workspaceId || '',
    conversationId
  );

  const send = useSendWorkspaceMessage(
    workspaceId || '',
    conversationId
  );

  const { mutate: markConversationRead } =
    useMarkConversationRead(
      'workspace',
      workspaceId || ''
    );

  /*
   * The message API does not provide sender roles, so we resolve them from
   * the existing workspace-members endpoint. Including the propagated role
   * in the key prevents stale role data after a role change.
   */
  const membersQuery = useQuery({
    queryKey: workspaceMemberRolesKey(
      workspaceId || '',
      memberRole
    ),
    enabled: Boolean(workspaceId),
    queryFn: async () => {
      const allMembers: WorkspaceMember[] = [];
      let page = 1;
      let hasNext = true;

      while (hasNext) {
        const response = await workspaceService.getMembers(
          workspaceId!,
          page,
          100
        );

        const result = response.data;

        allMembers.push(...result.members);
        hasNext = result.pagination.hasNext;
        page = result.pagination.page + 1;
      }

      return allMembers;
    },
    staleTime: 60_000,
  });

  const memberRoleByUserId = useMemo(() => {
    const roleMap = new Map<string, WorkspaceRole>();

    membersQuery.data?.forEach((member) => {
      roleMap.set(member.id, member.role);
    });

    return roleMap;
  }, [membersQuery.data]);

  const currentWorkspaceMember = useMemo(
    () =>
      membersQuery.data?.find(
        (member) => member.id === currentUserId
      ),
    [membersQuery.data, currentUserId]
  );

  const effectiveMemberRole: WorkspaceRole =
    currentWorkspaceMember?.role ?? memberRole;

  const allMessages =
    messages.data?.pages.flatMap((page) => page.messages) ??
    [];

  const latestSequence =
    conversation.data?.latestSequence ??
    allMessages[allMessages.length - 1]?.sequence ??
    0;
  const lastReadSequence =
    conversation.data?.lastReadSequence ?? 0;
  const unreadCount = conversation.data?.unreadCount ?? 0;

  const latestOwnMessageId = [...allMessages]
    .reverse()
    .find(
      (message) =>
        message.sender.id === currentUserId &&
        message.status !== 'DELETED'
    )?.id;

  const scrollToBottom = useCallback(
    (behavior: ScrollBehavior = 'auto') => {
      messagesEndRef.current?.scrollIntoView({
        behavior,
        block: 'end',
      });
    },
    []
  );

  const handleMessagesScroll = useCallback(() => {
    const container = messagesContainerRef.current;

    if (!container) return;

    const distanceFromBottom =
      container.scrollHeight -
      container.scrollTop -
      container.clientHeight;

    const nearBottom = distanceFromBottom < 120;

    isNearBottomRef.current = nearBottom;
    setIsNearBottom(nearBottom);
  }, []);

  // Automatically mark the conversation read only while the user is at the
  // newest messages. The backend rejects any attempt to move the pointer back.
  useEffect(() => {
    if (
      !conversationId ||
      !latestSequence ||
      unreadCount <= 0 ||
      !isNearBottom ||
      lastReadSequence >= latestSequence ||
      lastMarkedSequenceRef.current === latestSequence
    ) {
      return;
    }

    const timer = window.setTimeout(() => {
      lastMarkedSequenceRef.current = latestSequence;

      markConversationRead(
        { conversationId, lastReadSequence: latestSequence },
        {
          onError: () => {
            lastMarkedSequenceRef.current = 0;
          },
        }
      );
    }, 600);

    return () => window.clearTimeout(timer);
  }, [
    conversationId,
    latestSequence,
    lastReadSequence,
    unreadCount,
    isNearBottom,
    markConversationRead,
  ]);

  useLayoutEffect(() => {
    initialScrollDoneRef.current = false;
    previousMessageCountRef.current = 0;
    isNearBottomRef.current = true;
    previousScrollHeightRef.current = null;
    lastMarkedSequenceRef.current = 0;
    setIsNearBottom(true);
  }, [conversationId]);

  useLayoutEffect(() => {
    if (
      !conversationId ||
      messages.isLoading ||
      !messages.data?.pages.length ||
      initialScrollDoneRef.current
    ) {
      return;
    }

    scrollToBottom('auto');
    initialScrollDoneRef.current = true;
    previousMessageCountRef.current = allMessages.length;
  }, [
    conversationId,
    messages.isLoading,
    messages.data?.pages.length,
    allMessages.length,
    scrollToBottom,
  ]);

  useLayoutEffect(() => {
    if (!initialScrollDoneRef.current) return;

    const currentCount = allMessages.length;
    const previousCount = previousMessageCountRef.current;

    if (
      currentCount > previousCount &&
      isNearBottomRef.current
    ) {
      scrollToBottom('smooth');
    }

    previousMessageCountRef.current = currentCount;
  }, [allMessages.length, scrollToBottom]);

  useLayoutEffect(() => {
    const container = messagesContainerRef.current;
    const previousHeight = previousScrollHeightRef.current;

    if (!container || previousHeight === null) return;

    container.scrollTop +=
      container.scrollHeight - previousHeight;
    previousScrollHeightRef.current = null;
  }, [messages.data?.pages.length]);

  const handleFileSelection = (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const selectedFiles = Array.from(
      event.target.files ?? []
    );

    if (!selectedFiles.length) return;

    const { accepted, errors } = validateAttachments(
      selectedFiles,
      files
    );

    errors.forEach((error) => toast.error(error));
    if (accepted.length) {
      setFiles((current) => [...current, ...accepted]);
    }

    // Allows selecting the same file again.
    event.target.value = '';
  };

  const removeFile = (index: number) => {
    setFiles((current) =>
      current.filter((_, itemIndex) => itemIndex !== index)
    );
  };

  const loadOlderMessages = async () => {
    const container = messagesContainerRef.current;

    if (
      !container ||
      !messages.hasNextPage ||
      messages.isFetchingNextPage
    ) {
      return;
    }

    previousScrollHeightRef.current = container.scrollHeight;

    try {
      await messages.fetchNextPage();
    } catch {
      previousScrollHeightRef.current = null;
      toast.error('Unable to load older messages.');
    }
  };

  const submit = async () => {
    if (send.isPending) return;

    if (!content.trim() && files.length === 0) return;

    if (!conversationId) {
      toast.error('Workspace conversation is unavailable.');
      return;
    }

    if (
      content.length > COMMUNICATION_LIMITS.MAX_MESSAGE_LENGTH
    ) {
      toast.error('Message cannot exceed 4000 characters.');
      return;
    }

    const validation = validateAttachments(files, []);

    if (validation.errors.length) {
      toast.error(validation.errors[0]!);
      return;
    }

    try {
      isNearBottomRef.current = true;
      setIsNearBottom(true);

      await send.mutateAsync({
        content,
        files,
        ...(replyingTo
          ? { replyToMessageId: replyingTo.id }
          : {}),
      });

      setContent('');
      setFiles([]);
      setReplyingTo(null);

      if (fileInput.current) {
        fileInput.current.value = '';
      }

      requestAnimationFrame(() =>
        scrollToBottom('smooth')
      );
    } catch (error) {
      toast.error(
        communicationErrorMessage(
          error,
          'Unable to send message.'
        )
      );
    }
  };

  if (!workspaceId) {
    return <Card>Invalid workspace.</Card>;
  }

  if (conversation.isLoading) {
    return <Card>Loading workspace conversation…</Card>;
  }

  if (conversation.isError || !conversationId) {
    return (
      <Card
        style={{
          display: 'grid',
          gap: 12,
          justifyItems: 'start',
        }}
      >
        <span>Workspace conversation unavailable.</span>
        <Button
          variant="outline"
          size="sm"
          onClick={() => void conversation.refetch()}
        >
          Retry
        </Button>
      </Card>
    );
  }

  if (messages.isLoading) {
    return <Card>Loading messages…</Card>;
  }

  if (messages.isError) {
    return (
      <Card
        style={{
          display: 'grid',
          gap: 12,
          justifyItems: 'start',
        }}
      >
        <span>Unable to load workspace messages.</span>
        <Button
          variant="outline"
          size="sm"
          onClick={() => void messages.refetch()}
        >
          Retry
        </Button>
      </Card>
    );
  }

  return (
    <Card style={{ overflow: 'hidden' }}>
      <div
        style={{
          padding: 'var(--space-20)',
          borderBottom: '1px solid var(--color-border)',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <h3 style={{ margin: 0 }}>
            Workspace conversation
          </h3>

          {unreadCount > 0 && (
            <span
              style={{
                padding: '2px 8px',
                borderRadius: 999,
                background: 'var(--color-primary-soft)',
                color: 'var(--color-primary)',
                fontSize: 'var(--text-xs)',
                fontWeight: 600,
              }}
            >
              {unreadCount} unread
            </span>
          )}
        </div>

        <p
          style={{
            color: 'var(--color-text-secondary)',
            fontSize: 'var(--text-sm)',
            marginTop: 4,
          }}
        >
          Share updates and coordinate with workspace
          members.
        </p>

        {membersQuery.isError && (
          <div
            style={{
              marginTop: 8,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              fontSize: 'var(--text-xs)',
              color: 'var(--color-text-secondary)',
            }}
          >
            <span>Could not refresh member roles.</span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void membersQuery.refetch()}
            >
              Retry
            </Button>
          </div>
        )}
      </div>

      <div
        ref={messagesContainerRef}
        onScroll={handleMessagesScroll}
        style={{
          minHeight: 360,
          maxHeight: 520,
          overflowY: 'auto',
          padding: 'var(--space-20)',
          display: 'flex',
          flexDirection: 'column',
          gap: 'var(--space-12)',
        }}
      >
        {messages.hasNextPage && (
          <div style={{ textAlign: 'center' }}>
            <Button
              variant="outline"
              size="sm"
              onClick={loadOlderMessages}
              disabled={messages.isFetchingNextPage}
            >
              {messages.isFetchingNextPage
                ? 'Loading older messages…'
                : 'Load older messages'}
            </Button>
          </div>
        )}

        {allMessages.length === 0 && (
          <p
            style={{
              color: 'var(--color-text-secondary)',
              textAlign: 'center',
              margin: 'auto',
            }}
          >
            No messages yet. Start the conversation.
          </p>
        )}

        {allMessages.map((message) => (
          <MessageItem
            key={message.id}
            message={message}
            currentRole={effectiveMemberRole}
            senderRole={memberRoleByUserId.get(
              message.sender.id
            )}
            isUnread={
              message.sequence > lastReadSequence &&
              message.sender.id !== currentUserId
            }
            showReadReceipts={
              message.id === latestOwnMessageId
            }
            onReply={(target) => setReplyingTo(target)}
          />
        ))}

        <div ref={messagesEndRef} />
      </div>

      <div
        style={{
          borderTop: '1px solid var(--color-border)',
          padding: 'var(--space-16)',
        }}
      >
        {replyingTo && (
          <div
            style={{
              marginBottom: 8,
              padding: '8px 10px',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--color-border)',
              background: 'var(--color-surface-subtle)',
              display: 'flex',
              alignItems: 'flex-start',
              gap: 8,
            }}
          >
            <Reply size={15} />

            <div style={{ flex: 1, minWidth: 0 }}>
              <strong style={{ fontSize: 'var(--text-xs)' }}>
                Replying to #
                {replyingTo.sequence}
              </strong>

              <div
                style={{
                  fontSize: 'var(--text-xs)',
                  color: 'var(--color-text-secondary)',
                  overflowWrap: 'anywhere',
                }}
              >
                {messagePreview(replyingTo.content)}
              </div>
            </div>

            <button
              type="button"
              aria-label="Cancel reply"
              onClick={() => setReplyingTo(null)}
              style={{
                border: 0,
                background: 'transparent',
                cursor: 'pointer',
              }}
            >
              <X size={14} />
            </button>
          </div>
        )}

        {files.length > 0 && (
          <div
            style={{
              display: 'flex',
              gap: 8,
              flexWrap: 'wrap',
              marginBottom: 8,
            }}
          >
            {files.map((file, index) => (
              <span
                key={`${file.name}-${index}`}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 'var(--text-xs)',
                  background: 'var(--color-primary-soft)',
                  padding: '4px 8px',
                  borderRadius: 999,
                }}
              >
                {file.name}

                <button
                  type="button"
                  onClick={() => removeFile(index)}
                  aria-label={`Remove ${file.name}`}
                  style={{
                    border: 0,
                    background: 'transparent',
                    cursor: 'pointer',
                  }}
                >
                  <X size={12} />
                </button>
              </span>
            ))}
          </div>
        )}

        {send.isError && (
          <div
            style={{
              marginBottom: 8,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              fontSize: 'var(--text-xs)',
              color: 'var(--color-text-secondary)',
            }}
          >
            <span>
              {communicationErrorMessage(
                send.error,
                'Message could not be sent.'
              )}
            </span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void submit()}
            >
              Retry
            </Button>
          </div>
        )}

        <textarea
          value={content}
          onChange={(event) => setContent(event.target.value)}
          onKeyDown={(event) => {
            if (
              event.key === 'Enter' &&
              !event.shiftKey
            ) {
              event.preventDefault();
              void submit();
            }
          }}
          placeholder="Write a message…"
          rows={3}
          maxLength={
            COMMUNICATION_LIMITS.MAX_MESSAGE_LENGTH
          }
          style={{
            width: '100%',
            resize: 'vertical',
            padding: 'var(--space-12)',
            border: '1px solid var(--color-border)',
            borderRadius: 'var(--radius-md)',
            background: 'var(--color-surface)',
          }}
        />

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            marginTop: 8,
          }}
        >
          <div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => fileInput.current?.click()}
            >
              <Paperclip size={15} />
              Attach
            </Button>

            <input
              ref={fileInput}
              type="file"
              multiple
              hidden
              accept={ACCEPTED_ATTACHMENT_FILE_TYPES}
              onChange={handleFileSelection}
            />

            <p
              style={{
                fontSize: 'var(--text-xs)',
                color: 'var(--color-text-secondary)',
                marginTop: 4,
                marginBottom: 0,
              }}
            >
              Max 5 files · 5 MB each · 25 MB total
            </p>
          </div>

          <Button
            size="sm"
            onClick={() => void submit()}
            disabled={send.isPending}
          >
            <Send size={15} />
            {send.isPending ? 'Sending…' : 'Send'}
          </Button>
        </div>
      </div>
    </Card>
  );
};
