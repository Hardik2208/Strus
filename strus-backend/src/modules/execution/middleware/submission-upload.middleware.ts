import type {
  NextFunction,
  Request,
  Response,
} from "express";
import multer from "multer";

import { AppError } from "../../../core/errors/AppError.js";
import { ErrorCode } from "../../../core/errors/ErrorCodes.js";
import { validateUploadedFilesContent } from "../../../core/upload/validate-upload-content.js";
import {
  isAllowedSubmissionMimeType,
  SUBMISSION_MAX_ATTACHMENTS,
  SUBMISSION_MAX_TOTAL_UPLOAD_BYTES,
} from "../utils/submission-workflow.js";

const MAX_FILE_SIZE =
  100 * 1024 * 1024;

export const isWithinSubmissionUploadTotalLimit = (
  files: ReadonlyArray<{ size: number }>
): boolean =>
  files.reduce(
    (total, file) => total + file.size,
    0
  ) <= SUBMISSION_MAX_TOTAL_UPLOAD_BYTES;

const parseAttachments = multer({
  storage: multer.memoryStorage(),

  limits: {
    fileSize: MAX_FILE_SIZE,

    files: SUBMISSION_MAX_ATTACHMENTS,
  },

  fileFilter(
    req,
    file,
    callback
  ) {
    if (
      !isAllowedSubmissionMimeType(
        file.mimetype
      )
    ) {
      return callback(
        new AppError(
          `Unsupported file type: ${file.mimetype}`,
          400,
          ErrorCode.INVALID_SUBMISSION
        )
      );
    }

    callback(null, true);
  },
}).array(
  "attachments",
  SUBMISSION_MAX_ATTACHMENTS
);

export function uploadSubmissionAttachments(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  parseAttachments(
    req,
    res,
    (error: unknown) => {
      if (error) {
        next(error);
        return;
      }

      const files = Array.isArray(req.files)
        ? req.files
        : [];

      if (
        !isWithinSubmissionUploadTotalLimit(
          files
        )
      ) {
        next(
          new AppError(
            "Submission attachments exceed the total upload limit.",
            400,
            ErrorCode.INVALID_SUBMISSION
          )
        );
        return;
      }

      void validateUploadedFilesContent(files, {
        errorCode: ErrorCode.INVALID_SUBMISSION,
        message:
          "Submission attachment content does not match its MIME type.",
      }).then(() => next(), next);
    }
  );
}
