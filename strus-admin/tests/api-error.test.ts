import test from "node:test";
import assert from "node:assert/strict";

import {
  ADMIN_ERROR_CODES,
  getAdminErrorMessage,
  isForbiddenError,
  isSessionExpiredError,
  normalizeApiError,
} from "../src/lib/api/api-error";

function axiosError(
  status: number,
  data: Record<string, unknown>
): unknown {
  return {
    isAxiosError: true,
    response: {
      status,
      data,
    },
  };
}

test("normalises an axios failure with backend code and message", () => {
  const error = normalizeApiError(
    axiosError(403, {
      code: "PLATFORM_ACCESS_DENIED",
      message: "Platform administrator access is required.",
    })
  );

  assert.deepEqual(error, {
    code: "PLATFORM_ACCESS_DENIED",
    message: "Platform administrator access is required.",
    status: 403,
  });
});

test("normalises an axios network failure without a response", () => {
  const error = normalizeApiError({
    isAxiosError: true,
  });

  assert.equal(error.code, ADMIN_ERROR_CODES.networkError);
  assert.equal(error.status, undefined);
});

test("normalises an axios failure with a non-object body", () => {
  const error = normalizeApiError({
    isAxiosError: true,
    response: { status: 500, data: "boom" },
  });

  assert.equal(error.code, "REQUEST_FAILED");
  assert.equal(error.status, 500);
});

test("normalises plain objects and unknown values safely", () => {
  assert.deepEqual(
    normalizeApiError({
      code: "SESSION_EXPIRED",
      message: "Expired",
      status: 401,
    }),
    {
      code: "SESSION_EXPIRED",
      message: "Expired",
      status: 401,
    }
  );

  assert.deepEqual(normalizeApiError("nope"), {
    code: "REQUEST_FAILED",
    message: "The request could not be completed.",
  });
});

test("classifies forbidden responses from status or code", () => {
  assert.equal(
    isForbiddenError(
      axiosError(403, {
        code: "PLATFORM_ACCESS_DENIED",
        message: "Denied",
      })
    ),
    true
  );

  assert.equal(
    isForbiddenError(
      axiosError(403, { code: "FORBIDDEN", message: "Denied" })
    ),
    true
  );

  assert.equal(
    isForbiddenError(
      axiosError(401, {
        code: "UNAUTHORIZED",
        message: "No session",
      })
    ),
    false
  );
});

test("classifies session expiry responses", () => {
  for (const code of [
    "UNAUTHORIZED",
    "TOKEN_EXPIRED",
    "SESSION_EXPIRED",
    "SESSION_REVOKED",
  ]) {
    assert.equal(
      isSessionExpiredError(
        axiosError(401, { code, message: "Expired" })
      ),
      true,
      `expected ${code} to be treated as an expired session`
    );
  }

  assert.equal(
    isSessionExpiredError(
      axiosError(401, {
        code: "INVALID_CREDENTIALS",
        message: "Wrong password",
      })
    ),
    false
  );
});

test("maps backend error codes to administrator-facing messages", () => {
  assert.equal(
    getAdminErrorMessage({
      code: "INVALID_CREDENTIALS",
      message: "raw",
    }),
    "The email or password is incorrect."
  );

  assert.equal(
    getAdminErrorMessage({
      code: "PLATFORM_ACCESS_DENIED",
      message: "raw",
    }),
    "This account does not have active platform administrator access."
  );

  assert.equal(
    getAdminErrorMessage({
      code: "SESSION_REVOKED",
      message: "raw",
    }),
    "Your session has expired. Sign in again."
  );

  assert.equal(
    getAdminErrorMessage({
      code: "RATE_LIMIT_EXCEEDED",
      message: "raw",
    }),
    "Too many attempts. Wait a moment and try again."
  );
});
