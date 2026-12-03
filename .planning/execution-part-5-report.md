# Execution Module — Part 5 Engineering Report

Date: 2026-11-28

Status: **Complete for automated scope only.** All configured automated checks passed. Manual E2E and live DB/Redis/Cloudinary verification were not executed, so this module is **not production-ready**.

## A. Scope, preservation, and authority

Part 5 was a final integration-hardening pass over the existing, uncommitted Execution Module Parts 1–4. It did not rebuild the module or introduce future scope.

Preserved:

- Parts 1–4 source changes and untracked work remained in the working tree.
- Deleted architecture/domain/database documentation was not restored.
- Backend code and schema were treated as authoritative; stale API docs were treated as evidence only.
- No commit, stage, push, deploy, migration, schema change, production DB write, destructive command, review, or merge was performed.
- Extension, submission, revision, asset, and event contracts were not redesigned. No new endpoint, terminal milestone state, approval-commentary field, pagination API, visibility-update route, or durable outbox was invented.

Working-tree inventory:

- Starting baseline: `git status --porcelain=v1 | wc -l` = 235.
- Final: 238.
- Starting tracked diff: `git diff --stat | tail -n 1` = 190 files changed, 5819 insertions(+), 26435 deletions(-).
- Final tracked diff: 193 files changed, 6327 insertions(+), 26551 deletions(-).

The complete working-tree diff inventory was reviewed at `git diff --stat` level; every Part 5 source hunk was reviewed line by line. The broader Parts 1–4 diff was preserved from prior reports.

## B. Confirmed defects fixed

### Backend

- `strus-backend/src/modules/execution/controllers/milestone.controller.ts`
  - Execution-plan POST and PATCH now call `createExecutionPlanSchema.parse(req.body)`.
  - All plan responses now use `MilestoneMapper` instead of returning raw rows.
- `strus-backend/src/modules/execution/mappers/milestone.mapper.ts`
  - Returns backend-computed `effectiveTotalDays` and `effectiveDeadline`.
  - Preserves ordered `requirements`, `deliverables`, and `acceptanceCriteria` when present.
- `strus-backend/src/modules/execution/mappers/submission.mapper.ts`
  - Returns persisted `timing`.
  - Adds a pending-review projection that converts BigInt attachment `size` with `Number(...)` and omits `url`/`publicId`.
- `strus-backend/src/modules/execution/controllers/submission-review.controller.ts`
  - Uses the pending-review projection.
  - Publishes `PROJECT_COMPLETED` when a manual approval completes the project.
- `strus-backend/src/modules/execution/services/submission-review.service.ts`
  - Returns a stable `{ submission, completedMilestone, startedMilestone, projectCompleted }` result.
  - Replaces incomplete post-review project invalidation with `ProjectCache.syncProject(projectId)`.
  - Auto-approval now publishes existing `MILESTONE_COMPLETED`, `MILESTONE_STARTED`, and `PROJECT_COMPLETED` events.
  - Replaces the incorrect `REVISION_ALREADY_REQUESTED` code on an internal 500 with `INTERNAL_SERVER_ERROR`.
- `strus-backend/src/modules/project/services/project.service.ts`
  - Manual `ACTIVE → COMPLETED` now enforces the existing `hasIncompleteMilestones` guard.
- `strus-backend/src/core/storage/cloudinary.service.ts`
  - Uploads that return no result now reject with a concrete `Error` instead of `undefined`.

### Frontend

- `strus-frontend/src/features/execution/api/execution.service.ts`
  - Removed the broad 404-to-empty-plan catch that hid authorization/project errors.
- `strus-frontend/src/features/execution/pages/ProjectExecutionTab.tsx`
  - Plan create/edit gating now includes backend `DRAFT` status.
  - Participant query errors are surfaced.
- `strus-frontend/src/features/execution/components/ExecutionPlanBuilder.tsx`
  - `onCancel` is optional and omitted in create mode.
  - Participant loading, error, and retry states are rendered.
- `strus-frontend/src/features/execution/components/ExecutionPlanViewer.tsx`
  - `canManagePlan` is required; the hidden creator fallback was removed.
- `strus-frontend/src/features/execution/components/SubmissionHistory.tsx` and `MilestoneDeliveryPanel.tsx`
  - Revision loading/error states and retry are surfaced.
  - Review buttons honor the backend milestone `SUBMITTED` prerequisite.
- `strus-frontend/src/features/execution/hooks/useExecutionMutations.ts`
  - Project-level invalidation now includes `executionKeys.revisionsAll()`.

### Tests added/updated

- `strus-backend/tests/part5-regressions.test.ts` — 5 pure/static backend checks.
- `strus-backend/tests/submission-workflow.test.ts` — cache assertion updated to the new `ProjectCache.syncProject` behavior.
- `strus-frontend/tests/part5-frontend.test.ts` — 5 pure/static frontend checks, including exhaustive 19-call/21-route parity.

Full classification evidence is in `.planning/research/part5-findings-inventory.md`: 46 findings with label occurrences of 21 `FIXED`, 7 `PARTIAL`, 7 `OPEN`, 4 `NOT REPRODUCIBLE`, and 8 `REQUIRES PRODUCT DECISION` (combined labels are counted in each applicable category).

## C. Partial, open, and product-decision findings

Not changed because they require product, schema, migration, or operational approval:

1. Active-milestone unique index: replacing `@@unique([agreementParticipantId, order])` requires a partial unique index migration.
2. Legacy public Cloudinary resources: revoking or migrating previously leaked URLs requires Cloudinary and database operations.
3. Pagination for submission history, pending reviews, and execution audits: no parameters exist today; adding them is a new API contract.
4. Approval-commentary persistence: the optional reviewer `content` has no schema, mapper, audit, or event retention contract.
5. Revision-limit terminal state: backend already returns `409 REVISION_LIMIT_REACHED`; no terminal status was introduced.
6. Workspace owner/admin asset visibility and frontend execution roles: backend viewer scope and UI role derivation are asymmetric.
7. Asset visibility updates: no backend route exists; visibility remains fixed at creation.
8. Auto-approval audit actor: no system-actor convention exists; existing audit rows retain `submittedBy.id` with `autoApproved: true`.
9. Durable outbox/retry: post-commit cache and event failures are logged/swallowed; atomic DB/event delivery was not invented.
10. Concurrent duplicate active submissions: the pre-transaction active-submission check remains race-prone; no invented conflict semantics were added.
11. Stricter MIME sniffing: the existing allowlist, size, count, and duplicate checks were preserved.
12. Soft-deleted assets and previously issued signed URLs: API access is denied, but an already issued URL can remain valid for its 300-second TTL.
13. Asset delivery mode inferred from public-ID prefix: explicit storage-mode metadata requires a migration.
14. Stale `verify-phase2-assets.ts` harness: non-production and not wired into package scripts; not run or rewritten.

## D. Documentation and contract synchronization

- `docs/API/execution.md`
  - Added an authoritative Part 5 route table with methods, payloads, authorization, and `data` shapes.
  - Corrected execution-plan payload to `professionals[].milestones[]`, `PATCH` method, response envelopes, extension response data, milestone computed fields, and unpaginated behavior.
  - Removed stale future-scope language for extensions.
- `docs/API/event.md`
  - Added the same authoritative route table and a note that later design sections describing professional extension request/review flows, cursor pagination, `PUT`, or project-scoped pending reviews are historical and not implemented.
  - Corrected approve/revision endpoints to `PATCH /execution/submissions/:submissionId/...`, request field `content`, response `data`, audit event `MILESTONE_APPROVED`, and error codes.
  - Corrected pending reviews to `GET /workspaces/:workspaceId/pending-reviews`, workspace-member scope, unpaginated behavior, projected attachment shape, and mutation-only cache invalidation.
  - Corrected stale `PROJECT_COMPLETED`/`INVALID_PROJECT_STAGE` error-code names.
- `docs/API/project.md` audit pagination was left unchanged: it documents the separate `/projects/:projectId/audits` project-module route.

No endpoint was added because a stale document mentioned one.

## E. Verification results

All commands were run from the directories shown. Counts are exact.

| Command | Result |
|---|---|
| `strus-backend`: `npm run typecheck` | pass |
| `strus-backend`: `npm test` | pass, 66/66 tests |
| `strus-backend`: targeted `npx eslint` over 9 changed backend source/test files | pass, no findings |
| `strus-frontend`: `npx tsc -p tsconfig.app.json --noEmit` | pass |
| `strus-frontend`: `npm run build` | pass; existing large-chunk advisory only |
| `strus-frontend`: `npm run lint` | pass, 22 pre-existing warnings in unrelated files |
| `strus-frontend`: `../strus-backend/node_modules/.bin/tsx --test tests/**/*.test.ts` | pass, 18/18 tests |
| Repository root: `git diff --check` | pass |
| Static route/API comparison | pass: 19/19 frontend execution calls matched a registered backend route; 21 backend routes counted; 2 backend-only routes identified (`GET /submissions/:submissionId`, `GET /workspaces/:workspaceId/pending-reviews`) |
| Repository root: full Graphify CLI path `graphify update .` | pass; 7900 nodes, 17266 edges, 586 communities; 29 non-code files skipped |

The Graphify binary is installed at `/Users/hardikraghuvanshi/.local/share/uv/tools/graphifyy/bin/graphify` and is not on the shell PATH. The update was AST-only, as required; documentation semantic re-extraction was not run and would require an explicit `/graphify --update` with an available extraction model.

All new tests are pure helper, DTO/contract, mapper, or static source-wiring checks. They are explicitly not DB/Redis integration tests and not live Cloudinary tests. No test performs a database write.

## F. Manual E2E handoff and unverified behavior

- Manual plan: `.planning/execution-manual-e2e-plan.md`.
- Status: **NOT EXECUTED**.
- Coverage: 20 cases across plan creation/edit/delete, extension grant/history, asset upload/visibility/access/delete, submission/revision/approval flows, pending reviews, permissions, and failure states.
- No isolated test database, Redis instance, or Cloudinary test harness exists. The configured `.env` points at live development services, so DB/Redis-backed and live Cloudinary behavior remains `UNVERIFIED`.
- Legacy public Cloudinary migration remains an open operational risk, not a code-fixable defect.

Automated checks establish type, build, lint, pure-logic, mapper, and source-wiring correctness only. They do **not** establish production readiness.

## G. Final disposition

- Execution Module Part 5 is complete for the automated scope.
- Parts 1–5 remain uncommitted and preserved in the working tree.
- No commit, staging, push, deployment, migration, schema change, production write, review, or merge was performed.
- Product-decision gates in section C remain open.
- Manual E2E and live-service verification are required before any production-readiness claim.
- Per the stop condition, work stops after this report and the existing manual E2E handoff.
