import assert from "node:assert/strict";
import test from "node:test";

import type { NextFunction, Request, Response } from "express";

import { AppError } from "../src/core/errors/AppError.js";
import { ErrorCode } from "../src/core/errors/ErrorCodes.js";
import { RateLimitService } from "../src/core/rate-limit/rate-limit.service.js";
import { rateLimit } from "../src/core/rate-limit/rate-limit.middleware.js";

function fakeRequest(userId: string): Request {
  return {
    user: { id: userId },
  } as unknown as Request;
}

function fakeResponse() {
  const headers = new Map<string, string>();

  const response = {
    setHeader(name: string, value: string) {
      headers.set(name.toLowerCase(), value);
      return this;
    },
  } as unknown as Response;

  return { response, headers };
}

async function withRateLimitCheck(
  implementation: typeof RateLimitService.check,
  run: () => Promise<void>
): Promise<void> {
  const original = RateLimitService.check;

  RateLimitService.check =
    implementation as typeof RateLimitService.check;

  try {
    await run();
  } finally {
    RateLimitService.check = original;
  }
}

test("authenticated endpoint rate limits allow requests under the limit", async () => {
  let nextCalls = 0;

  await withRateLimitCheck(
    async () => ({
      allowed: true,
      remaining: 1,
      retryAfter: 60,
      requests: 1,
    }),
    async () => {
      const { response, headers } = fakeResponse();

      await rateLimit({
        key: "test-limit",
        maxRequests: 2,
        windowSeconds: 60,
      })(
        fakeRequest("user-1"),
        response,
        (() => {
          nextCalls += 1;
        }) as NextFunction
      );

      assert.equal(nextCalls, 1);
      assert.equal(headers.has("retry-after"), false);
    }
  );
});

test("authenticated endpoint rate limits return Retry-After on 429", async () => {
  await withRateLimitCheck(
    async () => ({
      allowed: false,
      remaining: 0,
      retryAfter: 37,
      requests: 3,
    }),
    async () => {
      const { response, headers } = fakeResponse();

      await assert.rejects(
        rateLimit({
          key: "test-limit",
          maxRequests: 2,
          windowSeconds: 60,
        })(
          fakeRequest("user-1"),
          response,
          (() => {}) as NextFunction
        ),
        (error: unknown) => {
          assert.ok(error instanceof AppError);
          assert.equal(error.statusCode, 429);
          assert.equal(
            error.code,
            ErrorCode.RATE_LIMIT_EXCEEDED
          );
          return true;
        }
      );

      assert.equal(headers.get("retry-after"), "37");
    }
  );
});
