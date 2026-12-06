import { redis } from "../../../core/cache/redis.js";
import { safeJsonGet } from "../../../core/cache/safe-json-get.js";

import { AuthConstants } from "../constants/auth.constants.js";

import type { ForgotPasswordSession } from "../types/forgot-password-session.js";

const CONSUME_OTP_SCRIPT = `
local value = redis.call("GET", KEYS[1])

if not value then
  return nil
end

local session = cjson.decode(value)

if session.otpHash ~= ARGV[1] then
  return nil
end

session.otpHash = ""
session.attemptCount = 0
session.resetTokenHash = ARGV[2]
session.expiresAt = ARGV[4]

local encoded = cjson.encode(session)
local ttl = tonumber(ARGV[3])

-- Start a fresh reset window from verification time. Inheriting the OTP
-- request's remaining TTL would leave almost no time to submit the new
-- password when the code is verified near the end of the OTP window.
if ttl and ttl > 0 then
  redis.call("SET", KEYS[1], encoded, "EX", ttl)
else
  redis.call("DEL", KEYS[1])
end

return encoded
`;

const CONSUME_RESET_TOKEN_SCRIPT = `
local value = redis.call("GET", KEYS[1])

if not value then
  return nil
end

local session = cjson.decode(value)

if session.resetTokenHash ~= ARGV[1] then
  return nil
end

session.resetTokenHash = ""

local encoded = cjson.encode(session)
local ttl = redis.call("TTL", KEYS[1])

if ttl > 0 then
  redis.call("SET", KEYS[1], encoded, "EX", ttl)
else
  redis.call("DEL", KEYS[1])
end

return encoded
`;

const RECORD_FAILED_ATTEMPT_SCRIPT = `
local value = redis.call("GET", KEYS[1])

if not value then
  return nil
end

local session = cjson.decode(value)

if session.otpHash == nil or session.otpHash == "" or session.otpHash ~= ARGV[1] then
  return nil
end

local attempts = (tonumber(session.attemptCount) or 0) + 1
local maxAttempts = tonumber(ARGV[2])
session.attemptCount = attempts

local encoded = cjson.encode(session)
local ttl = redis.call("TTL", KEYS[1])

if ttl > 0 and attempts < maxAttempts then
  redis.call("SET", KEYS[1], encoded, "EX", ttl)
else
  redis.call("DEL", KEYS[1])
end

return encoded
`;

const RESTORE_RESET_TOKEN_SCRIPT = `
local value = redis.call("GET", KEYS[1])

if not value then
  return nil
end

local session = cjson.decode(value)

if session.resetTokenHash ~= nil and session.resetTokenHash ~= "" then
  return nil
end

session.resetTokenHash = ARGV[1]

local encoded = cjson.encode(session)
local ttl = redis.call("TTL", KEYS[1])

if ttl > 0 then
  redis.call("SET", KEYS[1], encoded, "EX", ttl)
else
  redis.call("DEL", KEYS[1])
end

return encoded
`;

export class ForgotPasswordCacheService {
  // ==================================================
  // Key
  // ==================================================

  private static key(email: string) {
    return `forgot-password:${email}`;
  }

  private static async parseEvalResult<T>(
    value: unknown,
    key: string
  ): Promise<T | null> {
    if (typeof value !== "string") {
      return null;
    }

    try {
      return JSON.parse(value) as T;
    } catch {
      await redis.del(key);
      return null;
    }
  }

  // ==================================================
  // Consume OTP On Correct Code
  // ==================================================

  static async consumeOtp(
    email: string,
    otpHash: string,
    resetTokenHash: string
  ): Promise<ForgotPasswordSession | null> {
    const ttlSeconds =
      AuthConstants.FORGOT_PASSWORD_TTL_SECONDS;

    const expiresAt = new Date(
      Date.now() + ttlSeconds * 1000
    ).toISOString();

    const value = await redis.eval(
      CONSUME_OTP_SCRIPT,
      {
        keys: [this.key(email)],
        arguments: [
          otpHash,
          resetTokenHash,
          String(ttlSeconds),
          expiresAt,
        ],
      }
    );

    return this.parseEvalResult<ForgotPasswordSession>(
      value,
      this.key(email)
    );
  }

  // ==================================================
  // Record Invalid OTP Attempt Atomically
  // ==================================================

  static async recordFailedAttempt(
    email: string,
    otpHash: string,
    maxAttempts: number
  ): Promise<{ exhausted: boolean } | null> {
    const value = await redis.eval(
      RECORD_FAILED_ATTEMPT_SCRIPT,
      {
        keys: [this.key(email)],
        arguments: [otpHash, String(maxAttempts)],
      }
    );

    const session =
      await this.parseEvalResult<ForgotPasswordSession>(
        value,
        this.key(email)
      );

    if (!session) {
      return null;
    }

    return {
      exhausted:
        (session.attemptCount ?? 0) >= maxAttempts,
    };
  }

  // ==================================================
  // Consume Reset Token
  // ==================================================

  static async consumeResetToken(
    email: string,
    resetTokenHash: string
  ): Promise<ForgotPasswordSession | null> {
    const value = await redis.eval(
      CONSUME_RESET_TOKEN_SCRIPT,
      {
        keys: [this.key(email)],
        arguments: [resetTokenHash],
      }
    );

    return this.parseEvalResult<ForgotPasswordSession>(
      value,
      this.key(email)
    );
  }

  // ==================================================
  // Restore Reset Token After Downstream Failure
  // ==================================================

  static async restoreResetToken(
    email: string,
    resetTokenHash: string
  ): Promise<void> {
    await redis.eval(RESTORE_RESET_TOKEN_SCRIPT, {
      keys: [this.key(email)],
      arguments: [resetTokenHash],
    });
  }

  // ==================================================
  // Save
  // ==================================================

  static async save(
    session: ForgotPasswordSession
  ): Promise<void> {
    await redis.set(
      this.key(session.email),
      JSON.stringify(session),
      {
        EX:
          AuthConstants.FORGOT_PASSWORD_TTL_SECONDS,
      }
    );
  }

  // ==================================================
  // Get
  // ==================================================

  static async get(
    email: string
  ): Promise<ForgotPasswordSession | null> {
    return safeJsonGet<ForgotPasswordSession>(
      this.key(email)
    );
  }

  // ==================================================
  // Exists
  // ==================================================

  static async exists(
    email: string
  ): Promise<boolean> {
    return (
      (await redis.exists(
        this.key(email)
      )) === 1
    );
  }

  // ==================================================
  // Update
  // ==================================================

  static async update(
    session: ForgotPasswordSession
  ): Promise<void> {
    const ttl = await redis.ttl(
      this.key(session.email)
    );

    await redis.set(
      this.key(session.email),
      JSON.stringify(session),
      {
        EX: ttl > 0 ? ttl : 1,
      }
    );
  }

  // ==================================================
  // Delete
  // ==================================================

  static async delete(
    email: string
  ): Promise<void> {
    await redis.del(this.key(email));
  }

  // ==================================================
  // TTL
  // ==================================================

  static async ttl(
    email: string
  ): Promise<number> {
    return redis.ttl(
      this.key(email)
    );
  }
}