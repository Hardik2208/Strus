/**
 * Pure frontend communication contract tests.
 *
 * These exercise real helper functions used by the hooks, pages and UI. They
 * do not open DB/Redis/Cloudinary connections and are not DOM tests.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  canDeleteMessage,
  canEditMessage,
  calculateUnreadCount,
  COMMUNICATION_LIMITS,
  isWorkspaceAttachmentScope,
  markMessageDeletedInPages,
  messagePreview,
  patchMessageInPages,
  shouldAdvanceReadSequence,
  validateAttachments,
  appendMessageToFirstPage,
} from '../src/features/communication/utils/communication.ts';

import {
  applyOwnReadEventToConversation,
  applySentMessageToConversation,
  visibleReadReceipts,
} from '../src/features/communication/utils/communication-cache.ts';

import type {
  Conversation,
  Message,
  MessagePage,
  ReadReceipt,
} from '../src/features/communication/types/communication.types.ts';

const file = (name: string, size: number) => ({ name, size });

const conversation = (
  overrides: Partial<Conversation> = {}
): Conversation => ({
  id: 'conv-1',
  type: 'WORKSPACE',
  status: 'ACTIVE',
  latestSequence: 10,
  lastReadSequence: 7,
  unreadCount: 3,
  lastActivityAt: null,
  lastMessage: null,
  ...overrides,
});

const message = (
  overrides: Partial<Message> = {}
): Message => ({
  id: 'msg-1',
  conversationId: 'conv-1',
  sequence: 11,
  type: 'USER',
  status: 'ACTIVE',
  content: 'Hello',
  createdAt: '2026-11-28T10:00:00.000Z',
  updatedAt: '2026-11-28T10:00:00.000Z',
  sender: {
    id: 'other-user',
    username: 'other',
    firstName: 'Other',
    lastName: 'User',
    avatarUrl: null,
  },
  replyTo: null,
  attachments: [],
  ...overrides,
});

const page = (messages: Message[]): MessagePage => ({
  messages,
  pagination: { nextCursor: null, hasMore: false },
});

test('attachment policy allows exactly 5 files at 5 MB and rejects the next byte', () => {
  const files = Array.from({ length: 5 }, (_, index) =>
    file(`file-${index}.pdf`, COMMUNICATION_LIMITS.MAX_FILE_SIZE)
  );

  const accepted = validateAttachments(files);

  assert.equal(accepted.accepted.length, 5);
  assert.deepEqual(accepted.errors, []);

  const tooLarge = validateAttachments([
    file('large.pdf', COMMUNICATION_LIMITS.MAX_FILE_SIZE + 1),
  ]);

  assert.equal(tooLarge.accepted.length, 0);
  assert.match(tooLarge.errors[0] ?? '', /5 MB/);
});

test('attachment validator rejects unsupported extensions and over-count selections', () => {
  const result = validateAttachments([
    file('archive.zip', 1024),
    file('notes.md', 1024),
  ]);

  assert.equal(result.accepted.length, 1);
  assert.equal(result.accepted[0]?.name, 'notes.md');
  assert.match(result.errors[0] ?? '', /Unsupported file type/);

  const sixFiles = validateAttachments(
    Array.from({ length: 6 }, (_, index) =>
      file(`f${index}.txt`, 1024)
    )
  );

  assert.equal(sixFiles.accepted.length, 5);
  assert.match(sixFiles.errors[0] ?? '', /Maximum 5 files/);
});

test('project scope never permits attachments', () => {
  assert.equal(isWorkspaceAttachmentScope('workspace'), true);
  assert.equal(isWorkspaceAttachmentScope('project'), false);
});

test('workspace and project deletion rules mirror backend authority', () => {
  assert.equal(
    canDeleteMessage({
      scope: 'workspace',
      isOwnMessage: false,
      currentRole: 'OWNER',
      senderRole: 'ADMIN',
    }),
    true
  );

  assert.equal(
    canDeleteMessage({
      scope: 'workspace',
      isOwnMessage: false,
      currentRole: 'ADMIN',
      senderRole: 'ADMIN',
    }),
    false
  );

  assert.equal(
    canDeleteMessage({
      scope: 'workspace',
      isOwnMessage: false,
      currentRole: 'ADMIN',
      senderRole: 'MEMBER',
    }),
    true
  );

  assert.equal(
    canDeleteMessage({
      scope: 'project',
      isOwnMessage: false,
      currentRole: 'CLIENT',
      senderRole: 'PROFESSIONAL',
    }),
    true
  );

  assert.equal(
    canDeleteMessage({
      scope: 'project',
      isOwnMessage: false,
      currentRole: 'PROFESSIONAL',
      senderRole: 'CLIENT',
    }),
    false
  );
});

test('only the author can edit an active message with content', () => {
  assert.equal(
    canEditMessage({
      isOwnMessage: true,
      status: 'ACTIVE',
      hasContent: true,
    }),
    true
  );

  assert.equal(
    canEditMessage({
      isOwnMessage: false,
      status: 'ACTIVE',
      hasContent: true,
    }),
    false
  );

  assert.equal(
    canEditMessage({
      isOwnMessage: true,
      status: 'DELETED',
      hasContent: true,
    }),
    false
  );
});

test('read sequence never moves backwards', () => {
  assert.equal(shouldAdvanceReadSequence(7, 8), true);
  assert.equal(shouldAdvanceReadSequence(7, 7), false);
  assert.equal(shouldAdvanceReadSequence(7, 6), false);
  assert.equal(shouldAdvanceReadSequence(7, Number.NaN), false);
  assert.equal(calculateUnreadCount(12, 9), 3);
  assert.equal(calculateUnreadCount(9, 12), 0);
});

test('message preview normalizes whitespace and handles attachments', () => {
  assert.equal(
    messagePreview('  first\n second   third '),
    'first second third'
  );
  assert.equal(messagePreview(null), '[attachment]');
  assert.equal(
    messagePreview('abcdefghij', 4),
    'abcd…'
  );
});

test('realtime page helpers deduplicate, patch and soft-delete messages', () => {
  const original = message();
  const pages = [page([original])];

  const appended = appendMessageToFirstPage(
    pages,
    original
  );

  assert.equal(appended[0]?.messages.length, 1);

  const incoming = message({
    id: 'msg-2',
    sequence: 12,
    content: 'Second',
  });

  const withSecond = appendMessageToFirstPage(
    appended,
    incoming
  );

  assert.deepEqual(
    withSecond[0]?.messages.map((item) => item.sequence),
    [11, 12]
  );

  const updated = patchMessageInPages(
    withSecond,
    message({ id: 'msg-2', sequence: 12, content: 'Edited' })
  );

  assert.equal(updated[0]?.messages[1]?.content, 'Edited');

  const deleted = markMessageDeletedInPages(
    updated,
    'msg-2',
    '2026-11-28T10:05:00.000Z'
  );

  assert.equal(deleted[0]?.messages[1]?.status, 'DELETED');
  assert.deepEqual(deleted[0]?.messages[1]?.attachments, []);
});

test('read event updates only our own unread pointer', () => {
  const current = conversation();
  const event = {
    conversationId: 'conv-1',
    userId: 'me',
    lastReadSequence: 11,
    readAt: '2026-11-28T10:01:00.000Z',
  };

  const updated = applyOwnReadEventToConversation(
    current,
    event,
    'me'
  );

  assert.equal(updated?.lastReadSequence, 11);
  assert.equal(updated?.unreadCount, 0);

  const ignored = applyOwnReadEventToConversation(
    current,
    event,
    'other-user'
  );

  assert.equal(ignored?.lastReadSequence, 7);

  const regressed = applyOwnReadEventToConversation(
    current,
    { ...event, lastReadSequence: 3 },
    'me'
  );

  assert.equal(regressed?.lastReadSequence, 7);
});

test('incoming realtime messages increase unread state; own sends do not', () => {
  const incoming = applySentMessageToConversation(
    conversation(),
    message({ sequence: 12, id: 'msg-2' }),
    'me'
  );

  assert.equal(incoming?.latestSequence, 12);
  assert.equal(incoming?.unreadCount, 5);

  const ownSend = applySentMessageToConversation(
    conversation(),
    message({
      sequence: 12,
      id: 'msg-2',
      sender: {
        id: 'me',
        username: 'me',
        firstName: 'Me',
        lastName: null,
        avatarUrl: null,
      },
    }),
    'me'
  );

  assert.equal(ownSend?.unreadCount, 3);
  assert.equal(ownSend?.lastMessage?.sequence, 12);
});

test('receipt UI excludes the sender and only counts readers with a timestamp', () => {
  const receipts: ReadReceipt[] = [
    {
      id: 'me',
      username: 'me',
      firstName: 'Me',
      lastName: null,
      avatarUrl: null,
      readAt: '2026-11-28T10:02:00.000Z',
    },
    {
      id: 'reader',
      username: 'reader',
      firstName: 'Read',
      lastName: 'Er',
      avatarUrl: null,
      readAt: '2026-11-28T10:03:00.000Z',
    },
    {
      id: 'pending',
      username: 'pending',
      firstName: 'No',
      lastName: 'Read',
      avatarUrl: null,
      readAt: null,
    },
  ];

  assert.deepEqual(
    visibleReadReceipts(receipts, 'me').map((item) => item.id),
    ['reader']
  );
});
