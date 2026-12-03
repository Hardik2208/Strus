import { Router } from "express";

import { authenticate } from "../../auth/middleware/auth.middleware.js";
import { MilestoneController } from "../controllers/milestone.controller.js";
import { MilestoneExtensionController } from "../controllers/milestone-extension.controller.js";
import { ProjectAssetController } from "../controllers/project-asset.controller.js";
import { uploadProjectAssets } from "../middleware/project-asset-upload.middleware.js";
import { ExecutionAuditController } from "../controllers/execution-audit.controller.js";

const router = Router();

// ==================================================
// Execution Plan
// ==================================================

router.post(
  "/projects/:projectId/execution-plan",
  authenticate,
  MilestoneController.createPlan
);

router.get(
  "/projects/:projectId/execution-plan",
  authenticate,
  MilestoneController.getPlan
);

router.patch(
  "/projects/:projectId/execution-plan",
  authenticate,
  MilestoneController.updatePlan
);

router.delete(
  "/projects/:projectId/execution-plan",
  authenticate,
  MilestoneController.deletePlan
);


// ==================================================
// Milestone Extensions
// ==================================================

router.post(
  "/projects/:projectId/milestone-extensions",
  authenticate,
  MilestoneExtensionController.create
);

router.get(
  "/projects/:projectId/milestones/:milestoneId/extensions",
  authenticate,
  MilestoneExtensionController.listByMilestone
);

// ==================================================
// Project Assets
// ==================================================

router.post(
  "/projects/:projectId/assets",
  authenticate,
  uploadProjectAssets,
  ProjectAssetController.create
);

router.get(
  "/projects/:projectId/assets",
  authenticate,
  ProjectAssetController.list
);

router.get(
  "/projects/:projectId/assets/:assetId/files/:fileId/access-url",
  authenticate,
  ProjectAssetController.getFileAccessUrl
);

router.get(
  "/projects/:projectId/assets/:assetId",
  authenticate,
  ProjectAssetController.get
);

router.post(
  "/projects/:projectId/assets/:assetId/files",
  authenticate,
  uploadProjectAssets,
  ProjectAssetController.addFiles
);

router.delete(
  "/projects/:projectId/assets/:assetId",
  authenticate,
  ProjectAssetController.delete
);

// ==================================================
// Execution Audit
// ==================================================

router.get(
  "/projects/:projectId/audits",
  authenticate,
  ExecutionAuditController.getByProject
);

export default router;