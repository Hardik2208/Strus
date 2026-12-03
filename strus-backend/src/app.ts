import express from "express";

import { env } from "./core/config/env.js";

import {
  helmetMiddleware,
  permissionsPolicyMiddleware,
  corsMiddleware,
  compressionMiddleware,
} from "./core/plugins/index.js";

import healthRoutes from "./routes/health.routes.js";

import {
  errorMiddleware,
  notFoundMiddleware,
  requestIdMiddleware,
  requestLoggerMiddleware,
} from "./core/middleware/index.js";

import { authRoutes } from "./modules/auth/index.js";
import { userRoutes } from "./modules/users/index.js";
import { workspaceRoutes } from "./modules/workspace/index.js";
import { projectRoutes } from "./modules/project/index.js";
import { agreementRoutes } from "./modules/agreement/index.js";
import { executionRoutes } from "./modules/execution/index.js"
import { dashboardRoutes } from "./modules/dashboard/index.js";
import { communicationRoutes } from "./modules/communication/index.js";
import { eventRoutes } from "./modules/event/index.js";
import { negotiationRoutes } from "./modules/negotiation/index.js";
import { disputeRoutes } from "./modules/dispute/index.js";
import { actionRequestRoutes } from "./modules/action-request/index.js";
import { adminRoutes } from "./modules/admin/index.js";

const app = express();

app.use(helmetMiddleware);

app.use(permissionsPolicyMiddleware);

app.use(corsMiddleware);

app.use(compressionMiddleware);

app.use(express.json({ limit: "100kb" }));

app.use(
  express.urlencoded({
    extended: true,
    limit: "100kb",
  })
);

app.use(requestIdMiddleware);

app.use(requestLoggerMiddleware);

const apiPrefix = env.API_PREFIX;

// Health endpoints live under ${API_PREFIX}/health: /, /live and /ready.
app.use(`${apiPrefix}/health`, healthRoutes);
app.use(`${apiPrefix}/auth`, authRoutes);
app.use(`${apiPrefix}/users`, userRoutes);
app.use(`${apiPrefix}/workspaces`, workspaceRoutes);
app.use(`${apiPrefix}/project`, projectRoutes);
app.use(`${apiPrefix}/agreement`, agreementRoutes);
app.use(`${apiPrefix}/execution`, executionRoutes);
app.use(`${apiPrefix}/dashboard`, dashboardRoutes);
app.use(`${apiPrefix}/communication`, communicationRoutes);
app.use(`${apiPrefix}/events`, eventRoutes);
app.use(`${apiPrefix}/negotiation`, negotiationRoutes);
app.use(`${apiPrefix}/disputes`, disputeRoutes);
app.use(`${apiPrefix}/action-requests`, actionRequestRoutes);
app.use(`${apiPrefix}/admin`, adminRoutes);

app.use(notFoundMiddleware);

app.use(errorMiddleware);

export default app;