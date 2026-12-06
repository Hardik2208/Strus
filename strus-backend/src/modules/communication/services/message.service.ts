import type { Prisma } from "../../../generated/prisma/client.js";
import type { MarkConversationReadDto } from "../dtos/mark-conversation-read.dto.js";
import { ConversationParticipantRepository } from "../repositories/conversation-participant.repository.js";
import type { SendMessageDto } from "../dtos/send-message.dto.js";
import type { MessageWithRelations } from "../types/message.types.js";
import type { GetConversationMessagesDto } from "../dtos/get-conversation-messages.dto.js";
import { MessageRepository } from "../repositories/message.repository.js";
import { ConversationRepository } from "../repositories/conversation.repository.js";
import type { GetMessageDto } from "../dtos/get-message.dto.js"
import { AppError } from "../../../core/errors/AppError.js";
import { ErrorCode } from "../../../core/errors/ErrorCodes.js";
import type { UpdateMessageDto } from "../dtos/update-message.dto.js";
import type { DeleteMessageDto } from "../dtos/delete-message.dto.js";
import { MessageAttachmentService } from "./message-attachment.service.js";
import { MessageStatus } from "../../../generated/prisma/enums.js";
import type { GetReadReceiptsDto } from "../dtos/get-read-receipts.dto.js";
import type { ReadReceipt } from "../repositories/message.repository.js";
import { CommunicationSocket } from "../../../core/socket/communication.socket.js";
import { MessageMapper } from "../mappers/message.mapper.js";
import { CommunicationCache } from "../cache/conversation.cache.js";
import { canReadConversationHistory } from "../utils/conversation-read-access.js";
import { invalidateAfterCommit } from "../../../core/cache/invalidate-after-commit.js";
import { WorkspaceRepository } from "../../workspace/repositories/workspace.repository.js";
import { CloudinaryService } from "../../../core/storage/cloudinary.service.js";
import { PROJECT_ASSET_SIGNED_URL_TTL_SECONDS } from "../../../core/storage/cloudinary-access.js";
import { canDeleteMessage } from "../utils/message-moderation.js";
import {
  areAttachmentsAllowedForConversation,
  resolveMessageAttachmentDeliveryType,
} from "../utils/message-attachment-policy.js";
import { isReplyTargetValid } from "../utils/message-reply.js";
import type { GetMessageAttachmentUrlDto } from "../dtos/get-message-attachment-url.dto.js";


export class MessageService {
  static async sendMessage(
  dto: SendMessageDto,
  files: Express.Multer.File[],
  userId: string
): Promise<MessageWithRelations> {
  // ==================================================
  // Business Validation
  // ==================================================

  const content = dto.content?.trim() ?? "";

  const hasContent = content.length > 0;
  const hasAttachments = files.length > 0;

  if (!hasContent && !hasAttachments) {
    throw new AppError(
      "Message must contain text or attachments.",
      400,
      ErrorCode.INVALID_MESSAGE_CONTENT
    );
  }

  // ==================================================
  // Permission + Existence Check
  // ==================================================

  const conversation =
    await ConversationRepository.findWritableConversation(
      dto.conversationId,
      userId
    );

  if (!conversation) {
    throw new AppError(
      "Conversation not found or you do not have permission to send messages.",
      404,
      ErrorCode.CONVERSATION_NOT_FOUND
    );
  }

  // Project attachments are prohibited. Reject before any Cloudinary upload.
  if (
    hasAttachments &&
    !areAttachmentsAllowedForConversation(conversation)
  ) {
    throw new AppError(
      "Attachments are not allowed in project conversations.",
      400,
      ErrorCode.INVALID_MESSAGE_ATTACHMENT
    );
  }

  // ==================================================
  // Reply Validation (before any upload)
  // ==================================================

  if (dto.replyToMessageId) {
    const replyTarget =
      await MessageRepository.findReplyTarget(
        conversation.id,
        dto.replyToMessageId
      );

    if (!isReplyTargetValid(replyTarget, conversation.id)) {
      throw new AppError(
        "Reply target message not found.",
        404,
        ErrorCode.MESSAGE_NOT_FOUND
      );
    }
  }

  // ==================================================
  // Upload Attachments
  // ==================================================

  const uploadedAttachments = hasAttachments
    ? await MessageAttachmentService.uploadAttachments(files)
    : [];

  try {
  const message =
    await MessageRepository.withTransaction(
      async (tx: Prisma.TransactionClient) => {
        const sequence =
          await MessageRepository.getNextSequence(
            tx,
            dto.conversationId
          );

        const createdMessage =
          await MessageRepository.create(tx, {
            conversation: {
              connect: {
                id: dto.conversationId,
              },
            },

            sender: {
              connect: {
                id: userId,
              },
            },

            ...(dto.replyToMessageId && {
              replyTo: {
                connect: {
                  id: dto.replyToMessageId,
                },
              },
            }),

            sequence,

            type: dto.type,

            content,
          });

        if (uploadedAttachments.length > 0) {
          await MessageRepository.createAttachments(
            tx,
            uploadedAttachments.map(
              (attachment) => ({
                messageId: createdMessage.id,
                publicId: attachment.publicId,
                url: attachment.url,
                originalName:
                  attachment.originalName,
                mimeType:
                  attachment.mimeType,
                extension:
                  attachment.extension,
                attachmentType:
                  attachment.attachmentType,
                size: attachment.size,
              })
            )
          );
        }

        await ConversationRepository.touch(
          tx,
          dto.conversationId,
          createdMessage.id
        );

        return createdMessage;
      }
    );

  await invalidateAfterCommit("message.send", [
    () =>
      CommunicationCache.invalidateConversation(
        message.conversation
      ),
  ]);

  CommunicationSocket.emitMessageSent(
    dto.conversationId,
    {
      message:
        MessageMapper.toMessageResponse(
          message
        ),
    }
  );
  

  return message;
} catch (error) {
  await MessageAttachmentService.deleteAttachments(
    uploadedAttachments
  );

  throw error;

}
}

// ==================================================
// Get Conversation Messages
// ==================================================

static async getConversationMessages(
  dto: GetConversationMessagesDto,
  userId: string
): Promise<{
  messages: MessageWithRelations[];
  nextCursor: number | null;
  hasMore: boolean;
}> {
  // ==================================================
  // Permission + Existence Check
  // ==================================================

  const conversation =
    await ConversationRepository.findAccessibleConversation(
      dto.conversationId,
      userId
    );

  if (
    !conversation ||
    !canReadConversationHistory(conversation.status)
  ) {
    throw new AppError(
      "Conversation not found or you do not have permission to view messages.",
      404,
      ErrorCode.CONVERSATION_NOT_FOUND
    );
  }

  // ==================================================
  // Fetch Messages
  // ==================================================

  const {
    messages,
    hasMore,
  } = await MessageRepository.findConversationMessages(
    dto.conversationId,
    dto.cursor,
    dto.limit
  );

  // ==================================================
  // Pagination Metadata
  // ==================================================

  const nextCursor =
    messages.length > 0
      ? messages[0]!.sequence
      : null;

  return {
    messages,
    nextCursor,
    hasMore,
  };
}

// ==================================================
// Get Message
// ==================================================

static async getMessage(
  dto: GetMessageDto,
  userId: string
): Promise<MessageWithRelations> {
  const message =
    await MessageRepository.findAccessibleMessage(
      dto.messageId,
      userId
    );

  if (!message) {
    throw new AppError(
      "Message not found.",
      404,
      ErrorCode.MESSAGE_NOT_FOUND
    );
  }

  return message;
}

// ==================================================
// Update Message
// ==================================================

static async updateMessage(
  dto: UpdateMessageDto,
  userId: string
): Promise<MessageWithRelations> {
  // ==================================================
  // Permission + Existence Check
  // ==================================================

  const existingMessage =
    await MessageRepository.findEditableMessage(
      dto.messageId,
      userId
    );

  if (!existingMessage) {
    throw new AppError(
      "Message not found or you do not have permission to edit it.",
      404,
      ErrorCode.MESSAGE_NOT_FOUND
    );
  }

  // ==================================================
  // Normalize Content
  // ==================================================

  const content = dto.content.trim();

  if (existingMessage.content.trim() === content) {
    throw new AppError(
      "Message content is unchanged.",
      400,
      ErrorCode.INVALID_MESSAGE_CONTENT
    );
  }

  // ==================================================
  // Database Transaction
  // ==================================================

  const updatedMessage = await MessageRepository.withTransaction(
    async (tx: Prisma.TransactionClient) => {
      // ----------------------------------------------
      // Store Previous Version
      // ----------------------------------------------

      await MessageRepository.createEditHistory(tx, {
        message: {
          connect: {
            id: existingMessage.id,
          },
        },

        editedBy: {
          connect: {
            id: userId,
          },
        },

        previousContent: existingMessage.content,
      });

      // ----------------------------------------------
      // Update Message
      // ----------------------------------------------

      return MessageRepository.update(
        tx,
        existingMessage.id,
        {
          content,
          status: MessageStatus.EDITED,
        }
      );
    }
  );

  // ==================================================
  // Emit Socket Event
  // ==================================================

  // ==================================================
  // Cache Invalidation
  // ==================================================

  await invalidateAfterCommit("message.update", [
    () =>
      CommunicationCache.invalidateConversation(
        updatedMessage.conversation
      ),
  ]);

  CommunicationSocket.emitMessageUpdated(
    updatedMessage.conversationId,
    {
      message:
        MessageMapper.toMessageResponse(
          updatedMessage
        ),
    }
  );

  return updatedMessage;
}
// ==================================================
// Delete Message
// ==================================================


static async deleteMessage(
  dto: DeleteMessageDto,
  userId: string
): Promise<void> {
  // 1. Find message and verify conversation membership.
  const message =
    await MessageRepository.findDeletableMessage(
      dto.messageId,
      userId
    );

  if (!message) {
    throw new AppError(
      "Message not found or you do not have permission to delete it.",
      404,
      ErrorCode.MESSAGE_NOT_FOUND
    );
  }

  // 2. Load moderation context when the actor is not the sender.
  let actorWorkspaceRole = null;
  let senderWorkspaceRole = null;

  if (
    message.senderId !== userId &&
    message.conversation.workspaceId
  ) {
    const workspaceId =
      message.conversation.workspaceId;

    const [actorMembership, senderMembership] =
      await Promise.all([
        WorkspaceRepository.findMember(
          workspaceId,
          userId
        ),
        WorkspaceRepository.findMember(
          workspaceId,
          message.senderId
        ),
      ]);

    actorWorkspaceRole =
      actorMembership?.role ?? null;
    senderWorkspaceRole =
      senderMembership?.role ?? null;
  }

  const canDelete = canDeleteMessage({
    actorId: userId,
    senderId: message.senderId,
    conversation: {
      workspaceId: message.conversation.workspaceId,
      projectId: message.conversation.projectId,
      projectCreatorId:
        message.conversation.project
          ?.createdById ?? null,
    },
    actorWorkspaceRole,
    senderWorkspaceRole,
  });

  if (!canDelete) {
    throw new AppError(
      "You do not have permission to delete this message.",
      403,
      ErrorCode.INSUFFICIENT_PERMISSIONS
    );
  }

  // 4. Load attachments before deleting their metadata.
  const attachments =
    await MessageRepository.findAttachments(
      dto.messageId
    );

  // 5. Soft-delete inside a transaction.
  await MessageRepository.withTransaction(
    async (tx: Prisma.TransactionClient) => {
      await MessageRepository.deleteAttachments(
        tx,
        dto.messageId
      );

      await MessageRepository.softDelete(
        tx,
        dto.messageId
      );
    }
  );

  // 6. Best-effort Cloudinary cleanup.
  if (attachments.length > 0) {
    try {
      await MessageAttachmentService.deletePersistedAttachments(
        attachments
      );
    } catch (error) {
      console.error(
        "Failed to delete message attachments from Cloudinary.",
        error
      );
    }
  }

  // 7. Invalidate conversation cache before notifying clients.
  await invalidateAfterCommit("message.delete", [
    () =>
      CommunicationCache.invalidateConversation(
        message.conversation
      ),
  ]);

  // 8. Emit event after successful database transaction.
  CommunicationSocket.emitMessageDeleted(
    message.conversationId,
    {
      messageId: message.id,
      conversationId: message.conversationId,
      deletedAt: new Date(),
    }
  );
}


static async markConversationAsRead(
  dto: MarkConversationReadDto,
  userId: string
): Promise<void> {
  // ==================================================
  // Permission + Existence Check
  // ==================================================

  const conversation =
    await ConversationRepository.findReadableConversation(
      dto.conversationId,
      userId
    );

  if (!conversation) {
    throw new AppError(
      "Conversation not found or you do not have permission to access it.",
      404,
      ErrorCode.CONVERSATION_NOT_FOUND
    );
  }

  // ==================================================
  // Validate Read Sequence
  // ==================================================

  const latestSequence =
    await MessageRepository.getLatestSequence(
      dto.conversationId
    );

  if (
    latestSequence !== null &&
    dto.lastReadSequence > latestSequence
  ) {
    throw new AppError(
      "Invalid read sequence.",
      400,
      ErrorCode.INVALID_REQUEST
    );
  }

  // ==================================================
  // Update Read Pointer
  // ==================================================

  const readUpdate =
    await MessageRepository.withTransaction(
      async (tx: Prisma.TransactionClient) =>
        ConversationParticipantRepository.updateLastRead(
          tx,
          dto.conversationId,
          userId,
          dto.lastReadSequence
        )
    );

  // A conditional no-op means the pointer did not advance; stay silent.
  if (readUpdate.count === 0) {
    return;
  }

  await invalidateAfterCommit(
    "message.markConversationAsRead",
    [
      () =>
        CommunicationCache.invalidateConversation(
          conversation
        ),
    ]
  );

  CommunicationSocket.emitConversationRead(
    dto.conversationId,
    {
      conversationId: dto.conversationId,
      userId,
      lastReadSequence: dto.lastReadSequence,
      readAt: new Date(),
    }
  );
}

// ==================================================
// Get Attachment Signed URL
// ==================================================

static async getMessageAttachmentUrl(
  dto: GetMessageAttachmentUrlDto,
  userId: string
): Promise<{ url: string; expiresIn: number }> {
  const attachment =
    await MessageRepository.findAttachmentForDelivery(
      dto.messageId,
      dto.attachmentId,
      userId
    );

  if (!attachment) {
    throw new AppError(
      "Attachment not found.",
      404,
      ErrorCode.MESSAGE_NOT_FOUND
    );
  }

  const deliveryType =
    resolveMessageAttachmentDeliveryType(
      attachment.url
    );

  // Always return a short-lived signed URL. Never return the permanent
  // public URL stored on legacy rows: doing so would expose an asset that
  // remains accessible without authorization. The delivery type still
  // reflects the real Cloudinary asset type so the signature is valid.
  const url = CloudinaryService.createSignedAccessUrl(
    attachment.publicId,
    attachment.extension,
    attachment.mimeType,
    deliveryType
  );

  return {
    url,
    expiresIn: PROJECT_ASSET_SIGNED_URL_TTL_SECONDS,
  };
}

// ==================================================
// Get Read Receipts
// ==================================================

static async getReadReceipts(
  dto: GetReadReceiptsDto,
  userId: string
): Promise<ReadReceipt[]> {
  // ==================================================
  // Permission + Existence Check
  // ==================================================

  const message =
    await MessageRepository.findAccessibleMessage(
      dto.messageId,
      userId
    );

  if (!message) {
    throw new AppError(
      "Message not found.",
      404,
      ErrorCode.MESSAGE_NOT_FOUND
    );
  }

  // ==================================================
  // Load Read Receipts
  // ==================================================

  const readReceipts =
    await MessageRepository.findReadReceipts(
      dto.messageId
    );

  return readReceipts ?? [];
}
}