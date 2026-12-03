# Execution Module — Part 2 Engineering Report

Date: 2026-11-28

Status: **Complete** (automated checks passed; manual E2E intentionally deferred)

## 1. Existing milestone functionality discovered

- `ProjectService.updateStatus` already starts execution when `DRAFT → ACTIVE`, via `ExecutionService.startExecution → ExecutionRepository.startFirstMilestones`.
- Plan creation already assigns `order = index + 1` per agreement participant, and the schema enforces `@@unique([agreementParticipantId, order])`, so first milestones are independent per professional.
- Submission approval already completes the submitted milestone and starts the next milestone for the same participant in one transaction.
- Project completion is already derived from `hasIncompleteMilestones` and written through `ProjectRepository.updateStatus`.
- Milestone status enum is existing Prisma data: `NOT_STARTED`, `IN_PROGRESS`, `SUBMITTED`, `REVISION_REQUESTED`, `REVISION_LIMIT_REACHED`, `NEGOTIATION`, `UNDER_DISPUTE`, `COMPLETED`.
- Part 1 already grouped milestones by professional and rendered delivery/review panels.

## 2. New frontend components created

- `execution/utils/execution-progress.ts` — persisted-status-derived project and per-professional progress calculations, phase classification, date formatting.
- `execution/utils/milestone-status.ts` — shared milestone status presentation config.
- `execution/hooks/useCurrentAgreementParticipant.ts` — resolves the signed-in professional’s agreement participant id.
- `execution/components/ExecutionDashboardStats.tsx` — project-level overview metrics and completion bar.
- `execution/components/ProfessionalProgressSection.tsx` — independent per-professional progress section with current/next/upcoming labels.
- `execution/components/MilestoneExecutionCard.tsx` — milestone card using backend `order`, status badge, timestamps, checklist details, and delivery access.
- `execution/components/MilestoneStatusBadge.tsx` — shared status pill.
- `execution/components/ExecutionDashboard.module.css` — responsive grids and progress styles.

## 3. Existing frontend components modified

- `execution/pages/ProjectExecutionTab.tsx` — error states, professional scoping, overview rendering, completion/status display from persisted backend data.
- `execution/components/ExecutionPlanViewer.tsx` — replaced the global progress bar/local-index cards with the professional-specific dashboard sections.
- `execution/components/MilestoneDeliveryPanel.tsx` — submit access now requires the signed-in user to be the assigned participant.

## 4. Backend files modified

- `src/modules/execution/utils/milestone-progression.ts` (new) — pure scope, visibility, first/next milestone, update, incomplete-milestone builders, and progress summary.
- `src/modules/execution/repositories/execution.repository.ts` — viewer-scoped plan reads, guarded first-milestone activation, robust `order > current` next lookup, status guards, actor-aware update data, shared incomplete filter.
- `src/modules/execution/services/execution-permission.service.ts` — `getExecutionViewerScope` centralizes client/workspace/professional viewer resolution.
- `src/modules/execution/services/execution-plan.service.ts` — GET plan applies the viewer scope.
- `src/modules/execution/services/submission.service.ts` — submission GET and milestone submission-list GET reject other professionals.
- `src/modules/execution/services/execution.service.ts` — first milestone starts write `updatedById` and `MILESTONE_STARTED` audits.
- `src/modules/project/services/project.service.ts` — passes the activation actor into `startExecution`.
- `src/modules/execution/services/submission-review.service.ts` — manual and auto approval share progression builders, write `MILESTONE_STARTED` audits, and invalidate project/dashboard caches after approval/revision.
- `tests/milestone-progression.test.ts` (new) — nine required progression cases.

## 5. Actual APIs integrated

- `GET /projects/:projectId/execution-plan`
- `GET /projects/:projectId` (project status/setup stage)
- `GET /agreement/projects/:projectId/agreement/participants`
- `PATCH /submissions/:submissionId/approve`
- Existing Part 1 submission, revision, extension, asset, and audit endpoints remain unchanged.

## 6. Milestone progression behavior verified

Nine targeted backend tests passed:

1. Start execution activates the first `NOT_STARTED` milestone for Professional A.
2. The same global first-milestone query also covers Professional B.
3. Completing A’s milestone targets only A’s next milestone.
4. B’s active milestone remains unchanged.
5. A’s final completion does not complete the project while B is incomplete.
6. All milestones completed yields project completion.
7. A professional cannot read another professional’s milestone data.
8. Progress calculations use persisted milestone statuses.
9. Recalculating from the same persisted states does not reset progress.

## 7. Professional-specific progress behavior

- Client view: all assigned professionals, each with independent count, percentage, current/next/upcoming milestones, and payment totals.
- Professional view: only their own participant’s milestones; no shared cross-professional sequence.
- Card numbering uses backend `order`, not local array index.

## 8. Permission handling

- Backend `buildExecutionViewerScope` allows full visibility only for the project creator or workspace owner/admin.
- Accepted professional participants receive a participant-scoped plan filter.
- Submission reads now use the same scope and deny other professionals’ submission content.
- Frontend also scopes professional views as a stale-cache defense; backend remains authoritative.
- Submit controls require the assigned participant id, not merely “not creator”.

## 9. React Query and Redis integration

- No new query keys were introduced; all dashboard data derives from existing `executionKeys.plan(projectId)` and project/participant queries.
- Existing mutations already invalidate plan, submissions, audits, assets, and project detail queries.
- Backend approval/revision now invalidates `project:${projectId}` and related client/professional dashboards in addition to milestone/submission caches.
- Redis remains cache-only; PostgreSQL remains the source of truth.

## 10. Tests executed and results

- `strus-backend`: `npm run typecheck` — passed.
- `strus-backend`: `npm test` — 19/19 passed (9 new progression tests).
- `strus-backend`: targeted ESLint on all changed backend files — 0 errors, 0 warnings.
- `strus-frontend`: `npx tsc -p tsconfig.app.json --noEmit` — passed.
- `strus-frontend`: targeted `tsx` progress utility check — passed.
- `graphify update .` — passed.

## 11. Build and lint results

- `strus-frontend`: `npm run build` — passed.
- `strus-frontend`: `npm run lint` — passed with only pre-existing warnings outside `src/features/execution/`.
- Vite chunk-size warning is pre-existing and unrelated to Part 2.

## 12. Remaining issues

- No Postgres/Redis-backed integration test was run; the nine required cases are covered by pure builders and simulated persisted status snapshots.
- Manual end-to-end campaign remains deferred as instructed.
- Pre-existing plan edit soft-delete/unique-constraint issue remains.
- Pre-existing manual `ACTIVE → COMPLETED` path still lacks the milestone-completion guard used by automatic completion.
- Approval path now invalidates project/dashboard Redis keys but does not publish `PROJECT_COMPLETED`; no new event behavior was introduced.
- Auto-approval writes `MILESTONE_STARTED` audit records, but its job path does not publish a socket event; no new event behavior was introduced.

## 13. GSD progress

- No GSD roadmap/phase artifacts existed; none were fabricated.
- `.planning/STATE.md` updated to mark Part 2 complete and record decisions.
- This report is the Part 2 completion record.

## 14. Graphify findings

- Confirmed `ProjectService.updateStatus → ExecutionService.startExecution → startFirstMilestones`.
- Confirmed approval chain uses `SubmissionReviewService` and `ExecutionRepository.findNextMilestone`.
- Confirmed `ensureExecutionAccess` was broad enough to expose another professional’s milestones/submissions; fixed with viewer-scoped builders.
- `graphify update .` rerun after all code changes.
