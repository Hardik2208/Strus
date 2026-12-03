import assert from "node:assert/strict";
import test from "node:test";

import type {
  NextFunction,
  Request,
  Response,
} from "express";

import {
  parseDurationToMs,
} from "../src/core/config/duration.js";
import {
  ErrorCode,
} from "../src/core/errors/ErrorCodes.js";
import { authenticate } from "../src/modules/auth/middleware/auth.middleware.js";
import { AuthRepository } from "../src/modules/auth/repositories/auth.repository.js";
import { LoginService } from "../src/modules/auth/services/login.service.js";
import {
  passwordSchema,
} from "../src/modules/auth/validators/password.schema.js";
import { JwtUtil } from "../src/modules/auth/utils/jwt.util.js";
import {
  PasswordUtil,
} from "../src/modules/auth/utils/password.util.js";

function replaceStatic<T extends object>(
  target: T,
  key: keyof T,
  replacement: unknown
): () => void {
  const record = target as unknown as Record<
    string,
    unknown
  >;
  const property = key as string;
  const original = record[property];
  record[property] = replacement;

  return () => {
    record[property] = original;
  };
}

test("password schema enforces one complexity policy and the bcrypt byte cap", () => {
  assert.equal(
    passwordSchema.safeParse("Valid1!pass").success,
    true
  );

  assert.equal(
    passwordSchema.safeParse("lowercaseonly").success,
    false
  );

  assert.equal(
    passwordSchema.safeParse(
      `Aa1!${"x".repeat(69)}`
    ).success,
    false
  );
});

test("configured durations parse consistently for JWT and session storage", () => {
  assert.equal(parseDurationToMs("15m"), 900_000);
  assert.equal(parseDurationToMs("30d"), 2_592_000_000);
  assert.equal(parseDurationToMs("900"), 900_000);
  assert.throws(() => parseDurationToMs("soon"));
});

test("refresh tokens rotate cryptographically even within one second", () => {
  const payload = {
    userId: "11111111-1111-4111-8111-111111111111",
    sessionId: "22222222-2222-4222-8222-222222222222",
    deviceId: "33333333-3333-4333-8333-333333333333",
  };

  const first = JwtUtil.signRefreshToken(payload);
  const second = JwtUtil.signRefreshToken(payload);

  assert.notEqual(first, second);
  assert.notEqual(
    JwtUtil.verifyRefreshToken(first).jti,
    undefined
  );
});

test("auth middleware distinguishes expired tokens from invalid tokens", async () => {
  const expired = new Error("jwt expired");
  expired.name = "TokenExpiredError";

  const run = async (error: Error) => {
    const restore = replaceStatic(
      JwtUtil,
      "verifyAccessToken",
      () => {
        throw error;
      }
    );

    let captured: unknown;

    try {
      await authenticate(
        {
          headers: {
            authorization: "Bearer token",
          },
        } as Request,
        {} as Response,
        ((nextError?: unknown) => {
          captured = nextError;
        }) as NextFunction
      );
    } finally {
      restore();
    }

    return captured as {
      code?: string;
      message?: string;
    };
  };

  const expiredError = await run(expired);
  const malformedError = await run(
    new Error("jwt malformed")
  );

  assert.equal(
    expiredError.code,
    ErrorCode.TOKEN_EXPIRED
  );
  assert.equal(
    malformedError.code,
    ErrorCode.INVALID_TOKEN
  );
  assert.equal(
    malformedError.message,
    "Invalid access token."
  );
});

test("login does not disclose account state when the password is wrong", async () => {
  const restores = [
    replaceStatic(
      AuthRepository,
      "findUserByEmail",
      async () => null
    ),
    replaceStatic(
      PasswordUtil,
      "verify",
      async () => false
    ),
  ];

  try {
    await assert.rejects(
      () =>
        LoginService.login({
          email: "nobody@example.com",
          password: "Password1!",
          deviceIdentifier: "device",
          platform: "WEB",
        }),
      (error: unknown) => {
        const appError = error as {
          code?: string;
          message?: string;
        };

        assert.equal(
          appError.code,
          ErrorCode.INVALID_CREDENTIALS
        );
        assert.equal(
          appError.message,
          "Invalid email or password."
        );
        return true;
      }
    );
  } finally {
    for (const restore of restores) {
      restore();
    }
  }
});
