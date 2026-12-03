import { COMMUNICATION_CONSTANTS } from "../constants/communication.constants.js";
import type { CloudinaryDeliveryType } from "../../../core/storage/cloudinary-access.js";

export type MessageAttachmentSizeViolation =
  | "FILE_TOO_LARGE"
  | "TOTAL_TOO_LARGE";

/**
 * Pure size policy shared by the upload middleware and tests. File-count
 * limits are enforced by multer; this helper owns byte limits only.
 */
export function getMessageAttachmentSizeViolation(
  files: readonly { size: number }[]
): MessageAttachmentSizeViolation | null {
  const { MAX_ATTACHMENT_SIZE, MAX_TOTAL_ATTACHMENT_SIZE } =
    COMMUNICATION_CONSTANTS.LIMITS;

  if (
    files.some((file) => file.size > MAX_ATTACHMENT_SIZE)
  ) {
    return "FILE_TOO_LARGE";
  }

  const totalSize = files.reduce(
    (sum, file) => sum + file.size,
    0
  );

  return totalSize > MAX_TOTAL_ATTACHMENT_SIZE
    ? "TOTAL_TOO_LARGE"
    : null;
}

/**
 * Workspace attachments are allowed; project conversations are not.
 */
export function areAttachmentsAllowedForConversation(
  conversation: { projectId?: string | null }
): boolean {
  return !conversation.projectId;
}

/**
 * Legacy rows store a public http(s) Cloudinary URL. New rows store an empty
 * URL because their assets are authenticated and need signed delivery.
 */
export function resolveMessageAttachmentDeliveryType(
  url: string | null | undefined
): CloudinaryDeliveryType {
  return url && /^https?:\/\//i.test(url)
    ? "upload"
    : "authenticated";
}
