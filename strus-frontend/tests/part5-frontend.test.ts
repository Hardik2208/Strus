/**
 * Part 5 pure/static frontend contract checks.
 *
 * These checks read source text only. They are NOT DOM interaction tests and
 * NOT live API/DB/Cloudinary tests.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = (relativePath: string) =>
  readFileSync(
    new URL(`../src/${relativePath}`, import.meta.url),
    "utf8"
  );

const backendSource = (relativePath: string) =>
  readFileSync(
    new URL(`../../strus-backend/src/${relativePath}`, import.meta.url),
    "utf8"
  );

test("plan management states align with backend DRAFT and stage gates", () => {
  const page = source(
    "features/execution/pages/ProjectExecutionTab.tsx"
  );

  assert.ok(page.includes("project.status === 'DRAFT'"));
  assert.ok(page.includes("currentParticipant.isError"));
  assert.equal(page.includes("onCancel={() => {}}"), false);
});

test("builder hides cancel in create mode and surfaces participant load states", () => {
  const builder = source(
    "features/execution/components/ExecutionPlanBuilder.tsx"
  );

  assert.ok(builder.includes("onCancel?: () => void"));
  assert.ok(builder.includes("{onCancel && ("));
  assert.ok(builder.includes("participantsLoading"));
  assert.ok(builder.includes("participantsError"));
  assert.ok(builder.includes("refetchParticipants"));
});

test("submission history surfaces revision state and milestone review prerequisite", () => {
  const history = source(
    "features/execution/components/SubmissionHistory.tsx"
  );
  const panel = source(
    "features/execution/components/MilestoneDeliveryPanel.tsx"
  );

  assert.ok(history.includes("revisionsLoading"));
  assert.ok(history.includes("revisionsError"));
  assert.ok(history.includes("milestoneStatus === 'SUBMITTED'"));
  assert.ok(panel.includes("revisions.isLoading"));
  assert.ok(panel.includes("revisions.isError"));
  assert.ok(panel.includes("void revisions.refetch()"));
});

test("query invalidation and plan error handling are consistent", () => {
  const mutations = source(
    "features/execution/hooks/useExecutionMutations.ts"
  );
  const service = source(
    "features/execution/api/execution.service.ts"
  );
  const viewer = source(
    "features/execution/components/ExecutionPlanViewer.tsx"
  );

  assert.ok(mutations.includes("executionKeys.revisionsAll()"));
  assert.equal(service.includes("response?.status === 404"), false);
  assert.ok(viewer.includes("canManagePlan: boolean"));
  assert.equal(viewer.includes("canManagePlan = isCreator"), false);
});

test("all 19 frontend execution calls match registered backend routes", () => {
  const service = source(
    "features/execution/api/execution.service.ts"
  );
  const executionRoutes = backendSource(
    "modules/execution/routes/execution.routes.ts"
  );
  const submissionRoutes = backendSource(
    "modules/execution/routes/submission.routes.ts"
  );
  const routeSource = executionRoutes + submissionRoutes;

  const calls = [
    ["get", "/execution/projects/${projectId}/execution-plan", "/projects/:projectId/execution-plan"],
    ["post", "/execution/projects/${projectId}/execution-plan", "/projects/:projectId/execution-plan"],
    ["patch", "/execution/projects/${projectId}/execution-plan", "/projects/:projectId/execution-plan"],
    ["delete", "/execution/projects/${projectId}/execution-plan", "/projects/:projectId/execution-plan"],
    ["get", "/execution/projects/${projectId}/assets", "/projects/:projectId/assets"],
    ["get", "/execution/projects/${projectId}/assets/${assetId}", "/projects/:projectId/assets/:assetId"],
    ["post", "/execution/projects/${projectId}/assets", "/projects/:projectId/assets"],
    ["post", "/execution/projects/${projectId}/assets/${assetId}/files", "/projects/:projectId/assets/:assetId/files"],
    ["get", "/execution/projects/${projectId}/assets/${assetId}/files/${fileId}/access-url", "/projects/:projectId/assets/:assetId/files/:fileId/access-url"],
    ["delete", "/execution/projects/${projectId}/assets/${assetId}", "/projects/:projectId/assets/:assetId"],
    ["get", "/execution/milestones/${milestoneId}/submissions", "/milestones/:milestoneId/submissions"],
    ["get", "/execution/milestones/${milestoneId}/revisions", "/milestones/:milestoneId/revisions"],
    ["get", "/execution/submissions/${submissionId}/attachments/${attachmentId}", "/submissions/:submissionId/attachments/:attachmentId"],
    ["post", "/execution/milestones/${milestoneId}/submissions", "/milestones/:milestoneId/submissions"],
    ["patch", "/execution/submissions/${submissionId}/approve", "/submissions/:submissionId/approve"],
    ["patch", "/execution/submissions/${submissionId}/request-revision", "/submissions/:submissionId/request-revision"],
    ["post", "/execution/projects/${projectId}/milestone-extensions", "/projects/:projectId/milestone-extensions"],
    ["get", "/execution/projects/${projectId}/milestones/${milestoneId}/extensions", "/projects/:projectId/milestones/:milestoneId/extensions"],
    ["get", "/execution/projects/${projectId}/audits", "/projects/:projectId/audits"],
  ] as const;

  for (const [method, callPath, backendPath] of calls) {
    assert.ok(service.includes(callPath), `Missing frontend call ${callPath}`);
    assert.ok(
      routeSource.includes(
        `router.${method}(\n  "${backendPath}"`
      ),
      `Missing backend route ${method.toUpperCase()} ${backendPath}`
    );
  }

  const routeCount =
    (routeSource.match(/router\.(get|post|patch|delete)\(/g) ?? [])
      .length;
  assert.equal(routeCount, 21);

  assert.ok(
    routeSource.includes('router.get(\n  "/submissions/:submissionId"')
  );
  assert.ok(
    routeSource.includes(
      'router.get(\n  "/workspaces/:workspaceId/pending-reviews"'
    )
  );
});
