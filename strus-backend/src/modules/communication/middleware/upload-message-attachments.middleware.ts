import multer from "multer";
import type { RequestHandler } from "express";

import { validateMessageAttachments } from "./message-upload.middleware.js";
import { COMMUNICATION_CONSTANTS } from "../constants/communication.constants.js";

const { MAX_ATTACHMENTS, MAX_ATTACHMENT_SIZE } =
  COMMUNICATION_CONSTANTS.LIMITS;

const upload = multer({
  storage: multer.memoryStorage(),

  limits: {
    files: MAX_ATTACHMENTS,
    fileSize: MAX_ATTACHMENT_SIZE,
  },
});

export const uploadMessageAttachments: RequestHandler = (
  req,
  res,
  next
) => {
  upload.array("attachments", MAX_ATTACHMENTS)(
    req,
    res,
    async (err) => {
      if (err) {
        return next(err);
      }

      try {
        await validateMessageAttachments(
          (req.files as Express.Multer.File[]) ?? []
        );

        next();
      } catch (error) {
        next(error);
      }
    }
  );
};