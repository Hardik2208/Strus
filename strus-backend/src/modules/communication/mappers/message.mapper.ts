import type { MessageWithRelations } from "../types/message.types.js";
import type { MessageAttachmentType } from "../../../generated/prisma/enums.js";

export interface MessageAttachmentResponseInput {
  id: string;
  extension: string;
  originalName: string;
  mimeType: string;
  size: bigint | number;
  attachmentType: MessageAttachmentType;
}

/**
 * Stable metadata derived from real MessageAttachment columns. Authenticated
 * attachments have no permanent URL; clients request a signed URL through the
 * attachment URL endpoint after the backend authorizes the participant.
 */
export function toMessageAttachmentResponse(
  attachment: MessageAttachmentResponseInput
) {
  return {
    id: attachment.id,
    fileName: attachment.extension
      ? attachment.extension.replace(/^\./, "")
      : attachment.originalName,
    originalFileName: attachment.originalName,
    mimeType: attachment.mimeType,
    fileSize: Number(attachment.size),
    extension: attachment.extension,
    attachmentType: attachment.attachmentType,
  };
}

export class MessageMapper {
  static toMessageResponse(
    message: MessageWithRelations
){
    return {
      id: message.id,

      conversationId: message.conversationId,

      sender: {
        id: message.sender.id,

        username:
          message.sender.profile?.username,

        firstName:
          message.sender.profile?.firstName,

        lastName:
          message.sender.profile?.lastName,

        // Never expose the permanent Cloudinary URL; clients use the signed
        // avatar access-url endpoint.
        avatarUrl: null,
      },

      sequence: message.sequence,

      type: message.type,

      status: message.status,

      content: message.content,

      replyTo: message.replyTo
  ? {
      id: message.replyTo.id,

      sequence: message.replyTo.sequence,

      type: message.replyTo.type,

      content: message.replyTo.content,

      sender: {
        id: message.replyTo.sender.id,

        username:
          message.replyTo.sender.profile?.username,

        firstName:
          message.replyTo.sender.profile?.firstName,

        lastName:
          message.replyTo.sender.profile?.lastName,

        avatarUrl: null,
      },

      createdAt: message.replyTo.createdAt,
    }
  : null,

      attachments:
        message.attachments.map(
          toMessageAttachmentResponse
        ),

      createdAt: message.createdAt,

      updatedAt: message.updatedAt,
    };
  }
}

