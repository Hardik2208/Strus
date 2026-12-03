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
  isAllowedAssetMimeType,
  PROJECT_ASSET_MAX_FILES,
  PROJECT_ASSET_MAX_FILE_BYTES,
} from "../utils/asset-workflow.js";

const parseAssets = multer({
  storage: multer.memoryStorage(),

  limits: {
    fileSize: PROJECT_ASSET_MAX_FILE_BYTES,

    files: PROJECT_ASSET_MAX_FILES,
  },

  fileFilter(
    _req,
    file,
    callback
  ) {
    if (
      !isAllowedAssetMimeType(
        file.mimetype
      )
    ) {
      return callback(
        new AppError(
          `Unsupported file type: ${file.mimetype}`,
          400,
          ErrorCode.INVALID_PROJECT_ASSET
        )
      );
    }

    callback(null, true);
  },
}).array("files", PROJECT_ASSET_MAX_FILES);

export function uploadProjectAssets(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  parseAssets(req, res, (error: unknown) => {
    if (error) {
      next(error);
      return;
    }

    const files = Array.isArray(req.files)
      ? req.files
      : [];

    void validateUploadedFilesContent(files, {
      errorCode: ErrorCode.INVALID_PROJECT_ASSET,
      message:
        "Project asset content does not match its MIME type.",
    }).then(() => next(), next);
  });
}
