import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const forgotPasswordPath = fileURLToPath(
  new URL(
    "../src/modules/auth/services/forgot-password.service.ts",
    import.meta.url
  )
);

const resetPasswordPath = fileURLToPath(
  new URL(
    "../src/modules/auth/services/reset-password.service.ts",
    import.meta.url
  )
);

test("forgot-password service uses structured logger, not console.error", () => {
  const source = readFileSync(forgotPasswordPath, "utf-8");

  assert.ok(
    !source.includes(".catch(console.error)"),
    "forgot-password must not use .catch(console.error)"
  );

  assert.ok(
    source.includes("logger.error"),
    "forgot-password must use the structured logger"
  );

  assert.ok(
    source.includes('from "../../../core/logger/logger.js"'),
    "forgot-password must import the structured logger"
  );
});

test("reset-password service uses structured logger, not console.error", () => {
  const source = readFileSync(resetPasswordPath, "utf-8");

  assert.ok(
    !source.includes(".catch(console.error)"),
    "reset-password must not use .catch(console.error)"
  );

  assert.ok(
    source.includes("logger.error"),
    "reset-password must use the structured logger"
  );

  assert.ok(
    source.includes('from "../../../core/logger/logger.js"'),
    "reset-password must import the structured logger"
  );
});

test("forgot-password preserves anti-enumeration early return", () => {
  const source = readFileSync(forgotPasswordPath, "utf-8");

  // The service must return silently when the user does not exist.
  assert.ok(
    source.includes("if (!user)") &&
      source.includes("return;"),
    "forgot-password must return silently for unknown emails"
  );

  // It must not throw a user-not-found error.
  assert.ok(
    !source.includes("USER_NOT_FOUND"),
    "forgot-password must not reveal user existence via error codes"
  );
});

test("password reset email failures are logged without leaking secrets", () => {
  const forgotSource = readFileSync(forgotPasswordPath, "utf-8");
  const resetSource = readFileSync(resetPasswordPath, "utf-8");

  // Extract each logger.error(...) call and verify it does not include the
  // raw OTP variable or reset token variable as a logged field.
  const forgotLoggerCalls =
    forgotSource.match(/logger\.error\([\s\S]*?\);/g) ?? [];

  assert.ok(
    forgotLoggerCalls.length > 0,
    "forgot-password should contain logger.error calls"
  );

  for (const call of forgotLoggerCalls) {
    // The OTP variable must not be logged as a value.
    assert.ok(
      !/\botp\s*[,:}]/.test(call),
      "forgot-password logger must not log the OTP value"
    );
  }

  const resetLoggerCalls =
    resetSource.match(/logger\.error\([\s\S]*?\);/g) ?? [];

  assert.ok(
    resetLoggerCalls.length > 0,
    "reset-password should contain logger.error calls"
  );

  for (const call of resetLoggerCalls) {
    assert.ok(
      !/\bresetToken\b/.test(call),
      "reset-password logger must not log the reset token"
    );
  }

  // The logger calls should include a stage identifier for observability.
  assert.ok(
    forgotSource.includes("stage:"),
    "forgot-password logger should include a stage identifier"
  );

  assert.ok(
    resetSource.includes("stage:"),
    "reset-password logger should include a stage identifier"
  );
});

test("forgot-password dispatches the OTP email after persisting the session", () => {
  const source = readFileSync(forgotPasswordPath, "utf-8");

  // Both the new-session and resend paths must dispatch an email. A regression
  // that drops the send (or moves it before persistence) would leave the user
  // with a stored OTP they never receive.
  const emailCalls = [...source.matchAll(/sendForgotPasswordOtp\(/g)].map(
    (match) => match.index ?? -1
  );

  assert.ok(
    emailCalls.length >= 2,
    "both the new-session and resend paths must dispatch an OTP email"
  );

  const saveIndex = source.indexOf("ForgotPasswordCacheService.save(");
  const updateIndex = source.indexOf("ForgotPasswordCacheService.update(");

  assert.ok(saveIndex > -1, "new-session path must persist the session");
  assert.ok(updateIndex > -1, "resend path must persist the session");

  assert.ok(
    emailCalls.some((index) => index > saveIndex),
    "new-session email must be dispatched after the session is saved"
  );

  assert.ok(
    emailCalls.some((index) => index > updateIndex),
    "resend email must be dispatched after the session is updated"
  );

  // The email must carry the freshly generated OTP, not a stale value.
  assert.ok(
    /sendForgotPasswordOtp\([\s\S]{0,80}?\botp\b/.test(source),
    "email must be sent with the generated OTP"
  );
});

test("email delivery failures do not change the client response", () => {
  const forgotSource = readFileSync(forgotPasswordPath, "utf-8");

  // The email send is fire-and-forget (void) and the catch handler only logs.
  // It must not re-throw or return an error to the client.
  const catchBlocks = forgotSource.match(
    /\.catch\(\(emailError: unknown\) => \{[\s\S]*?\}\);/g
  );

  assert.ok(
    catchBlocks && catchBlocks.length >= 2,
    "forgot-password should have fire-and-forget catch handlers"
  );

  for (const block of catchBlocks ?? []) {
    assert.ok(
      !block.includes("throw"),
      "email catch handler must not re-throw"
    );
  }
});
