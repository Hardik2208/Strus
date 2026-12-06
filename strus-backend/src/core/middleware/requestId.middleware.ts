import type { NextFunction, Request, Response } from "express";
import { randomUUID } from "crypto";

import {
  createRequestContext,
  runWithRequestContext,
} from "../observability/request-context.js";

export const requestIdMiddleware = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  const requestId = randomUUID();

  req.requestId = requestId;

  req.headers["x-request-id"] = requestId;

  res.setHeader("x-request-id", requestId);

  // Establish the per-request observability context for the rest of the
  // request lifecycle. AsyncLocalStorage propagates through async boundaries.
  runWithRequestContext(
    createRequestContext(requestId),
    () => next()
  );
};
