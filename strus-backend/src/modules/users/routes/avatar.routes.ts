import { Router } from "express";

import { AvatarController } from "../controllers/avatar.controller.js";

import { authenticate } from "../../auth/middleware/auth.middleware.js";

import {
  uploadAvatar,
  validateAvatarContent,
} from "../../../core/middleware/upload-avatar.middleware.js";

const router = Router();

router.post(
  "/me/avatar",
  authenticate,
  uploadAvatar.single("avatar"),
  validateAvatarContent,
  AvatarController.upload
);

router.delete(
  "/me/avatar",
  authenticate,
  AvatarController.remove
);

router.get(
  "/me/avatar/access-url",
  authenticate,
  AvatarController.getAccessUrl
);

router.get(
  "/:userId/avatar/access-url",
  authenticate,
  AvatarController.getAccessUrlForUser
);

export default router;