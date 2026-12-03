import assert from "node:assert/strict";
import test from "node:test";

import type { Request, Response } from "express";

import { AppError } from "../src/core/errors/AppError.js";
import { ErrorCode } from "../src/core/errors/ErrorCodes.js";
import { RateLimitService } from "../src/core/rate-limit/rate-limit.service.js";
import { enforceAuthenticatedMutationRateLimit } from "../src/modules/auth/middleware/auth.middleware.js";

function fakeRequest(
  method: string,
  userId?: string
): Request {
  return {
    method,
    user: userId ? { id: userId } : undefined,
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

test("read requests do not consume the mutation bucket", async () => {
  let calls = 0;

  await withRateLimitCheck(
    async () => {
      calls += 1;
      return {
        allowed: true,
        remaining: 119,
        retryAfter: 60,
        requests: 1,
      };
    },
    async () => {
      const { response } = fakeResponse();

      await enforceAuthenticatedMutationRateLimit(
        fakeRequest("GET", "user-1"),
        response
      );

      assert.equal(calls, 0);
    }
  );
});

test("authenticated mutations share one user-scoped bucket", async () => {
  const seen: Array<{
    userId: string;
    config: { key: string };
  }> = [];

  await withRateLimitCheck(
    async (userId, config) => {
      seen.push({ userId, config });
      return {
        allowed: true,
        remaining: 119,
        retryAfter: 60,
        requests: 1,
      };
    },
    async () => {
      const { response } = fakeResponse();

      for (const method of [
        "POST",
        "PUT",
        "PATCH",
        "DELETE",
      ]) {
        await enforceAuthenticatedMutationRateLimit(
          fakeRequest(method, "user-2"),
          response
        );
      }

      assert.equal(seen.length, 4);
      assert.deepEqual(
        [...new Set(seen.map((entry) => entry.userId))],
        ["user-2"]
      );
      assert.deepEqual(
        [...new Set(seen.map((entry) => entry.config.key))],
        ["authenticated-mutation"]
      );
    }
  );
});

test("over-limit mutations return 429 with Retry-After", async () => {
  await withRateLimitCheck(
    async () => ({
      allowed: false,
      remaining: 0,
      retryAfter: 42,
      requests: 121,
    }),
    async () => {
      const { response, headers } = fakeResponse();

      await assert.rejects(
        enforceAuthenticatedMutationRateLimit(
          fakeRequest("POST", "user-3"),
          response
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

      assert.equal(headers.get("retry-after"), "42");
    }
  );
});

test("mutations without an authenticated user fail closed", async () => {
  const { response } = fakeResponse();

  await assert.rejects(
    enforceAuthenticatedMutationRateLimit(
      fakeRequest("POST"),
      response
    ),
    (error: unknown) => {
      assert.ok(error instanceof AppError);
      assert.equal(error.statusCode, 401);
      assert.equal(error.code, ErrorCode.UNAUTHORIZED);
      return true;
    }
  );
});
