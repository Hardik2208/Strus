import { AppError } from "../../../core/errors/AppError.js";
import { ErrorCode } from "../../../core/errors/ErrorCodes.js";
import {
  validateUploadedFilesContent,
} from "../../../core/upload/validate-upload-content.js";

export async function validateAttachments(
  files: Express.Multer.File[]
) {
  await validateUploadedFilesContent(files, {
    errorCode: ErrorCode.INVALID_MESSAGE_ATTACHMENT,
    message:
      "Attachment content does not match its MIME type.",
  }).catch((error: unknown) => {
    if (error instanceof AppError) throw error;

    throw new AppError(
      "Unable to validate attachment content.",
      400,
      ErrorCode.INVALID_MESSAGE_ATTACHMENT
    );
  });
}
