import { Router } from "express";

import {
  authenticate,
} from "../../auth/middleware/auth.middleware.js";

import {
  PlatformAdminRole,
} from "../../../generated/prisma/enums.js";

import { AdminController } from "../controllers/admin.controller.js";
import { AdminUserController } from "../controllers/admin-user.controller.js";
import { PlatformAdminManagementController } from "../controllers/platform-admin-management.controller.js";

import {
  enforceAdminMutationRateLimit,
  enforceAdminReadRateLimit,
  requirePlatformAdmin,
  requirePlatformRole,
  requirePrimaryOwner,
} from "../middleware/platform-admin.middleware.js";

const router = Router();

// ==================================================
// Current Platform Administrator
// ==================================================

router.get(
  "/me",
  authenticate,
  enforceAdminReadRateLimit,
  requirePlatformAdmin(),
  AdminController.me
);

// ==================================================
// User Management
// ==================================================

router.get(
  "/users",
  authenticate,
  enforceAdminReadRateLimit,
  requirePlatformAdmin(),
  requirePlatformRole(
    PlatformAdminRole.PLATFORM_SUPER_ADMIN,
    PlatformAdminRole.PLATFORM_ADMIN
  ),
  AdminUserController.list
);

router.get(
  "/users/:userId",
  authenticate,
  enforceAdminReadRateLimit,
  requirePlatformAdmin(),
  requirePlatformRole(
    PlatformAdminRole.PLATFORM_SUPER_ADMIN,
    PlatformAdminRole.PLATFORM_ADMIN
  ),
  AdminUserController.getById
);

router.post(
  "/users/:userId/suspend",
  authenticate,
  enforceAdminMutationRateLimit,
  requirePlatformAdmin(),
  requirePlatformRole(
    PlatformAdminRole.PLATFORM_SUPER_ADMIN
  ),
  AdminUserController.suspend
);

router.post(
  "/users/:userId/reactivate",
  authenticate,
  enforceAdminMutationRateLimit,
  requirePlatformAdmin(),
  requirePlatformRole(
    PlatformAdminRole.PLATFORM_SUPER_ADMIN
  ),
  AdminUserController.reactivate
);

// ==================================================
// Administrator Management (primary owner only)
// ==================================================

router.get(
  "/administrators",
  authenticate,
  enforceAdminReadRateLimit,
  requirePlatformAdmin(),
  requirePrimaryOwner(),
  PlatformAdminManagementController.list
);

router.get(
  "/administrators/lookup",
  authenticate,
  enforceAdminReadRateLimit,
  requirePlatformAdmin(),
  requirePrimaryOwner(),
  PlatformAdminManagementController.lookup
);

router.get(
  "/administrators/:adminId",
  authenticate,
  enforceAdminReadRateLimit,
  requirePlatformAdmin(),
  requirePrimaryOwner(),
  PlatformAdminManagementController.getById
);

router.post(
  "/administrators",
  authenticate,
  enforceAdminMutationRateLimit,
  requirePlatformAdmin(),
  requirePrimaryOwner(),
  PlatformAdminManagementController.create
);

router.post(
  "/administrators/:adminId/role",
  authenticate,
  enforceAdminMutationRateLimit,
  requirePlatformAdmin(),
  requirePrimaryOwner(),
  PlatformAdminManagementController.changeRole
);

router.post(
  "/administrators/:adminId/suspend",
  authenticate,
  enforceAdminMutationRateLimit,
  requirePlatformAdmin(),
  requirePrimaryOwner(),
  PlatformAdminManagementController.suspend
);

router.post(
  "/administrators/:adminId/restore",
  authenticate,
  enforceAdminMutationRateLimit,
  requirePlatformAdmin(),
  requirePrimaryOwner(),
  PlatformAdminManagementController.restore
);

router.post(
  "/administrators/:adminId/revoke",
  authenticate,
  enforceAdminMutationRateLimit,
  requirePlatformAdmin(),
  requirePrimaryOwner(),
  PlatformAdminManagementController.revoke
);

router.post(
  "/administrators/:adminId/regrant",
  authenticate,
  enforceAdminMutationRateLimit,
  requirePlatformAdmin(),
  requirePrimaryOwner(),
  PlatformAdminManagementController.regrant
);

export {
  router as adminRoutes,
};
