import assert from "node:assert/strict";
import test from "node:test";

import {
  MessageAttachmentType,
  MessageStatus,
  MessageType,
  WorkspaceRole,
} from "../src/generated/prisma/enums.js";

import {
  COMMUNICATION_CONSTANTS,
} from "../src/modules/communication/constants/communication.constants.js";
import {
  areAttachmentsAllowedForConversation,
  getMessageAttachmentSizeViolation,
  resolveMessageAttachmentDeliveryType,
} from "../src/modules/communication/utils/message-attachment-policy.js";
import { canDeleteMessage } from "../src/modules/communication/utils/message-moderation.js";
import { isReplyTargetValid } from "../src/modules/communication/utils/message-reply.js";
import {
  buildReadAdvanceWhere,
  shouldAdvanceReadSequence,
} from "../src/modules/communication/utils/conversation-read-access.js";
import { toMessageAttachmentResponse } from "../src/modules/communication/mappers/message.mapper.js";
import { sendMessageSchema } from "../src/modules/communication/dtos/send-message.dto.js";
import { getConversationMessagesSchema } from "../src/modules/communication/dtos/get-conversation-messages.dto.js";
import { getMessageAttachmentUrlSchema } from "../src/modules/communication/dtos/get-message-attachment-url.dto.js";

const CONVERSATION_ID =
  "11111111-1111-4111-8111-111111111111";
const REPLY_ID =
  "22222222-2222-4222-8222-222222222222";
const MB = 1024 * 1024;

test("project conversations reject attachments while workspace attachments remain allowed", () => {
  assert.equal(
    areAttachmentsAllowedForConversation({
      projectId: null,
      workspaceId: "workspace-1",
    }),
    true
  );

  assert.equal(
    areAttachmentsAllowedForConversation({
      projectId: "project-1",
      workspaceId: null,
    }),
    false
  );
});

test("attachment size policy enforces 5 MB per file and 25 MB total", () => {
  const { MAX_ATTACHMENT_SIZE, MAX_TOTAL_ATTACHMENT_SIZE } =
    COMMUNICATION_CONSTANTS.LIMITS;

  assert.equal(MAX_ATTACHMENT_SIZE, 5 * MB);
  assert.equal(MAX_TOTAL_ATTACHMENT_SIZE, 25 * MB);

  assert.equal(
    getMessageAttachmentSizeViolation([
      { size: MAX_ATTACHMENT_SIZE },
      { size: MAX_ATTACHMENT_SIZE },
      { size: MAX_ATTACHMENT_SIZE },
      { size: MAX_ATTACHMENT_SIZE },
      { size: MAX_ATTACHMENT_SIZE },
    ]),
    null
  );

  assert.equal(
    getMessageAttachmentSizeViolation([
      { size: MAX_ATTACHMENT_SIZE + 1 },
    ]),
    "FILE_TOO_LARGE"
  );

  assert.equal(
    getMessageAttachmentSizeViolation(
      Array.from({ length: 6 }, () => ({
        size: MAX_ATTACHMENT_SIZE,
      }))
    ),
    "TOTAL_TOO_LARGE"
  );
});

test("workspace deletion hierarchy limits owner, admin and member moderation", () => {
  const conversation = {
    workspaceId: "workspace-1",
    projectId: null,
  };

  assert.equal(
    canDeleteMessage({
      actorId: "owner",
      senderId: "member",
      conversation,
      actorWorkspaceRole: WorkspaceRole.OWNER,
      senderWorkspaceRole: WorkspaceRole.MEMBER,
    }),
    true
  );

  assert.equal(
    canDeleteMessage({
      actorId: "owner",
      senderId: "admin",
      conversation,
      actorWorkspaceRole: WorkspaceRole.OWNER,
      senderWorkspaceRole: WorkspaceRole.ADMIN,
    }),
    true
  );

  assert.equal(
    canDeleteMessage({
      actorId: "owner",
      senderId: "other-owner",
      conversation,
      actorWorkspaceRole: WorkspaceRole.OWNER,
      senderWorkspaceRole: WorkspaceRole.OWNER,
    }),
    true
  );

  assert.equal(
    canDeleteMessage({
      actorId: "admin",
      senderId: "owner",
      conversation,
      actorWorkspaceRole: WorkspaceRole.ADMIN,
      senderWorkspaceRole: WorkspaceRole.OWNER,
    }),
    false
  );

  assert.equal(
    canDeleteMessage({
      actorId: "admin",
      senderId: "member",
      conversation,
      actorWorkspaceRole: WorkspaceRole.ADMIN,
      senderWorkspaceRole: WorkspaceRole.MEMBER,
    }),
    true
  );

  assert.equal(
    canDeleteMessage({
      actorId: "admin",
      senderId: "admin-2",
      conversation,
      actorWorkspaceRole: WorkspaceRole.ADMIN,
      senderWorkspaceRole: WorkspaceRole.ADMIN,
    }),
    false
  );

  assert.equal(
    canDeleteMessage({
      actorId: "member",
      senderId: "member-2",
      conversation,
      actorWorkspaceRole: WorkspaceRole.MEMBER,
      senderWorkspaceRole: WorkspaceRole.MEMBER,
    }),
    false
  );

  assert.equal(
    canDeleteMessage({
      actorId: "member",
      senderId: "member",
      conversation,
      actorWorkspaceRole: WorkspaceRole.MEMBER,
      senderWorkspaceRole: WorkspaceRole.MEMBER,
    }),
    true
  );
});

test("project client can delete professional messages but professionals cannot delete client messages", () => {
  const conversation = {
    workspaceId: null,
    projectId: "project-1",
    projectCreatorId: "client",
  };

  assert.equal(
    canDeleteMessage({
      actorId: "client",
      senderId: "professional",
      conversation,
    }),
    true
  );

  assert.equal(
    canDeleteMessage({
      actorId: "professional",
      senderId: "client",
      conversation,
    }),
    false
  );

  assert.equal(
    canDeleteMessage({
      actorId: "professional",
      senderId: "professional-2",
      conversation,
    }),
    false
  );

  assert.equal(
    canDeleteMessage({
      actorId: "professional",
      senderId: "professional",
      conversation,
    }),
    true
  );
});

test("reply validation requires an existing, same-conversation, non-deleted target", () => {
  const target = {
    conversationId: CONVERSATION_ID,
    deletedAt: null,
    status: MessageStatus.ACTIVE,
  };

  assert.equal(
    isReplyTargetValid(target, CONVERSATION_ID),
    true
  );
  assert.equal(
    isReplyTargetValid(null, CONVERSATION_ID),
    false
  );
  assert.equal(
    isReplyTargetValid(
      { ...target, conversationId: "other" },
      CONVERSATION_ID
    ),
    false
  );
  assert.equal(
    isReplyTargetValid(
      { ...target, deletedAt: new Date() },
      CONVERSATION_ID
    ),
    false
  );
  assert.equal(
    isReplyTargetValid(
      { ...target, status: MessageStatus.DELETED },
      CONVERSATION_ID
    ),
    false
  );
});

test("read pointers only advance and the Prisma filter matches null or lower sequences", () => {
  assert.equal(
    shouldAdvanceReadSequence(null, 0),
    true
  );
  assert.equal(
    shouldAdvanceReadSequence(5, 5),
    false
  );
  assert.equal(
    shouldAdvanceReadSequence(5, 4),
    false
  );
  assert.equal(
    shouldAdvanceReadSequence(5, 6),
    true
  );

  assert.deepEqual(
    buildReadAdvanceWhere(
      CONVERSATION_ID,
      "user-1",
      7
    ),
    {
      conversationId: CONVERSATION_ID,
      userId: "user-1",
      OR: [
        { lastReadSequence: null },
        { lastReadSequence: { lt: 7 } },
      ],
    }
  );
});

test("authenticated attachments use signed delivery; legacy http(s) rows stay public", () => {
  assert.equal(
    resolveMessageAttachmentDeliveryType(""),
    "authenticated"
  );
  assert.equal(
    resolveMessageAttachmentDeliveryType(null),
    "authenticated"
  );
  assert.equal(
    resolveMessageAttachmentDeliveryType(
      "http://res.cloudinary.com/example/legacy.png"
    ),
    "upload"
  );
  assert.equal(
    resolveMessageAttachmentDeliveryType(
      "https://res.cloudinary.com/example/legacy.png"
    ),
    "upload"
  );
});

test("message attachment mapper uses real Prisma columns and omits permanent URLs", () => {
  const response = toMessageAttachmentResponse({
    id: "attachment-1",
    extension: ".pdf",
    originalName: "report.pdf",
    mimeType: "application/pdf",
    size: 4096n,
    attachmentType: MessageAttachmentType.DOCUMENT,
  });

  assert.deepEqual(response, {
    id: "attachment-1",
    fileName: "pdf",
    originalFileName: "report.pdf",
    mimeType: "application/pdf",
    fileSize: 4096,
    extension: ".pdf",
    attachmentType: MessageAttachmentType.DOCUMENT,
  });
  assert.equal("url" in response, false);
});

test("send DTO defaults type to USER, preserves replyToMessageId and rejects content over 4000", () => {
  const minimal = sendMessageSchema.parse({
    conversationId: CONVERSATION_ID,
    content: "hello",
  });

  assert.equal(minimal.type, MessageType.USER);
  assert.equal(minimal.replyToMessageId, undefined);

  const withReply = sendMessageSchema.parse({
    conversationId: CONVERSATION_ID,
    type: MessageType.SYSTEM,
    replyToMessageId: REPLY_ID,
  });

  assert.equal(withReply.type, MessageType.SYSTEM);
  assert.equal(withReply.replyToMessageId, REPLY_ID);

  assert.throws(() =>
    sendMessageSchema.parse({
      conversationId: CONVERSATION_ID,
      content: "a".repeat(4001),
    })
  );

  assert.throws(() =>
    getMessageAttachmentUrlSchema.parse({
      messageId: "not-a-uuid",
      attachmentId: REPLY_ID,
    })
  );
});

test("message pagination defaults and bounds use the shared backend constant", () => {
  const minimal = getConversationMessagesSchema.parse({
    conversationId: CONVERSATION_ID,
  });

  assert.equal(
    minimal.limit,
    COMMUNICATION_CONSTANTS.PAGINATION.DEFAULT_LIMIT
  );
  assert.equal(minimal.limit, 20);
  assert.equal(minimal.cursor, undefined);

  assert.throws(() =>
    getConversationMessagesSchema.parse({
      conversationId: CONVERSATION_ID,
      limit: COMMUNICATION_CONSTANTS.PAGINATION.MAX_LIMIT + 1,
    })
  );
});
