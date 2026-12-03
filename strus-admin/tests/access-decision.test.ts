import test from "node:test";
import assert from "node:assert/strict";

import { classifyAdminAccessFailure } from "../src/features/auth/access-decision";

test("classifies an active administrator access denial as forbidden", () => {
  assert.equal(
    classifyAdminAccessFailure({
      status: 403,
      code: "PLATFORM_ACCESS_DENIED",
      message: "Denied",
    }),
    "forbidden"
  );

  assert.equal(
    classifyAdminAccessFailure({
      status: 403,
      code: "FORBIDDEN",
      message: "Account inactive",
    }),
    "forbidden"
  );
});

test("classifies invalid or revoked sessions as expired", () => {
  assert.equal(
    classifyAdminAccessFailure({
      status: 401,
      code: "UNAUTHORIZED",
      message: "No session",
    }),
    "expired"
  );

  assert.equal(
    classifyAdminAccessFailure({
      status: 401,
      code: "SESSION_REVOKED",
      message: "Revoked",
    }),
    "expired"
  );
});

test("login credential failures stay on the login form", () => {
  for (const code of [
    "INVALID_CREDENTIALS",
    "PASSWORD_NOT_SET",
    "EMAIL_NOT_VERIFIED",
    "RATE_LIMITED",
    "RATE_LIMIT_EXCEEDED",
  ]) {
    assert.equal(
      classifyAdminAccessFailure({
        code,
        message: "Login failure",
      }),
      "error",
      `expected ${code} to remain a retryable form error`
    );
  }
});

test("network and unknown failures are retryable errors", () => {
  assert.equal(
    classifyAdminAccessFailure({
      code: "NETWORK_ERROR",
      message: "Offline",
    }),
    "error"
  );

  assert.equal(classifyAdminAccessFailure(null), "error");
});
