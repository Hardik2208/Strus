import crypto from "node:crypto";

import jwt from "jsonwebtoken";

import {
  ACCESS_TOKEN_TTL_SECONDS,
  env,
  REFRESH_TOKEN_TTL_SECONDS,
} from "../../../core/config/env.js";
import { AppError } from "../../../core/errors/AppError.js";
import { ErrorCode } from "../../../core/errors/ErrorCodes.js";

import type { JwtPayload } from "../types/jwt-payload.js";
import { JWT_VERIFY_OPTIONS } from "./jwt-verify-options.js";

export class JwtUtil {
  // ==================================================
  // Access Token
  // ==================================================

  static signAccessToken(
    payload: JwtPayload
  ): string {
    return jwt.sign(
      payload,
      env.JWT_ACCESS_SECRET,
      {
        expiresIn:
          ACCESS_TOKEN_TTL_SECONDS,
      }
    );
  }

  // ==================================================
  // Refresh Token
  // ==================================================

  static signRefreshToken(
    payload: JwtPayload
  ): string {
    return jwt.sign(
      {
        ...payload,
        jti:
          payload.jti ??
          crypto.randomUUID(),
      },
      env.JWT_REFRESH_SECRET,
      {
        expiresIn:
          REFRESH_TOKEN_TTL_SECONDS,
      }
    );
  }

  // ==================================================
  // Verify Access Token
  // ==================================================

  static verifyAccessToken(
    token: string
  ): JwtPayload {
    return jwt.verify(
      token,
      env.JWT_ACCESS_SECRET,
      JWT_VERIFY_OPTIONS
    ) as JwtPayload;
  }

  // ==================================================
  // Verify Refresh Token
  // ==================================================

  static verifyRefreshToken(
    token: string
  ): JwtPayload {
    return jwt.verify(
      token,
      env.JWT_REFRESH_SECRET,
      JWT_VERIFY_OPTIONS
    ) as JwtPayload;
  }


  // ==================================================
// Reset Password Token
// ==================================================

static signResetPasswordToken(
  payload: {
    email: string;
    jti?: string;
  }
) {
  return jwt.sign(
    payload,
    env.JWT_RESET_SECRET,
    {
      expiresIn: "10m",
    }
  );
}

static verifyResetPasswordToken(
  token: string
) {
  try {
    return jwt.verify(
      token,
      env.JWT_RESET_SECRET,
      JWT_VERIFY_OPTIONS
    ) as {
      email: string;
      jti?: string;
    };
  } catch (error) {
    if (
      error instanceof Error &&
      error.name === "TokenExpiredError"
    ) {
      throw new AppError(
        "Reset token has expired.",
        401,
        ErrorCode.TOKEN_EXPIRED
      );
    }

    throw new AppError(
      "Invalid reset token.",
      400,
      ErrorCode.INVALID_TOKEN
    );
  }
}

}


