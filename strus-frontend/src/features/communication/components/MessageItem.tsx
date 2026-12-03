import React, { useState } from 'react';

import {
  Check,
  Copy,
  Eye,
  MoreHorizontal,
  Pencil,
  Reply,
  Trash2,
  X,
} from 'lucide-react';

import toast from 'react-hot-toast';

import { Button } from '../../../components/ui/Button';
import { useAuthStore } from '../../auth/store/auth.store';

import type {
  ConversationParticipantPreview,
  Message,
} from '../types/communication.types';

import { MessageAttachmentItem } from './MessageAttachmentItem';

import {
  canDeleteMessage,
  canEditMessage,
  COMMUNICATION_LIMITS,
  communicationErrorMessage,
  messagePreview,
  type CommunicationRole,
} from '../utils/communication';

import {
  readReceiptName,
  visibleReadReceipts,
} from '../utils/communication-cache';

import {
  useDeleteMessage,
  useEditMessage,
  useReadReceipts,
} from '../hooks/useCommunication';

interface MessageItemProps {
  message: Message;
  currentRole: CommunicationRole;
  senderRole?: CommunicationRole;
  scope?: 'workspace' | 'project';
  onReply?: (message: Message) => void;
  showReadReceipts?: boolean;
  isUnread?: boolean;
}

const participantName = (
  participant: ConversationParticipantPreview | undefined
): string => {
  if (!participant) return 'Unknown member';

  const fullName = [participant.firstName, participant.lastName]
    .filter(Boolean)
    .join(' ')
    .trim();

  return (
    fullName ||
    participant.username ||
    'Workspace member'
  );
};

export const MessageItem: React.FC<MessageItemProps> = ({
  message,
  currentRole,
  senderRole,
  scope = 'workspace',
  onReply,
  showReadReceipts = false,
  isUnread = false,
}) => {
  const currentUserId = useAuthStore(
    (state) => state.user?.id
  );

  const editMutation = useEditMessage();
  const deleteMutation = useDeleteMessage();

  const [menuOpen, setMenuOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editedContent, setEditedContent] = useState(
    message.content ?? ''
  );
  const [receiptsOpen, setReceiptsOpen] = useState(false);

  const normalizedCurrentRole =
    String(currentRole).toUpperCase() as CommunicationRole;
  const normalizedSenderRole = senderRole
    ? (String(senderRole).toUpperCase() as CommunicationRole)
    : undefined;

  const isDeleted = message.status === 'DELETED';

  const isOwnMessage =
    Boolean(currentUserId) &&
    message.sender.id === currentUserId;

  const receiptsQuery = useReadReceipts(
    message.id,
    showReadReceipts && isOwnMessage && !isDeleted
  );

  const canEdit =
    canEditMessage({
      isOwnMessage,
      status: message.status,
      hasContent: Boolean(message.content?.trim()),
    });

  // UX only. The backend is authoritative for message deletion.
  const canDelete =
    !isDeleted &&
    canDeleteMessage({
      scope,
      isOwnMessage,
      currentRole: normalizedCurrentRole,
      senderRole: normalizedSenderRole,
    });

  const hasMessageContent = Boolean(message.content?.trim());
  const hasAttachments = message.attachments.length > 0;

  const hasMenuActions =
    canEdit || canDelete || hasMessageContent || !isDeleted;

  const senderName = participantName(message.sender);
  const replySenderName = participantName(
    message.replyTo?.sender
  );

  const wasEdited =
    !isDeleted &&
    (message.status === 'EDITED' ||
      new Date(message.updatedAt).getTime() >
        new Date(message.createdAt).getTime());

  const receipts = visibleReadReceipts(
    receiptsQuery.data ?? [],
    currentUserId
  );

  const saveEdit = async () => {
    const trimmedContent = editedContent.trim();

    if (!trimmedContent) {
      toast.error('Message cannot be empty.');
      return;
    }

    try {
      await editMutation.mutateAsync({
        messageId: message.id,
        content: trimmedContent,
      });

      setIsEditing(false);
      toast.success('Message updated.');
    } catch (error) {
      toast.error(
        communicationErrorMessage(
          error,
          'Unable to update message.'
        )
      );
    }
  };

  const confirmDelete = async () => {
    if (!canDelete) return;

    const confirmed = window.confirm(
      'Delete this message? This action cannot be undone.'
    );

    if (!confirmed) return;

    try {
      await deleteMutation.mutateAsync(message.id);
      setMenuOpen(false);
      toast.success('Message deleted.');
    } catch (error) {
      toast.error(
        communicationErrorMessage(
          error,
          'Unable to delete message.'
        )
      );
    }
  };

  const copyMessage = async () => {
    if (!message.content) return;

    try {
      await navigator.clipboard.writeText(message.content);
      setMenuOpen(false);
      toast.success('Message copied.');
    } catch {
      toast.error('Unable to copy message.');
    }
  };

  return (
    <article
      style={{
        padding: 'var(--space-12)',
        borderRadius: 'var(--radius-md)',
        background: 'var(--color-surface-subtle)',
        border: '1px solid var(--color-border)',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <div
          style={{
            minWidth: 0,
            fontSize: 'var(--text-xs)',
            color: 'var(--color-text-muted)',
            marginBottom: 8,
          }}
        >
          <strong
            style={{ color: 'var(--color-text-primary)' }}
          >
            {senderName}
          </strong>

          {' · '}

          {new Date(message.createdAt).toLocaleString()}

          {wasEdited && (
            <span
              style={{ marginLeft: 6, fontStyle: 'italic' }}
            >
              (edited)
            </span>
          )}

          {isUnread && (
            <span
              style={{
                marginLeft: 8,
                padding: '1px 6px',
                borderRadius: 999,
                background: 'var(--color-primary-soft)',
                color: 'var(--color-primary)',
                fontWeight: 600,
              }}
            >
              New
            </span>
          )}
        </div>

        {hasMenuActions && (
          <div
            style={{ position: 'relative', flexShrink: 0 }}
          >
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label="Message actions"
              aria-expanded={menuOpen}
              onClick={() =>
                setMenuOpen((open) => !open)
              }
            >
              <MoreHorizontal size={17} />
            </Button>

            {menuOpen && (
              <div
                role="menu"
                style={{
                  position: 'absolute',
                  right: 0,
                  top: '100%',
                  zIndex: 20,
                  minWidth: 170,
                  padding: 6,
                  display: 'grid',
                  gap: 4,
                  background: 'var(--color-surface)',
                  border: '1px solid var(--color-border)',
                  borderRadius: 'var(--radius-md)',
                  boxShadow: 'var(--shadow-md)',
                }}
              >
                {!isDeleted && onReply && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onReply(message);
                      setMenuOpen(false);
                    }}
                    style={menuItemStyle}
                  >
                    <Reply size={14} />
                    Reply
                  </button>
                )}

                {canEdit && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setEditedContent(
                        message.content ?? ''
                      );
                      setIsEditing(true);
                      setMenuOpen(false);
                    }}
                    style={menuItemStyle}
                  >
                    <Pencil size={14} />
                    Edit message
                  </button>
                )}

                {hasMessageContent && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void copyMessage()}
                    style={menuItemStyle}
                  >
                    <Copy size={14} />
                    Copy message
                  </button>
                )}

                {canDelete && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void confirmDelete()}
                    disabled={deleteMutation.isPending}
                    style={{
                      ...menuItemStyle,
                      color: '#dc2626',
                    }}
                  >
                    <Trash2 size={14} />
                    {deleteMutation.isPending
                      ? 'Deleting…'
                      : 'Delete message'}
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {isDeleted ? (
        <p
          style={{
            margin: 0,
            color: 'var(--color-text-muted)',
            fontStyle: 'italic',
          }}
        >
          This message was deleted.
        </p>
      ) : isEditing ? (
        <div style={{ display: 'grid', gap: 8 }}>
          <textarea
            autoFocus
            value={editedContent}
            onChange={(event) =>
              setEditedContent(event.target.value)
            }
            rows={3}
            maxLength={COMMUNICATION_LIMITS.MAX_MESSAGE_LENGTH}
            aria-label="Edit message"
            onKeyDown={(event) => {
              if (
                event.key === 'Enter' &&
                !event.shiftKey
              ) {
                event.preventDefault();
                void saveEdit();
              }

              if (event.key === 'Escape') {
                setIsEditing(false);
                setEditedContent(message.content ?? '');
              }
            }}
            style={{
              width: '100%',
              resize: 'vertical',
              padding: 'var(--space-12)',
              border: '1px solid var(--color-border)',
              borderRadius: 'var(--radius-md)',
              background: 'var(--color-surface)',
              color: 'var(--color-text-primary)',
              font: 'inherit',
            }}
          />

          <div
            style={{
              display: 'flex',
              justifyContent: 'flex-end',
              gap: 8,
            }}
          >
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setIsEditing(false);
                setEditedContent(message.content ?? '');
              }}
              disabled={editMutation.isPending}
            >
              <X size={14} />
              Cancel
            </Button>

            <Button
              type="button"
              size="sm"
              onClick={() => void saveEdit()}
              disabled={
                editMutation.isPending ||
                !editedContent.trim()
              }
            >
              <Check size={14} />
              {editMutation.isPending ? 'Saving…' : 'Save'}
            </Button>
          </div>
        </div>
      ) : (
        <>
          {message.replyTo && (
            <div
              style={{
                marginBottom: 8,
                padding: '6px 10px',
                borderLeft: '3px solid var(--color-primary)',
                borderRadius: 4,
                background: 'var(--color-surface)',
                fontSize: 'var(--text-xs)',
                color: 'var(--color-text-secondary)',
              }}
            >
              <strong
                style={{ color: 'var(--color-text-primary)' }}
              >
                {replySenderName}
              </strong>

              {' · #'}
              {message.replyTo.sequence}

              <div style={{ marginTop: 2 }}>
                {messagePreview(message.replyTo.content)}
              </div>
            </div>
          )}

          {message.content && (
            <div
              style={{
                whiteSpace: 'pre-wrap',
                overflowWrap: 'anywhere',
              }}
            >
              {message.content}
            </div>
          )}

          {hasAttachments &&
            message.attachments.map((attachment) => (
              <MessageAttachmentItem
                key={attachment.id}
                attachment={attachment}
                messageId={message.id}
              />
            ))}
        </>
      )}

      {showReadReceipts && isOwnMessage && !isDeleted && (
        <div
          style={{
            marginTop: 8,
            fontSize: 'var(--text-xs)',
            color: 'var(--color-text-secondary)',
          }}
        >
          <button
            type="button"
            onClick={() => {
              setReceiptsOpen((open) => !open);
              void receiptsQuery.refetch();
            }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              border: 0,
              background: 'transparent',
              color: 'inherit',
              cursor: 'pointer',
              font: 'inherit',
            }}
            aria-expanded={receiptsOpen}
          >
            <Eye size={13} />

            {receiptsQuery.isLoading
              ? 'Loading receipts…'
              : receipts.length > 0
                ? `Seen by ${receipts.length}`
                : 'Sent'}
          </button>

          {receiptsOpen && (
            <div
              style={{
                marginTop: 6,
                padding: 8,
                borderRadius: 'var(--radius-md)',
                border: '1px solid var(--color-border)',
                background: 'var(--color-surface)',
                display: 'grid',
                gap: 4,
              }}
            >
              {receiptsQuery.isError ? (
                <>
                  <span>Read receipts unavailable.</span>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      void receiptsQuery.refetch()
                    }
                  >
                    Retry
                  </Button>
                </>
              ) : receipts.length === 0 ? (
                <span>No one else has read this yet.</span>
              ) : (
                receipts.map((receipt) => (
                  <span key={receipt.id}>
                    {readReceiptName(receipt)} ·{' '}
                    {receipt.readAt
                      ? new Date(
                          receipt.readAt
                        ).toLocaleString()
                      : ''}
                  </span>
                ))
              )}
            </div>
          )}
        </div>
      )}
    </article>
  );
};

const menuItemStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  width: '100%',
  padding: '8px 10px',
  border: 0,
  borderRadius: 6,
  background: 'transparent',
  color: 'var(--color-text-primary)',
  textAlign: 'left',
  font: 'inherit',
  fontSize: 'var(--text-sm)',
  cursor: 'pointer',
};
