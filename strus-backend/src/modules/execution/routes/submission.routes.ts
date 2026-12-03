import { Router } from "express";

import { authenticate } from "../../auth/middleware/auth.middleware.js";
import { SubmissionController } from "../controllers/submission.controller.js";
import { uploadSubmissionAttachments } from "../middleware/submission-upload.middleware.js";
import { SubmissionReviewController } from "../controllers/submission-review.controller.js";

const router = Router();

// ==================================================
// Milestone Submissions
// ==================================================

router.post(
  "/milestones/:milestoneId/submissions",
  authenticate,
  uploadSubmissionAttachments,
  SubmissionController.create
);

router.get(
  "/milestones/:milestoneId/submissions",
  authenticate,
  SubmissionController.list
);

router.get(
  "/submissions/:submissionId",
  authenticate,
  SubmissionController.get
);

router.get(
  "/submissions/:submissionId/attachments/:attachmentId",
  authenticate,
  SubmissionController.getAttachmentUrl
);

router.get(
  "/milestones/:milestoneId/revisions",
  authenticate,
  SubmissionController.listRevisions
);

// ==================================================
// Submission Review
// ==================================================

router.patch(
  "/submissions/:submissionId/approve",
  authenticate,
  SubmissionReviewController.approve
);

router.patch(
  "/submissions/:submissionId/request-revision",
  authenticate,
  SubmissionReviewController.requestRevision
);

router.get(
  "/workspaces/:workspaceId/pending-reviews",
  authenticate,
  SubmissionReviewController.getPendingReviews
);

export default router;