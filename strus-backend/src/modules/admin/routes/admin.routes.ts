import { Router } from "express";

import {
  authenticate,
} from "../../auth/middleware/auth.middleware.js";

import {
  PlatformAdminRole,
} from "../../../generated/prisma/enums.js";

import { AdminController } from "../controllers/admin.controller.js";
import { AdminUserController } from "../controllers/admin-user.controller.js";
import { AdminDisputeController } from "../controllers/admin-dispute.controller.js";
import { AdminAuditController } from "../controllers/admin-audit.controller.js";
import { AdminDashboardController } from "../controllers/admin-dashboard.controller.js";
import { AdminStatisticsController } from "../controllers/admin-statistics.controller.js";
import { AdminWorkerMetricsController } from "../controllers/admin-worker-metrics.controller.js";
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
// Worker Health Metrics (authenticated operators only)
// ==================================================

router.get(
  "/workers/metrics",
  authenticate,
  enforceAdminReadRateLimit,
  requirePlatformAdmin(),
  AdminWorkerMetricsController.get
);

// ==================================================
// Operational Dashboard
// ==================================================

router.get(
  "/dashboard",
  authenticate,
  enforceAdminReadRateLimit,
  requirePlatformAdmin(),
  AdminDashboardController.get
);

// ==================================================
// Platform Business Statistics
// ==================================================

router.get(
  "/statistics",
  authenticate,
  enforceAdminReadRateLimit,
  requirePlatformAdmin(),
  AdminStatisticsController.get
);

// ==================================================
// Dispute Administration
// ==================================================

router.get(
  "/disputes",
  authenticate,
  enforceAdminReadRateLimit,
  requirePlatformAdmin(),
  AdminDisputeController.list
);

router.get(
  "/disputes/:disputeId",
  authenticate,
  enforceAdminReadRateLimit,
  requirePlatformAdmin(),
  AdminDisputeController.getById
);

router.post(
  "/disputes/:disputeId/review",
  authenticate,
  enforceAdminMutationRateLimit,
  requirePlatformAdmin(),
  AdminDisputeController.beginReview
);

router.get(
  "/disputes/:disputeId/submissions/:submissionId/attachments/:attachmentId/url",
  authenticate,
  enforceAdminReadRateLimit,
  requirePlatformAdmin(),
  AdminDisputeController.evidenceUrl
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
// Platform Audit Viewer
// ==================================================

router.get(
  "/audit-logs",
  authenticate,
  enforceAdminReadRateLimit,
  requirePlatformAdmin(),
  requirePlatformRole(
    PlatformAdminRole.PLATFORM_SUPER_ADMIN,
    PlatformAdminRole.PLATFORM_ADMIN
  ),
  AdminAuditController.list
);

router.get(
  "/audit-logs/:auditId",
  authenticate,
  enforceAdminReadRateLimit,
  requirePlatformAdmin(),
  requirePlatformRole(
    PlatformAdminRole.PLATFORM_SUPER_ADMIN,
    PlatformAdminRole.PLATFORM_ADMIN
  ),
  AdminAuditController.getById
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
