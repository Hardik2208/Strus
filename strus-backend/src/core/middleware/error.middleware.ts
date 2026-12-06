import type { NextFunction, Request, Response } from "express";

import { ZodError } from "zod";
import multer from "multer";
import { AppError } from "../errors/AppError.js";
import { ErrorCode } from "../errors/ErrorCodes.js";
import { logger } from "../logger/index.js";
import { getRequestContext } from "../observability/request-context.js";

function classifyError(error: unknown): string {
  if (error instanceof multer.MulterError) {
    return "MulterError";
  }

  if (error instanceof AppError) {
    return "AppError";
  }

  if (error instanceof ZodError) {
    return "ZodError";
  }

  if (
    typeof error === "object" &&
    error !== null &&
    "type" in error &&
    (error as { type?: unknown }).type === "entity.too.large"
  ) {
    return "BodyParserError";
  }

  return "UnknownError";
}

function requestIdOf(req: Request): string | undefined {
  return req.requestId ?? getRequestContext()?.requestId;
}

export const errorMiddleware = (
  error: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): void => {
  const errorClass = classifyError(error);

  // Express always provides `res.locals`, but minimal test doubles may not.
  // Error handling must never throw because response-local state is missing.
  res.locals ??= {};

  // Expose classification to the request logger without leaking details.
  res.locals.errorClass = errorClass;

  // --------------------------------------------------
  // Multer Errors
  // --------------------------------------------------

  if (error instanceof multer.MulterError) {
    res.locals.errorCode = error.code;

    logger.error(
      {
        requestId: requestIdOf(req),
        errorClass,
        errorCode: error.code,
      },
      "Upload rejected"
    );

    switch (error.code) {
      case "LIMIT_FILE_SIZE":
        res.status(400).json({
          success: false,
          message: "Uploaded file is too large.",
          code: ErrorCode.FILE_TOO_LARGE,
        });
        return;

      case "LIMIT_FILE_COUNT":
        res.status(400).json({
          success: false,
          message: "Too many files were uploaded.",
          code: ErrorCode.INVALID_FILE_TYPE,
        });
        return;

      default:
        res.status(400).json({
          success: false,
          message: "Invalid file upload.",
          code: ErrorCode.INVALID_FILE_TYPE,
        });
        return;
    }
  }

  // --------------------------------------------------
  // App Errors
  // --------------------------------------------------

  if (error instanceof AppError) {
    res.locals.errorCode = error.code;

    logger.error(
      {
        requestId: requestIdOf(req),
        errorClass,
        errorCode: error.code,
        statusCode: error.statusCode,
        message: error.message,
        details: error.details,
        stack: error.stack,
      },
      "Application error"
    );

    res.status(error.statusCode).json({
      success: false,
      message: error.message,
      code: error.code,
      ...(error.details ? { details: error.details } : {}),
    });

    return;
  }

  // --------------------------------------------------
  // Zod Validation
  // --------------------------------------------------

  if (error instanceof ZodError) {
    res.locals.errorCode = ErrorCode.VALIDATION_ERROR;

    logger.error(
      {
        requestId: requestIdOf(req),
        errorClass,
        errorCode: ErrorCode.VALIDATION_ERROR,
        issues: error.flatten(),
        stack: error.stack,
      },
      "Validation failed"
    );

    res.status(400).json({
      success: false,
      message: "Validation failed",
      code: ErrorCode.VALIDATION_ERROR,
      errors: error.flatten(),
    });

    return;
  }

  // --------------------------------------------------
  // Body Parser Size Errors
  // --------------------------------------------------

  if (
    typeof error === "object" &&
    error !== null &&
    "type" in error &&
    error.type === "entity.too.large"
  ) {
    res.locals.errorCode = ErrorCode.VALIDATION_ERROR;

    logger.error(
      {
        requestId: requestIdOf(req),
        errorClass,
        errorCode: ErrorCode.VALIDATION_ERROR,
      },
      "Request body too large"
    );

    res.status(413).json({
      success: false,
      message: "Request body is too large.",
      code: ErrorCode.VALIDATION_ERROR,
    });

    return;
  }

  // --------------------------------------------------
  // Unknown Errors
  // --------------------------------------------------

  res.locals.errorCode = ErrorCode.INTERNAL_SERVER_ERROR;

  logger.error(
    {
      requestId: requestIdOf(req),
      errorClass,
      errorCode: ErrorCode.INTERNAL_SERVER_ERROR,
      err: error,
    },
    "Unhandled error"
  );

  res.status(500).json({
    success: false,
    message: "Internal Server Error",
    code: ErrorCode.INTERNAL_SERVER_ERROR,
  });
};
