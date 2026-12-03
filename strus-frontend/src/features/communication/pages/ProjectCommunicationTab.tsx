import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import { useParams } from 'react-router-dom';

import { Reply, Send, X } from 'lucide-react';
import toast from 'react-hot-toast';

import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';

import { MessageItem } from '../components/MessageItem';

import { useProjectCommunicationRealtime } from '../hooks/useProjectCommunicationRealtime';
import { useAuthStore } from '../../auth/store/auth.store';
import { useProjectDetail } from '../../project/hooks/useProjectQueries';

import {
  useMarkConversationRead,
  useProjectConversation,
  useProjectConversationMessages,
  useSendProjectMessage,
} from '../hooks/useCommunication';

import type { Message } from '../types/communication.types';

import {
  COMMUNICATION_LIMITS,
  communicationErrorMessage,
  messagePreview,
  type CommunicationRole,
} from '../utils/communication';

export const ProjectCommunicationTab: React.FC = () => {
  const { projectId } = useParams<{
    projectId: string;
  }>();

  const currentUserId = useAuthStore(
    (state) => state.user?.id
  );
  const projectQuery = useProjectDetail(
    projectId || '',
    Boolean(projectId)
  );

  const [content, setContent] = useState('');
  const [replyingTo, setReplyingTo] =
    useState<Message | null>(null);
  const [isNearBottom, setIsNearBottom] = useState(true);

  const messagesContainerRef =
    useRef<HTMLDivElement>(null);
  const messagesEndRef =
    useRef<HTMLDivElement>(null);

  const isNearBottomRef = useRef(true);
  const initialScrollDoneRef = useRef(false);
  const previousMessageCountRef = useRef(0);
  const previousScrollHeightRef =
    useRef<number | null>(null);
  const lastMarkedSequenceRef = useRef(0);

  const conversation = useProjectConversation(
    projectId || ''
  );

  const conversationId = conversation.data?.id;

  useProjectCommunicationRealtime(
    projectId || '',
    conversationId
  );

  const messages = useProjectConversationMessages(
    projectId || '',
    conversationId
  );

  const send = useSendProjectMessage(
    projectId || '',
    conversationId
  );

  const { mutate: markConversationRead } =
    useMarkConversationRead(
      'project',
      projectId || ''
    );

  /*
   * The project creator is the CLIENT participant. Everyone else in a
   * project conversation is a PROFESSIONAL participant. UX-only fallback:
   * the backend remains authoritative for moderation.
   */
  const currentProjectRole: CommunicationRole =
    currentUserId &&
    currentUserId === projectQuery.data?.createdById
      ? 'CLIENT'
      : 'PROFESSIONAL';

  const allMessages =
    messages.data?.pages.flatMap(
      (page) => page.messages
    ) ?? [];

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

  // Reset scroll and read-tracking state when switching projects.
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
    previousMessageCountRef.current =
      allMessages.length;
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
    const previousCount =
      previousMessageCountRef.current;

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
    const previousHeight =
      previousScrollHeightRef.current;

    if (!container || previousHeight === null) {
      return;
    }

    container.scrollTop +=
      container.scrollHeight - previousHeight;
    previousScrollHeightRef.current = null;
  }, [messages.data?.pages.length]);

  const loadOlderMessages = async () => {
    const container = messagesContainerRef.current;

    if (
      !container ||
      !messages.hasNextPage ||
      messages.isFetchingNextPage
    ) {
      return;
    }

    previousScrollHeightRef.current =
      container.scrollHeight;

    try {
      await messages.fetchNextPage();
    } catch {
      previousScrollHeightRef.current = null;
      toast.error(
        'Unable to load older messages.'
      );
    }
  };

  const submit = async () => {
    if (send.isPending) return;

    if (!content.trim()) return;

    if (!conversationId) {
      toast.error(
        'Project conversation is unavailable.'
      );
      return;
    }

    if (
      content.length > COMMUNICATION_LIMITS.MAX_MESSAGE_LENGTH
    ) {
      toast.error('Message cannot exceed 4000 characters.');
      return;
    }

    try {
      isNearBottomRef.current = true;
      setIsNearBottom(true);

      await send.mutateAsync({
        content,
        files: [],
        ...(replyingTo
          ? { replyToMessageId: replyingTo.id }
          : {}),
      });

      setContent('');
      setReplyingTo(null);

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

  if (!projectId) {
    return <Card>Invalid project.</Card>;
  }

  if (conversation.isLoading) {
    return (
      <Card>Loading project conversation…</Card>
    );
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
        <span>Project conversation unavailable.</span>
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
        <span>Unable to load project messages.</span>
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
          borderBottom:
            '1px solid var(--color-border)',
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
            Project conversation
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
          Share project updates, decisions, and delivery
          context with the project team.
        </p>

        <p
          style={{
            marginTop: 8,
            fontSize: 'var(--text-xs)',
            color: 'var(--color-text-secondary)',
          }}
        >
          Attachments are not available in project
          conversations.
        </p>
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
              disabled={
                messages.isFetchingNextPage
              }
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
            currentRole={currentProjectRole}
            scope="project"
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
          borderTop:
            '1px solid var(--color-border)',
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
                Replying to #{replyingTo.sequence}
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
          onChange={(event) =>
            setContent(event.target.value)
          }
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
            border:
              '1px solid var(--color-border)',
            borderRadius: 'var(--radius-md)',
            background: 'var(--color-surface)',
          }}
        />

        <div
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            marginTop: 8,
          }}
        >
          <Button
            size="sm"
            onClick={() => void submit()}
            disabled={send.isPending}
          >
            <Send size={15} />

            {send.isPending
              ? 'Sending…'
              : 'Send'}
          </Button>
        </div>
      </div>
    </Card>
  );
};
