import type { Message, MessagePage } from '../types/communication.types';

export type CommunicationRole =
  | 'OWNER'
  | 'ADMIN'
  | 'MEMBER'
  | 'CLIENT'
  | 'PROFESSIONAL';

export interface FileLike {
  name: string;
  size: number;
}

export const COMMUNICATION_LIMITS = {
  MAX_FILES: 5,
  MAX_FILE_SIZE: 5 * 1024 * 1024,
  MAX_TOTAL_SIZE: 25 * 1024 * 1024,
  MAX_MESSAGE_LENGTH: 4000,
} as const;

export const ACCEPTED_ATTACHMENT_EXTENSIONS = [
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
  '.pdf',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.csv',
  '.ppt',
  '.pptx',
  '.txt',
  '.json',
  '.md',
] as const;

export const ACCEPTED_ATTACHMENT_FILE_TYPES =
  ACCEPTED_ATTACHMENT_EXTENSIONS.join(',');

const MEGABYTE = 1024 * 1024;

export const formatFileSize = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < MEGABYTE) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }

  return `${(bytes / MEGABYTE).toFixed(1)} MB`;
};

const extensionOf = (fileName: string): string => {
  const separator = fileName.lastIndexOf('.');

  return separator >= 0
    ? fileName.slice(separator).toLowerCase()
    : '';
};

export const validateAttachments = <T extends FileLike>(
  selectedFiles: readonly T[],
  existingFiles: readonly FileLike[] = []
): { accepted: T[]; errors: string[] } => {
  const errors: string[] = [];
  const accepted: T[] = [];

  const availableSlots =
    COMMUNICATION_LIMITS.MAX_FILES - existingFiles.length;

  if (selectedFiles.length > availableSlots) {
    errors.push(
      `Maximum ${COMMUNICATION_LIMITS.MAX_FILES} files allowed.`
    );
  }

  let totalSize = existingFiles.reduce(
    (sum, file) => sum + file.size,
    0
  );

  for (const file of selectedFiles.slice(0, Math.max(availableSlots, 0))) {
    const extension = extensionOf(file.name);

    if (
      !ACCEPTED_ATTACHMENT_EXTENSIONS.some(
        (allowed) => allowed === extension
      )
    ) {
      errors.push(`${file.name}: Unsupported file type.`);
      continue;
    }

    if (file.size > COMMUNICATION_LIMITS.MAX_FILE_SIZE) {
      errors.push(`${file.name}: Maximum size is 5 MB.`);
      continue;
    }

    if (
      totalSize + file.size >
      COMMUNICATION_LIMITS.MAX_TOTAL_SIZE
    ) {
      errors.push(
        'Combined attachment size cannot exceed 25 MB.'
      );
      continue;
    }

    totalSize += file.size;
    accepted.push(file);
  }

  return { accepted, errors };
};

export const isWorkspaceAttachmentScope = (
  scope: 'workspace' | 'project'
): boolean => scope === 'workspace';

export const canDeleteMessage = (input: {
  scope: 'workspace' | 'project';
  isOwnMessage: boolean;
  currentRole: CommunicationRole;
  senderRole?: CommunicationRole;
}): boolean => {
  const { scope, isOwnMessage, currentRole, senderRole } = input;

  if (isOwnMessage) return true;

  if (scope === 'project') {
    return currentRole === 'CLIENT';
  }

  if (currentRole === 'OWNER') return true;

  return (
    currentRole === 'ADMIN' && senderRole === 'MEMBER'
  );
};

export const canEditMessage = (input: {
  isOwnMessage: boolean;
  status: string;
  hasContent: boolean;
}): boolean =>
  input.isOwnMessage &&
  input.status !== 'DELETED' &&
  input.hasContent;

export const shouldAdvanceReadSequence = (
  currentSequence: number,
  nextSequence: number
): boolean =>
  Number.isFinite(nextSequence) && nextSequence > currentSequence;

export const calculateUnreadCount = (
  latestSequence: number,
  lastReadSequence: number
): number =>
  Math.max(latestSequence - lastReadSequence, 0);

export const messagePreview = (
  content: string | null | undefined,
  maxLength = 80
): string => {
  const normalized = (content ?? '').replace(/\s+/g, ' ').trim();

  if (!normalized) return '[attachment]';

  return normalized.length > maxLength
    ? `${normalized.slice(0, maxLength)}…`
    : normalized;
};

export const communicationErrorMessage = (
  error: unknown,
  fallback: string
): string => {
  if (error && typeof error === 'object') {
    const candidate = error as {
      response?: { data?: { message?: unknown } };
      message?: unknown;
    };

    const responseMessage = candidate.response?.data?.message;

    if (typeof responseMessage === 'string' && responseMessage) {
      return responseMessage;
    }

    if (typeof candidate.message === 'string' && candidate.message) {
      return candidate.message;
    }
  }

  return fallback;
};

export const appendMessageToFirstPage = (
  pages: MessagePage[],
  message: Message
): MessagePage[] => {
  if (!pages.length) return pages;

  const exists = pages.some((page) =>
    page.messages.some(
      (candidate) =>
        candidate.id === message.id ||
        candidate.sequence === message.sequence
    )
  );

  if (exists) return pages;

  const pagesCopy = [...pages];

  pagesCopy[0] = {
    ...pagesCopy[0]!,
    messages: [...pagesCopy[0]!.messages, message].sort(
      (left, right) => left.sequence - right.sequence
    ),
  };

  return pagesCopy;
};

export const patchMessageInPages = (
  pages: MessagePage[],
  message: Message
): MessagePage[] =>
  pages.map((page) => ({
    ...page,
    messages: page.messages.map((candidate) =>
      candidate.id === message.id ? message : candidate
    ),
  }));

export const markMessageDeletedInPages = (
  pages: MessagePage[],
  messageId: string,
  deletedAt: string
): MessagePage[] =>
  pages.map((page) => ({
    ...page,
    messages: page.messages.map((candidate) =>
      candidate.id === messageId
        ? {
            ...candidate,
            status: 'DELETED',
            content: '[Message deleted]',
            attachments: [],
            updatedAt: deletedAt,
          }
        : candidate
    ),
  }));
