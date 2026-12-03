import { AppError } from "../../../core/errors/AppError.js";
import { ErrorCode } from "../../../core/errors/ErrorCodes.js";

import { UserStatus } from "../../../generated/prisma/enums.js";

import { AuthRepository } from "../repositories/auth.repository.js";

import { PasswordUtil } from "../utils/password.util.js";
import { passwordHashForTimingVerification } from "../utils/timing-safe-password.js";

import { SessionService } from "./session.service.js";

import type { AuthResponse } from "../types/auth-response.js";
import type { LoginRequest } from "../types/login-request.js";

export class LoginService {
  // ==================================================
  // Login
  // ==================================================

  static async login(
    data: LoginRequest
  ): Promise<AuthResponse> {
    const email =
      data.email.trim().toLowerCase();

    // ------------------------------------------
    // Find User
    // ------------------------------------------

    const user =
      await AuthRepository.findUserByEmail(
        email
      );

    // Always run one bcrypt comparison. Missing accounts and accounts without
    // a password otherwise return before the hash work and reveal themselves
    // through response timing. The error responses below are unchanged.
    const valid =
      await PasswordUtil.verify(
        data.password,
        passwordHashForTimingVerification(
          user
        )
      );

    if (
      !user ||
      !user.passwordHash ||
      !valid
    ) {
      throw new AppError(
        "Invalid email or password.",
        401,
        ErrorCode.INVALID_CREDENTIALS
      );
    }

    if (
      user.status !== UserStatus.ACTIVE ||
      user.deletedAt
    ) {
      throw new AppError(
        "Account is inactive.",
        403,
        ErrorCode.FORBIDDEN
      );
    }

    // ------------------------------------------
    // Create Session
    // ------------------------------------------

    return SessionService.create({
      userId: user.id,

      profileCompleted:
        user.profileCompleted,

      deviceIdentifier:
        data.deviceIdentifier,

      deviceName:
        data.deviceName,

      platform:
        data.platform,

      browser:
        data.browser,

      operatingSystem:
        data.operatingSystem,
    });
  }
}