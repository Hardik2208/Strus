# Execution Module — Part 3 Engineering Report

Date: 2026-11-28

Status: **Complete** for the implemented scope. Automated checks passed; manual E2E remains deferred as instructed.

## 1. Existing submission functionality discovered

- The Execution module already owns submission routes, controllers, DTOs, services, repositories, cache classes, middleware, and audit records under `strus-backend/src/modules/execution/`.
- The multipart field is `attachments`; Multer allows up to 20 files at 100 MB each, and the submission service further restricts requests to 10 files and 300 MB total.
- Submission creation already:
  - verifies the assigned agreement participant,
  - requires `IN_PROGRESS` with `startedAt`,
  - blocks a second submission while the latest is `SUBMITTED` or `UNDER_REVIEW`,
  - computes `ON_TIME`/`LATE`,
  - uploads to Cloudinary,
  - appends a new `submissionNumber`,
  - preserves older submission rows,
  - sets the milestone to `SUBMITTED`,
  - writes `MILESTONE_SUBMITTED` audit,
  - publishes a submission-created event.
- Approval already completes the milestone, starts the same professional’s next milestone, completes the project only when all milestones are complete, invalidates caches, and emits review events.
- Revision requests already create a `RevisionRequest` row, set submission `REVISION_REQUESTED`, reset the milestone to `IN_PROGRESS`, increment `revisionCount`, write `REVISION_REQUESTED` audit, and enforce `revisionLimit`.
- Frontend Part 1/2 already had submit, approve, request-revision, history fetching, assignment-aware submit gating, and creator-only review gating in `MilestoneDeliveryPanel.tsx`.

## 2. Missing functionality identified

- Submission create response returned a raw Prisma row without mapped attachments.
- DTO schemas existed but were not parsed at runtime.
- Revision history repository existed but had no route; the professional could not see stored revision feedback.
- Submission mapper exposed permanent Cloudinary URLs with no authorization check at access time.
- Submit/resubmit invalidated only submission/milestone caches, not review/project/dashboard caches, and did so inside the DB transaction.
- Frontend history showed raw status text, no timestamps, no attachment metadata, no revision feedback, no approval confirmation dialog, no upload progress, no retry/error state, and no remaining-revision display.
- Frontend file validation did not mirror backend limits (10 files / 300 MB total), did not restrict MIME types, and did not deduplicate backend-duplicate filenames.
- A permissive `canSubmitWork = !isCreator` default existed.

## 3. Frontend components created or modified

Created:

- `src/features/execution/components/SubmissionHistory.tsx`
  - Newest-first chronological submission rows.
  - `Submission #N`, “Latest”, “Initial submission”/“Resubmission” labels.
  - Backend-supported status pills.
  - Submitted/reviewed timestamps, reviewer, timing, content, approval marker.
  - Revision request feedback from the scoped revision-history endpoint.
  - Attachment metadata and authorized open handler.
  - Approve/request-revision actions with limit-aware disabling.
  - Retryable error state and empty state.
- `src/features/execution/components/SubmissionReviewDialog.tsx`
  - Explicit approval confirmation explaining milestone completion, same-professional next-milestone activation, and overall project completion.
  - Revision feedback input with required-field and max-length validation.
  - Pending-state buttons.
- `src/features/execution/components/SubmissionAttachmentPicker.tsx`
  - Hidden file input with backend MIME `accept`.
  - Staged file chips with remove controls.
  - Backend-mirroring count, per-file, total-size, MIME, and duplicate validation.
- `src/features/execution/components/SubmissionWorkflow.module.css`
  - Responsive history, status, attachment, editor, progress, and dialog styles.
- `src/features/execution/utils/submission-status.ts`
  - Status labels/tones, date and size formatting, history sorting.
- `src/features/execution/utils/submission-validation.ts`
  - Pure validation helpers mirroring backend DTO/service/middleware rules.
- `tests/submission-workflow.test.ts`
  - Five frontend utility tests.

Modified:

- `components/MilestoneDeliveryPanel.tsx`
  - Composed the new components.
  - Removed inline raw history and file pickers.
  - Added upload-progress reporting and progress bar.
  - Added duplicate-submission prevention from the latest persisted submission status.
  - Added remaining-revision display.
  - Added attachment opening through the authorized backend endpoint.
  - Changed `canSubmitWork` default to `false`.
- `api/execution.service.ts`
  - Added revision history and authorized attachment URL calls.
  - Added optional upload-progress callback to `submitWork`.
- `hooks/useExecutionQueries.ts`
  - Added revision query key/hook and a submissions-all namespace.
- `hooks/useExecutionMutations.ts`
  - Invalidates submissions and revisions after milestone mutations.
  - Generic execution invalidation now includes all submission caches.
- `types/execution.types.ts`
  - Tightened submission status union, added `RevisionRequest`, removed permanent attachment URL from the frontend contract.

## 4. Backend files modified

- `src/modules/execution/utils/submission-workflow.ts` (new)
  - Pure MIME, assignment, milestone eligibility, blocking submission, numbering, history query, and revision update builders.
- `src/modules/execution/middleware/submission-upload.middleware.ts`
  - Reuses the shared MIME allowlist.
- `src/modules/execution/services/submission.service.ts`
  - Uses shared submission guards/numbering.
  - Returns a hydrated mapped submission from create.
  - Moves cache invalidation after commit and completes review/project/dashboard invalidation.
  - Adds scoped revision-history and authorized attachment URL methods.
- `src/modules/execution/services/submission-review.service.ts`
  - Uses shared revision numbering and update builders.
- `src/modules/execution/controllers/submission.controller.ts`
  - Parses the create DTO with Zod.
  - Maps the create response.
  - Adds revision-history and attachment-URL endpoints.
- `src/modules/execution/controllers/submission-review.controller.ts`
  - Parses approve/revision DTOs with Zod.
- `src/modules/execution/routes/submission.routes.ts`
  - Adds `GET /milestones/:milestoneId/revisions`.
  - Adds `GET /submissions/:submissionId/attachments/:attachmentId`.
- `src/modules/execution/mappers/submission.mapper.ts`
  - Removes permanent Cloudinary URL from API metadata.
- `src/modules/execution/repositories/submission.repository.ts`
  - No contract change; remains persistence source for submissions.
- `src/core/storage/cloudinary.service.ts`
  - Adds short-lived signed access URL generation.
- `src/core/middleware/error.middleware.ts`
  - Replaces hard-coded avatar-specific Multer messages with generic file-upload messages.
- `tests/submission-workflow.test.ts` (new)
  - Fourteen backend workflow tests.

## 5. Submission APIs integrated

Existing endpoints preserved:

- `POST /execution/milestones/:milestoneId/submissions`
- `GET /execution/milestones/:milestoneId/submissions`
- `GET /execution/submissions/:submissionId`
- `PATCH /execution/submissions/:submissionId/approve`
- `PATCH /execution/submissions/:submissionId/request-revision`
- `GET /execution/workspaces/:workspaceId/pending-reviews`

New Part 3 endpoints:

- `GET /execution/milestones/:milestoneId/revisions`
- `GET /execution/submissions/:submissionId/attachments/:attachmentId`

## 6. Review and revision workflow completed

- Professional submits with content and/or attachments.
- Client sees pending work, opens files through an authorized signed URL, and reviews against milestone details already shown in the execution card.
- Approve requires explicit confirmation and then calls the existing backend approval path only.
- Request revision requires feedback, prevents duplicates while pending, validates max length, and shows the resulting `REVISION_REQUESTED` state.
- Professional resubmits through the same create endpoint after the backend resets the milestone to `IN_PROGRESS`.
- Revision limit/used/remaining values derive from `Milestone.revisionLimit` and `Milestone.revisionCount`.

## 7. Submission history behavior

- All non-deleted submissions are returned by the existing repository ordered `submissionNumber desc`.
- The UI sorts again defensively and labels the newest entry.
- Old submissions are never overwritten; a resubmission appends a new row with `submissionNumber + 1`.
- Revision feedback is retrieved from the existing `RevisionRequest` records through the new scoped endpoint.
- The backend currently has no cursor/take pagination on submission history; no client-side limit was invented.

## 8. Attachment security and validation

- Upload still uses `attachments`, Multer memory storage, backend MIME allowlist, 100 MB per file, and 20-file transport cap.
- Service-level validation enforces 10 files, 300 MB total, duplicate name+size rejection, and at least one of content/attachment.
- Frontend mirrors these limits and MIME types before upload.
- Submission metadata no longer exposes the permanent Cloudinary URL.
- Attachment URL access first authorizes the submission viewer and verifies the attachment belongs to that submission, then returns a five-minute signed Cloudinary URL.
- Upload failure cleanup remains in the existing submission service.

## 9. Permission enforcement

- Backend still denies submission creation unless the signed-in user is the milestone’s assigned agreement participant.
- Backend still scopes submission list/detail reads through `getExecutionViewerScope` and `canReadMilestone`.
- The new revision-history and attachment-URL endpoints reuse the same viewer scope rules.
- Client review remains creator-only in `SubmissionReviewService.getReviewableSubmission`.
- Frontend submit gating is now explicit and defaults to deny; review controls remain creator-only.

## 10. Milestone progression integration

- No duplicate progression logic was added.
- Approval still performs `SUBMITTED → COMPLETED`, starts only the same participant’s next milestone, leaves other professionals unchanged, and completes the project only when no milestones remain incomplete.
- Part 2’s `MILESTONE_STARTED` audit behavior and auto-approval path were preserved.
- Tests cover the persisted-state progression helpers and same-participant next lookup.

## 11. Cache invalidation

- Submit/resubmit now uses `invalidateAfterCommit` and clears:
  - submission cache,
  - submission-review cache,
  - milestone cache,
  - execution plan cache,
  - project detail cache,
  - client/professional dashboard caches.
- Approval and revision already retained Part 2’s project/dashboard invalidation.
- React Query invalidates submission and revision keys after submit, approve, revision, and extension mutations; the generic execution invalidator now also clears all submission caches.

## 12. Automated tests executed and results

Backend:

- `npm run typecheck` — passed.
- `npm test` — **33/33 passed**, including 14 new Part 3 workflow tests.
- Targeted ESLint on changed backend files — 0 errors, 0 warnings.

Covered backend cases:

1. Assigned professional can submit.
2. Unassigned professional cannot submit.
3. Invalid MIME types rejected.
4. Oversized and duplicate attachments rejected by backend limits.
5. Client can retrieve authorized submissions.
6. Professional cannot retrieve another professional’s restricted submissions.
7. Client can approve an eligible submission.
8. Client can request revisions.
9. Professional can resubmit after a revision request.
10. Revision limits enforced.
11. Historical submissions preserved and newest-first.
12. Approval completes the correct milestone.
13. Approval starts only the same professional’s next milestone.
14. Other professionals’ milestones unchanged.
15. Unauthorized cross-professional attachment access denied by scope.
16. Cache invalidation and DTO contracts verified.

Frontend:

- `npx tsc -p tsconfig.app.json --noEmit` — passed.
- `npm run build` — passed.
- `npm run lint` — passed with only pre-existing warnings outside execution.
- `../strus-backend/node_modules/.bin/tsx --test tests/**/*.test.ts` — **5/5 passed**.

## 13. Build, lint, and typecheck results

- Backend typecheck passed.
- Frontend typecheck passed.
- Frontend production build passed; only the pre-existing Vite chunk-size warning remains.
- Frontend lint produced no execution-feature warnings.
- Backend targeted ESLint passed cleanly.
- `git diff --check` — passed.
- Graphify incremental update — passed: the first pass re-extracted 24 changed files and the final pass re-extracted 2 corrected files; graph rebuilt with 7,674 nodes, 16,707 edges, and 575 communities.

## 14. Remaining issues

Completed:

- Full submit → review → revision → resubmit → approve UI flow.
- Persistent history and revision feedback visibility.
- Backend-visible attachment authorization and signed access URLs.
- Runtime DTO parsing and complete cache invalidation.

Partial:

- The new signed URL protects API access, but pre-existing Cloudinary assets were uploaded as public `upload` resources; legacy permanent URLs cannot be retroactively invalidated without a storage migration.
- The 16 required backend cases are covered by pure helpers, validators, contracts, and static wiring checks; database/Redis transactional behavior is not exercised.
- Submission and audit history still have no cursor pagination because the backend does not support it.
- Approval commentary is still validated but not persisted; Part 3 surfaces only the persisted submission/revision data.

Unverified:

- Manual end-to-end browser testing with Postgres, Redis, and Cloudinary.
- Actual Cloudinary signed-URL delivery through the new endpoint.
- Real-time socket invalidation across two clients.
- Revision-limit terminal behavior: the backend returns 409 `REVISION_LIMIT_REACHED` without setting milestone/submission terminal states. Changing that would be a business-rule change and was intentionally not introduced.

## 15. GSD progress and Graphify findings

- No GSD roadmap/phase artifacts exist; none were fabricated.
- `.planning/STATE.md` updated to Part 3 complete with decisions and stop point before Part 4.
- Graphify was queried before source exploration and confirmed the chains:
  - professional submit → Cloudinary → submission persistence → `MILESTONE_SUBMITTED` audit → cache/event,
  - client approval → `SubmissionReviewService.approve` → milestone completion/progression,
  - revision request → `RevisionRequest` persistence → milestone reset → resubmission.
- `graphify update .` was run after Part 2 and again after Part 3 code changes. The local Graphify CLI lives at `/Users/hardikraghuvanshi/.local/share/uv/tools/graphifyy/bin/graphify`; it is not on the shell PATH. The first Part 3 pass re-extracted 24 changed files; the final pass after report/middleware corrections re-extracted 2 files and rebuilt the graph successfully.
