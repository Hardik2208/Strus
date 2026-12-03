import assert from "node:assert/strict";
import test from "node:test";

import type { Request } from "express";

import { AppError } from "../src/core/errors/AppError.js";
import { ErrorCode } from "../src/core/errors/ErrorCodes.js";
import {
  authRateLimitIdentities,
  normalizeAuthEmail,
} from "../src/modules/auth/utils/auth-rate-limit-identity.js";
import {
  INVALID_LOGOUT_TOKEN_MESSAGE,
  uniformLogoutTokenError,
} from "../src/modules/auth/utils/logout-error.js";

function fakeRequest(ip: string, email?: unknown): Request {
  return {
    ip,
    socket: { remoteAddress: ip },
    body: email === undefined ? {} : { email },
  } as unknown as Request;
}

test("auth rate-limit email is validated and normalized before key creation", () => {
  assert.equal(
    normalizeAuthEmail("  User@Example.COM "),
    "user@example.com"
  );
  assert.equal(normalizeAuthEmail("not-an-email"), "");
  assert.equal(normalizeAuthEmail(123), "");
});

test("auth rate limits keep independent per-IP and per-account buckets", () => {
  const first = authRateLimitIdentities(
    fakeRequest("203.0.113.10", "  User@Example.COM ")
  );
  const sameAccountOtherIp = authRateLimitIdentities(
    fakeRequest("203.0.113.11", "user@example.com")
  );
  const sameIpOtherAccount = authRateLimitIdentities(
    fakeRequest("203.0.113.10", "other@example.com")
  );
  const invalidEmail = authRateLimitIdentities(
    fakeRequest("203.0.113.10", "not-an-email")
  );
  const anotherInvalidEmail = authRateLimitIdentities(
    fakeRequest("203.0.113.11", "also-invalid")
  );

  assert.notEqual(first.perIp, first.perAccount);
  assert.equal(first.perIp, sameIpOtherAccount.perIp);
  assert.notEqual(first.perIp, sameAccountOtherIp.perIp);
  assert.equal(first.perAccount, sameAccountOtherIp.perAccount);
  assert.notEqual(first.perAccount, sameIpOtherAccount.perAccount);
  assert.equal(invalidEmail.perAccount, anotherInvalidEmail.perAccount);
  assert.notEqual(first.perAccount, invalidEmail.perAccount);
});

test("all invalid logout tokens map to one 401 INVALID_TOKEN response", () => {
  const jwtError = new Error("jwt malformed");
  jwtError.name = "JsonWebTokenError";

  for (const error of [
    jwtError,
    new AppError("Invalid refresh token.", 401, ErrorCode.INVALID_TOKEN),
    new AppError("Session revoked.", 401, ErrorCode.SESSION_REVOKED),
  ]) {
    const mapped = uniformLogoutTokenError(error);

    assert.ok(mapped);
    assert.equal(mapped.statusCode, 401);
    assert.equal(mapped.code, ErrorCode.INVALID_TOKEN);
    assert.equal(mapped.message, INVALID_LOGOUT_TOKEN_MESSAGE);
  }

  assert.equal(
    uniformLogoutTokenError(new Error("database unavailable")),
    null
  );
  assert.equal(
    uniformLogoutTokenError(
      new AppError("Forbidden", 403, ErrorCode.FORBIDDEN)
    ),
    null
  );
});
