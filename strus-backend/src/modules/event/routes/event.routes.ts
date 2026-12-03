import { Router } from "express";

import { authenticate } from "../../auth/middleware/auth.middleware.js";

import { EventController } from "../controllers/event.controller.js";

const router = Router();

// ==================================================
// Dashboard Activities
// ==================================================

router.get(
  "/dashboard/client",
  authenticate,
  EventController.getClientDashboardActivities
);

router.get(
  "/dashboard/professional",
  authenticate,
  EventController.getProfessionalDashboardActivities
);

router.get(
  "/dashboard/:perspective/unread-count",
  authenticate,
  EventController.getUnreadCount
);

router.patch(
  "/dashboard/:perspective/read-all",
  authenticate,
  EventController.markAllRead
);

router.patch(
  "/:eventId/read",
  authenticate,
  EventController.markEventRead
);

export default router;