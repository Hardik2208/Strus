import { apiClient } from '../../../lib/api/api-client';
import type { ApiSuccess } from '../../../lib/api/api-error';
import type {
  AttachmentAccessUrl,
  Conversation,
  Message,
  MessagePage,
  ReadReceipt,
} from '../types/communication.types';

export interface SendMessageInput {
  content: string;
  files: File[];
  replyToMessageId?: string;
}

export const communicationService = {
  getWorkspaceConversation: (workspaceId: string) =>
    apiClient.get<unknown, ApiSuccess<Conversation>>(
      `/communication/workspaces/${workspaceId}/conversation`
    ),

  getProjectConversation: (projectId: string) =>
    apiClient.get<unknown, ApiSuccess<Conversation>>(
      `/communication/projects/${projectId}/conversation`
    ),

  getMessages: (conversationId: string, cursor?: number) =>
    apiClient.get<unknown, ApiSuccess<MessagePage>>(
      `/communication/conversations/${conversationId}/messages${
        cursor === undefined
          ? ''
          : `?cursor=${encodeURIComponent(String(cursor))}`
      }`
    ),

  getMessage: (messageId: string) =>
    apiClient.get<unknown, ApiSuccess<Message>>(
      `/communication/messages/${messageId}`
    ),

  sendMessage: (
    conversationId: string,
    { content, files, replyToMessageId }: SendMessageInput
  ) => {
    const form = new FormData();

    form.append('type', 'USER');

    if (content.trim()) {
      form.append('content', content.trim());
    }

    if (replyToMessageId) {
      form.append('replyToMessageId', replyToMessageId);
    }

    files.forEach((file) => form.append('attachments', file));

    return apiClient.post<unknown, ApiSuccess<Message>>(
      `/communication/conversations/${conversationId}/messages`,
      form
    );
  },

  editMessage: (messageId: string, content: string) =>
    apiClient.patch<unknown, ApiSuccess<Message>>(
      `/communication/messages/${messageId}`,
      { content }
    ),

  deleteMessage: (messageId: string) =>
    apiClient.delete<unknown, ApiSuccess<undefined>>(
      `/communication/messages/${messageId}`
    ),

  markRead: (conversationId: string, lastReadSequence: number) =>
    apiClient.patch<unknown, ApiSuccess<undefined>>(
      `/communication/conversations/${conversationId}/read`,
      { lastReadSequence }
    ),

  getReadReceipts: (messageId: string) =>
    apiClient.get<unknown, ApiSuccess<ReadReceipt[]>>(
      `/communication/messages/${messageId}/read-receipts`
    ),

  getAttachmentAccessUrl: (
    messageId: string,
    attachmentId: string
  ) =>
    apiClient.get<unknown, ApiSuccess<AttachmentAccessUrl>>(
      `/communication/messages/${messageId}/attachments/${attachmentId}/url`
    ),
};
