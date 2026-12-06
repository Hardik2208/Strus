export interface ConversationParticipantPreview {
  id: string;
  username?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  avatarUrl?: string | null;
}

export interface Conversation {
  id: string;
  type: 'WORKSPACE' | 'PROJECT';
  status: string;
  latestSequence: number;
  lastReadSequence: number;
  unreadCount: number;
  lastActivityAt?: string | null;
  lastMessage?: {
    id: string;
    sequence: number;
    content: string;
    createdAt: string;
    sender?: {
      id: string;
      profile?: {
        firstName?: string | null;
        lastName?: string | null;
        avatarUrl?: string | null;
      } | null;
    };
  } | null;
}

export interface MessageAttachment {
  id: string;
  fileName?: string;
  originalFileName?: string;
  mimeType: string;
  fileSize?: number;
  extension?: string;
  attachmentType?: string;
  /**
   * @deprecated Never render this. Attachments are delivered exclusively
   * through the authorized signed-URL endpoint. The field is retained only
   * so older cached payloads do not break type-checking.
   */
  url?: string | null;
}

export interface ReplyPreview {
  id: string;
  sequence: number;
  type?: string;
  content: string | null;
  sender: ConversationParticipantPreview;
  createdAt: string;
}

export interface Message {
  id: string;
  conversationId: string;
  sequence: number;
  type: string;
  status: string;
  content: string | null;
  createdAt: string;
  updatedAt: string;
  sender: ConversationParticipantPreview;
  replyTo: ReplyPreview | null;
  attachments: MessageAttachment[];
}

export interface MessagePage {
  messages: Message[];
  pagination: { nextCursor: number | null; hasMore: boolean };
}

export interface ReadReceipt {
  id: string;
  username: string | null;
  firstName: string | null;
  lastName: string | null;
  avatarUrl: string | null;
  readAt: string | null;
}

export interface AttachmentAccessUrl {
  url: string;
  expiresIn: number;
}
