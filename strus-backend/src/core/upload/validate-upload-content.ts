import { fileTypeFromBuffer } from "file-type";

import { AppError } from "../errors/AppError.js";
import { ErrorCode } from "../errors/ErrorCodes.js";

export interface UploadContentValidationOptions {
  errorCode: ErrorCode;
  message?: string;
}

const BINARY_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/svg+xml",
  "video/mp4",
  "video/quicktime",
  "video/webm",
  "video/x-msvideo",
  "video/x-matroska",
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/zip",
  "application/x-rar-compressed",
  "application/vnd.rar",
  "application/x-7z-compressed",
]);

const TEXT_MIME_TYPES = new Set([
  "text/plain",
  "text/csv",
  "application/json",
  "text/markdown",
]);

const DETECTED_MIME_ALIASES = new Map([
  ["application/x-rar", "application/x-rar-compressed"],
  ["application/vnd.rar", "application/x-rar-compressed"],
]);

const ZIP_MIME_ALIASES = new Set([
  "application/zip",
  "application/x-zip-compressed",
]);

function isTextContent(buffer: Buffer): boolean {
  if (buffer.includes(0)) return false;

  try {
    new TextDecoder("utf-8", { fatal: true }).decode(buffer);
    return true;
  } catch {
    return false;
  }
}

function validationError(
  options: UploadContentValidationOptions,
  message: string
): AppError {
  return new AppError(
    options.message ?? message,
    400,
    options.errorCode
  );
}

/**
 * Rejects uploaded bytes whose content does not match the declared MIME type.
 * MIME headers and file extensions remain client-controlled; magic bytes are
 * the backend authority for binary formats.
 */
export async function validateUploadedFileContent(
  file: Pick<Express.Multer.File, "buffer" | "mimetype">,
  options: UploadContentValidationOptions
): Promise<void> {
  const declaredMime = file.mimetype;

  if (file.buffer.length === 0) {
    throw validationError(options, "Uploaded file is empty.");
  }

  const detected = await fileTypeFromBuffer(file.buffer);

  if (detected) {
    const detectedMime =
      DETECTED_MIME_ALIASES.get(detected.mime) ??
      detected.mime;

    if (!BINARY_MIME_TYPES.has(detectedMime)) {
      throw validationError(options, "Unknown file type.");
    }

    const declaredIsZip =
      ZIP_MIME_ALIASES.has(declaredMime);
    const detectedIsZip =
      detectedMime === "application/zip";

    if (
      declaredMime !== detectedMime &&
      !(declaredIsZip && detectedIsZip)
    ) {
      throw validationError(
        options,
        "File content does not match MIME type."
      );
    }

    return;
  }

  if (TEXT_MIME_TYPES.has(declaredMime)) {
    if (!isTextContent(file.buffer)) {
      throw validationError(
        options,
        "File content does not match MIME type."
      );
    }

    return;
  }

  if (declaredMime === "application/octet-stream") {
    return;
  }

  throw validationError(
    options,
    "Unable to verify uploaded file content."
  );
}

export async function validateUploadedFilesContent(
  files: ReadonlyArray<
    Pick<Express.Multer.File, "buffer" | "mimetype">
  >,
  options: UploadContentValidationOptions
): Promise<void> {
  for (const file of files) {
    await validateUploadedFileContent(file, options);
  }
}
