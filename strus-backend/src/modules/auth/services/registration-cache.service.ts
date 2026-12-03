import { redis } from "../../../core/cache/redis.js";
import { safeJsonGet } from "../../../core/cache/safe-json-get.js";

import { RedisKeys } from "../constants/redis.keys.js";
import { AuthConstants } from "../constants/auth.constants.js";

import type { RegistrationSession } from "../types/registration-session.js";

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

local encoded = cjson.encode(session)
local ttl = redis.call("TTL", KEYS[1])

if ttl > 0 then
  redis.call("SET", KEYS[1], encoded, "EX", ttl)
else
  redis.call("DEL", KEYS[1])
end

return value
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

const RESTORE_OTP_SCRIPT = `
local value = redis.call("GET", KEYS[1])

if not value then
  return nil
end

local session = cjson.decode(value)

if session.otpHash ~= nil and session.otpHash ~= "" then
  return nil
end

session.otpHash = ARGV[1]

local encoded = cjson.encode(session)
local ttl = redis.call("TTL", KEYS[1])

if ttl > 0 then
  redis.call("SET", KEYS[1], encoded, "EX", ttl)
else
  redis.call("DEL", KEYS[1])
end

return encoded
`;

export class RegistrationCacheService {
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
  // Consume Registration Session On Correct OTP
  // ==================================================

  static async consumeOtp(
    email: string,
    otpHash: string
  ): Promise<RegistrationSession | null> {
    const value = await redis.eval(
      CONSUME_OTP_SCRIPT,
      {
        keys: [RedisKeys.signup(email)],
        arguments: [otpHash],
      }
    );

    return this.parseEvalResult<RegistrationSession>(
      value,
      RedisKeys.signup(email)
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
        keys: [RedisKeys.signup(email)],
        arguments: [otpHash, String(maxAttempts)],
      }
    );

    const session =
      await this.parseEvalResult<RegistrationSession>(
        value,
        RedisKeys.signup(email)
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
  // Restore Registration OTP After Downstream Failure
  // ==================================================

  static async restoreOtp(
    email: string,
    otpHash: string
  ): Promise<void> {
    await redis.eval(RESTORE_OTP_SCRIPT, {
      keys: [RedisKeys.signup(email)],
      arguments: [otpHash],
    });
  }

  // ==================================================
  // Create Registration Session
  // ==================================================

  static async create(
    session: RegistrationSession
  ): Promise<void> {
    await redis.set(
      RedisKeys.signup(session.email),
      JSON.stringify(session),
      {
        EX: AuthConstants.REGISTRATION_TTL_SECONDS,
      }
    );
  }

  // ==================================================
  // Get Registration Session
  // ==================================================

  static async get(
    email: string
  ): Promise<RegistrationSession | null> {
    return safeJsonGet<RegistrationSession>(
      RedisKeys.signup(email)
    );
  }

  // ==================================================
  // Delete Registration Session
  // ==================================================

  static async delete(
    email: string
  ): Promise<void> {
    await redis.del(
      RedisKeys.signup(email)
    );
  }

  // ==================================================
  // Replace Registration Session
  // ==================================================

  static async update(
    session: RegistrationSession
  ): Promise<void> {
    await this.create(session);
  }

  // ==================================================
  // Check Existence
  // ==================================================

  static async exists(
    email: string
  ): Promise<boolean> {
    return (
      (await redis.exists(
        RedisKeys.signup(email)
      )) === 1
    );
  }

  // ==================================================
  // Remaining TTL
  // ==================================================

  static async ttl(
    email: string
  ): Promise<number> {
    return redis.ttl(
      RedisKeys.signup(email)
    );
  }
}