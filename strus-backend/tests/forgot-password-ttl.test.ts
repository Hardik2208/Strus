import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  closeRedis,
  connectRedis,
  redis,
} from "../src/core/cache/redis.js";
import { ForgotPasswordCacheService } from "../src/modules/auth/cache/forgot-password-cache.service.js";
import { AuthConstants } from "../src/modules/auth/constants/auth.constants.js";
import { OtpUtil } from "../src/modules/auth/utils/otp.util.js";

const integrationEnabled =
  process.env.STRUS_DB_INTEGRATION === "1";

const source = (relativePath: string) =>
  readFileSync(
    new URL(`../src/${relativePath}`, import.meta.url),
    "utf8"
  );

test("consumeOtp starts a fresh reset window instead of inheriting the OTP TTL", () => {
  const content = source(
    "modules/auth/cache/forgot-password-cache.service.ts"
  );

  // Extract only the CONSUME_OTP_SCRIPT block; the other scripts legitimately
  // preserve the remaining TTL.
  const match = content.match(
    /const CONSUME_OTP_SCRIPT = `([\s\S]*?)`;/
  );

  assert.ok(match, "CONSUME_OTP_SCRIPT must exist");

  const script = match![1];

  // The consume script must take the new TTL from an argument, not from the
  // remaining TTL of the OTP session.
  assert.ok(
    script.includes("local ttl = tonumber(ARGV[3])"),
    "consumeOtp must use the supplied TTL argument"
  );

  assert.ok(
    !script.includes('local ttl = redis.call("TTL", KEYS[1])'),
    "consumeOtp must not inherit the OTP session TTL"
  );

  assert.ok(
    content.includes("String(ttlSeconds)"),
    "consumeOtp must pass the reset window TTL"
  );
});

test(
  "verifying an OTP near the end of the OTP window still leaves a full reset window",
  { skip: !integrationEnabled },
  async () => {
    await connectRedis();

    const email = `forgot-ttl-${Date.now()}@example.com`;
    const key = `forgot-password:${email}`;
    const otp = "123456";

    try {
      // Simulate a session created nine minutes ago: only 60 seconds left.
      await redis.set(
        key,
        JSON.stringify({
          email,
          otpHash: OtpUtil.hash(otp),
          attemptCount: 0,
          resendCount: 0,
          nextRetryAt: new Date().toISOString(),
          expiresAt: new Date(Date.now() + 60_000).toISOString(),
        }),
        { EX: 60 }
      );

      const consumed =
        await ForgotPasswordCacheService.consumeOtp(
          email,
          OtpUtil.hash(otp),
          "reset-token-hash"
        );

      assert.ok(consumed, "a valid OTP must be consumed");

      const ttl = await redis.ttl(key);

      assert.ok(
        ttl > AuthConstants.FORGOT_PASSWORD_TTL_SECONDS - 5,
        `reset window must be refreshed to ~${AuthConstants.FORGOT_PASSWORD_TTL_SECONDS}s, got ${ttl}s`
      );

      assert.equal(consumed.resetTokenHash, "reset-token-hash");
    } finally {
      await redis.del(key);
      await closeRedis();
    }
  }
);
