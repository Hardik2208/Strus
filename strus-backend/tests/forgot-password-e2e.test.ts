import assert from "node:assert/strict";
import test from "node:test";

import {
  closeRedis,
  connectRedis,
  redis,
} from "../src/core/cache/redis.js";
import { prisma } from "../src/core/database/prisma.js";
import { ForgotPasswordCacheService } from "../src/modules/auth/cache/forgot-password-cache.service.js";
import { ForgotPasswordService } from "../src/modules/auth/services/forgot-password.service.js";
import { ResetPasswordService } from "../src/modules/auth/services/reset-password.service.js";
import { OtpUtil } from "../src/modules/auth/utils/otp.util.js";
import { PasswordUtil } from "../src/modules/auth/utils/password.util.js";

const integrationEnabled =
  process.env.STRUS_DB_INTEGRATION === "1";

/**
 * End-to-end credential lifecycle:
 *
 *   OTP session -> verifyOtp (issues reset JWT + binds jti hash in Redis)
 *   -> resetPassword (verifies JWT, consumes the bound hash, updates password)
 *
 * This is the exact path that failed in production. It must run against an
 * isolated test database (STRUS_DB_INTEGRATION=1), never the dev database.
 */
test(
  "OTP verification through successful password reset",
  { skip: !integrationEnabled },
  async () => {
    await connectRedis();

    const email = `e2e-reset-${Date.now()}@example.com`;
    const otp = "123456";
    const oldPassword = "OldPass1!";
    const newPassword = "NewPass1!";
    const key = `forgot-password:${email}`;

    let userId: string | undefined;

    try {
      const user = await prisma.user.create({
        data: {
          email,
          passwordHash: await PasswordUtil.hash(oldPassword),
          status: "ACTIVE",
        },
      });

      userId = user.id;

      // Simulate the OTP session created by sendOtp.
      await ForgotPasswordCacheService.save({
        email,
        otpHash: OtpUtil.hash(otp),
        attemptCount: 0,
        resendCount: 0,
        nextRetryAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 600_000).toISOString(),
      });

      // Step 1: verify the OTP and obtain the reset credential.
      const resetToken = await ForgotPasswordService.verifyOtp(
        email,
        otp
      );

      assert.ok(
        resetToken && resetToken.length > 0,
        "verifyOtp must return a reset token"
      );

      // The reset window must be refreshed to the full TTL, not inherited
      // from the OTP request.
      const ttl = await redis.ttl(key);
      assert.ok(
        ttl > 590,
        `reset window must be ~600s, got ${ttl}s`
      );

      // Step 2: submit the new password with the reset credential.
      await ResetPasswordService.resetPassword(
        resetToken,
        newPassword
      );

      const updated = await prisma.user.findUnique({
        where: { id: user.id },
      });

      assert.ok(
        updated?.passwordHash,
        "password hash must be present after reset"
      );

      assert.equal(
        await PasswordUtil.verify(
          newPassword,
          updated!.passwordHash!
        ),
        true,
        "the new password must verify"
      );

      assert.equal(
        await PasswordUtil.verify(
          oldPassword,
          updated!.passwordHash!
        ),
        false,
        "the old password must no longer verify"
      );

      assert.equal(
        await redis.exists(key),
        0,
        "the forgot-password session must be consumed"
      );

      // Step 3: replaying the same reset token must be rejected.
      await assert.rejects(
        () =>
          ResetPasswordService.resetPassword(
            resetToken,
            "Another1!"
          ),
        (error: unknown) =>
          (error as { statusCode?: number }).statusCode === 400
      );
    } finally {
      await redis.del(key);

      if (userId) {
        // Cleanup is limited to the single user created by this test.
        await prisma.user.deleteMany({
          where: { id: userId },
        });
      }

      await closeRedis();
    }
  }
);

test(
  "an account without an existing password can set one via OTP reset",
  { skip: !integrationEnabled },
  async () => {
    await connectRedis();

    const email = `e2e-oauth-reset-${Date.now()}@example.com`;
    const otp = "654321";
    const newPassword = "NewPass1!";
    const key = `forgot-password:${email}`;

    let userId: string | undefined;

    try {
      // OAuth-only account: no password hash.
      const user = await prisma.user.create({
        data: {
          email,
          passwordHash: null,
          status: "ACTIVE",
        },
      });

      userId = user.id;

      await ForgotPasswordCacheService.save({
        email,
        otpHash: OtpUtil.hash(otp),
        attemptCount: 0,
        resendCount: 0,
        nextRetryAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 600_000).toISOString(),
      });

      const resetToken = await ForgotPasswordService.verifyOtp(
        email,
        otp
      );

      await ResetPasswordService.resetPassword(
        resetToken,
        newPassword
      );

      const updated = await prisma.user.findUnique({
        where: { id: user.id },
      });

      assert.ok(
        updated?.passwordHash,
        "an OAuth-only account must be able to set a password"
      );

      assert.equal(
        await PasswordUtil.verify(
          newPassword,
          updated!.passwordHash!
        ),
        true,
        "the new password must verify"
      );
    } finally {
      await redis.del(key);

      if (userId) {
        await prisma.user.deleteMany({
          where: { id: userId },
        });
      }

      await closeRedis();
    }
  }
);
