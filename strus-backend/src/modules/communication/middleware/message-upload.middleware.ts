import path from "path";
import sanitize from "sanitize-filename";

import { AppError } from "../../../core/errors/AppError.js";
import { ErrorCode } from "../../../core/errors/ErrorCodes.js";
import { validateUploadedFileContent } from "../../../core/upload/validate-upload-content.js";
import { COMMUNICATION_CONSTANTS } from "../constants/communication.constants.js";
import { getMessageAttachmentSizeViolation } from "../utils/message-attachment-policy.js";

const ALLOWED_EXTENSIONS = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".gif",

  ".pdf",

  ".doc",
  ".docx",

  ".xls",
  ".xlsx",

  ".ppt",
  ".pptx",

  ".txt",
  ".csv",
  ".json",
  ".md",
]);

const BLOCKED_EXTENSIONS = new Set([
  ".exe",
  ".dll",
  ".bat",
  ".cmd",
  ".sh",
  ".ps1",
  ".apk",
  ".jar",
  ".msi",
  ".iso",
  ".scr",
  ".com",
]);

const RESERVED_NAMES = new Set([
  "CON",
  "PRN",
  "AUX",
  "NUL",
  "COM1",
  "COM2",
  "COM3",
  "COM4",
  "LPT1",
  "LPT2",
  "LPT3",
]);

export async function validateMessageAttachments(
  files: Express.Multer.File[]
) {
  if (!files.length) return;

  // ------------------------------------------------
  // Payload Size (5 MB/file, 25 MB total)
  // ------------------------------------------------

  const sizeViolation =
    getMessageAttachmentSizeViolation(files);

  if (sizeViolation === "FILE_TOO_LARGE") {
    throw new AppError(
      `Each attachment must be ${
        COMMUNICATION_CONSTANTS.LIMITS.MAX_ATTACHMENT_SIZE /
        (1024 * 1024)
      } MB or smaller.`,
      400,
      ErrorCode.INVALID_MESSAGE_ATTACHMENT
    );
  }

  if (sizeViolation === "TOTAL_TOO_LARGE") {
    throw new AppError(
      `Total upload size must be ${
        COMMUNICATION_CONSTANTS.LIMITS.MAX_TOTAL_ATTACHMENT_SIZE /
        (1024 * 1024)
      } MB or smaller.`,
      400,
      ErrorCode.INVALID_MESSAGE_ATTACHMENT
    );
  }

  // ------------------------------------------------
  // Per File Validation
  // ------------------------------------------------

  for (const file of files) {
    const extension = path
      .extname(file.originalname)
      .toLowerCase();

    // Block executables

    if (BLOCKED_EXTENSIONS.has(extension)) {
      throw new AppError(
        "Executable files are not allowed.",
        400,
        ErrorCode.INVALID_MESSAGE_ATTACHMENT
      );
    }

    // Extension whitelist

    if (!ALLOWED_EXTENSIONS.has(extension)) {
      throw new AppError(
        "Unsupported file extension.",
        400,
        ErrorCode.INVALID_MESSAGE_ATTACHMENT
      );
    }

    // Filename sanitization

    const sanitized = sanitize(file.originalname);

    if (!sanitized) {
      throw new AppError(
        "Invalid filename.",
        400,
        ErrorCode.INVALID_MESSAGE_ATTACHMENT
      );
    }

    // Path traversal

    if (
      sanitized.includes("..") ||
      sanitized.includes("/") ||
      sanitized.includes("\\") ||
      sanitized.includes("%00")
    ) {
      throw new AppError(
        "Invalid filename.",
        400,
        ErrorCode.INVALID_MESSAGE_ATTACHMENT
      );
    }

    // Windows reserved names

    const basename = path
      .parse(sanitized)
      .name
      .toUpperCase();

    if (RESERVED_NAMES.has(basename)) {
      throw new AppError(
        "Reserved filename.",
        400,
        ErrorCode.INVALID_MESSAGE_ATTACHMENT
      );
    }

    // Content validation: magic bytes are authoritative for binary formats.

    await validateUploadedFileContent(file, {
      errorCode: ErrorCode.INVALID_MESSAGE_ATTACHMENT,
      message:
        "Attachment content does not match its MIME type.",
    });

    // Replace with sanitized filename

    file.originalname = sanitized;
  }
}