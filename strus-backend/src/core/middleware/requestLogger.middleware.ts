import type { NextFunction, Request, Response } from "express";

import { logger } from "../logger/logger.js";
import { getRequestContext } from "../observability/request-context.js";

/**
 * Resolves the route template (e.g. `/api/v1/users/:userId`) rather than the
 * concrete URL, so logs are searchable without high-cardinality IDs.
 */
function resolveRouteTemplate(req: Request): string {
  const routePath = req.route?.path;

  if (typeof routePath === "string") {
    return `${req.baseUrl}${routePath}` || routePath;
  }

  // No matched route (404) — fall back to the path without the query string.
  return req.originalUrl.split("?")[0] ?? req.originalUrl;
}

export const requestLoggerMiddleware = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  const start = performance.now();

  res.on("finish", () => {
    const context = getRequestContext();

    const errorClass =
      typeof res.locals.errorClass === "string"
        ? res.locals.errorClass
        : undefined;

    const errorCode =
      typeof res.locals.errorCode === "string"
        ? res.locals.errorCode
        : undefined;

    logger.info(
      {
        requestId: req.requestId,
        method: req.method,
        route: resolveRouteTemplate(req),
        status: res.statusCode,
        durationMs: Math.round(performance.now() - start),
        dbQueryCount: context?.dbQueryCount ?? 0,
        dbDurationMs: Math.round(context?.dbDurationMs ?? 0),
        redisOpCount: context?.redisOpCount ?? 0,
        redisDurationMs: Math.round(
          context?.redisDurationMs ?? 0
        ),
        ...(errorClass ? { errorClass } : {}),
        ...(errorCode ? { errorCode } : {}),
      },
      "request completed"
    );
  });

  next();
};
