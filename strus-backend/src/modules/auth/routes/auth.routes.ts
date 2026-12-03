import { Router } from "express";

import { AuthController } from "../controllers/auth.controller.js";
import { authenticate } from "../middleware/auth.middleware.js";
import { SessionController } from "../controllers/session.controller.js";
import { PasswordController } from "../controllers/password.controller.js";
import { ForgotPasswordController } from "../controllers/forgot-password.controller.js";
import { authRateLimit } from "../middleware/auth-rate-limit.middleware.js";
import googleRoutes from "../oauth/google.routes.js";

import { RATE_LIMITS } from "../../../core/rate-limit/rate-limit.config.js";

const router = Router();

// ==================================================
// Register
// ==================================================

router.post(
  "/register",
  authRateLimit(RATE_LIMITS.AUTH_REGISTER),
  AuthController.register
);

// ==================================================
// Verify Email
// ==================================================

router.post(
  "/verify-email",
  authRateLimit(RATE_LIMITS.AUTH_VERIFY_EMAIL),
  AuthController.verifyEmail
);

// ==================================================
// Resend OTP
// ==================================================

router.post(
  "/resend-otp",
  authRateLimit(RATE_LIMITS.AUTH_RESEND_OTP),
  AuthController.resendOtp
);

// ==================================================
// Login
// ==================================================

router.post(
  "/login",
  authRateLimit(RATE_LIMITS.AUTH_LOGIN),
  AuthController.login
);

// ==================================================
// Refresh Token
// ==================================================

router.post(
  "/refresh-token",
  authRateLimit(RATE_LIMITS.AUTH_REFRESH, { includeEmail: false }),
  AuthController.refreshToken
);

// Public logout stays token-based so the refresh-token-bearing frontend
// contract is preserved; the limiter is keyed by IP only.
router.post(
  "/logout",
  authRateLimit(RATE_LIMITS.AUTH_LOGOUT, { includeEmail: false }),
  AuthController.logout
);

router.post(
  "/logout-all",
  authenticate,
  AuthController.logoutAll
);

router.get(
  "/me",
  authenticate,
  AuthController.me
);

// ==================================================
// Session Management
// ==================================================

router.get(
  "/sessions",
  authenticate,
  SessionController.getSessions
);

router.delete(
  "/sessions/others",
  authenticate,
  SessionController.logoutOtherSessions
);

router.delete(
  "/sessions/:sessionId",
  authenticate,
  SessionController.logoutSession
);

// ==================================================
// Password Management
// ==================================================

router.patch(
  "/password",
  authenticate,
  PasswordController.changePassword
);


router.post(
  "/forgot-password",
  authRateLimit(RATE_LIMITS.AUTH_FORGOT_PASSWORD),
  ForgotPasswordController.forgotPassword
);

router.post(
  "/verify-forgot-password",
  authRateLimit(RATE_LIMITS.AUTH_VERIFY_FORGOT_PASSWORD),
  ForgotPasswordController.verifyOtp
);

router.post(
  "/reset-password",
  authRateLimit(RATE_LIMITS.AUTH_RESET_PASSWORD, { includeEmail: false }),
  ForgotPasswordController.resetPassword
);

router.use(
  googleRoutes
);

export default router;