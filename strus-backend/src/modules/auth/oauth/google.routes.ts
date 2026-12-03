import { Router } from "express";

import { GoogleController } from "./google.controller.js";
import { authRateLimit } from "../middleware/auth-rate-limit.middleware.js";

import { RATE_LIMITS } from "../../../core/rate-limit/rate-limit.config.js";

const router = Router();

router.post(
  "/google",
  authRateLimit(RATE_LIMITS.AUTH_GOOGLE, { includeEmail: false }),
  GoogleController.login
);

export default router;