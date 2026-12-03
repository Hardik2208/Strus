# Execution Module — Part 4 Local Engineering Plan

Status: planning only. No application code, schema, migration, database, Redis, Cloudinary, git staging, commit, push, review, or merge actions are performed by this plan document.

Planning inputs:

- `.planning/research/part4-extension-audit.md`
- `.planning/research/part4-asset-audit.md`
- `.planning/research/part4-frontend-audit.md`
- `.planning/execution-part-3-report.md`
- `.planning/STATE.md`

Graphify was queried first from repo root before source/audit reading, per repo instructions.

---

## 1. Objective

Complete the remaining Execution Module Part 4 scope with the smallest safe changes:

1. Expose milestone extension history that already exists in the database.
2. Expose backend-owned effective deadline data instead of inventing a competing frontend calculation.
3. Preserve immutable historical submission timing while showing it more clearly.
4. Deliver new project asset files through authorized short-lived signed URLs backed by Cloudinary authenticated resources.
5. Improve asset deletion UX with a confirmation modal while preserving current soft-delete/audit/cache/Cloudinary retention behavior.
6. Add the requested 12 extension tests, 16 asset tests, and frontend checks using pure helpers/static wiring checks, explicitly labeled as **not** DB/Redis/Cloudinary integration.

### Hard decisions

- Preserve current architecture and business rules. Do not rebuild working Parts 1–3.
- Extension granting stays the single existing route:

  `POST /execution/projects/:projectId/milestone-extensions`

  Payload stays `{ milestoneId, daysAdded, reason }`. Do not add a second grant endpoint.

- Keep the existing client-only grant guard exactly as-is: `project.createdById === userId` via `isProjectClient`. Do not add a milestone-status guard.
- Add extension history as a **new GET route**:

  `GET /execution/projects/:projectId/milestones/:milestoneId/extensions`

- Backend is the security boundary. Frontend role checks are UX only.
- Effective deadline is backend-owned: `startedAt + allocatedDays + extensionDays`. If the UI displays it, add it to the backend milestone mapper; do not add a React deadline calculator.
- Historical submission timing is stored/immutable. Display `submission.timing`; do not recompute it in React.
- Asset visibility cannot be changed after creation. Do **not** add `PATCH /execution/projects/:projectId/assets/:assetId` or any update-visibility endpoint. Report this limitation in the final report.
- Asset deletion remains soft deletion with audit + cache invalidation and actual Cloudinary retention. Do not add Cloudinary deletion to the delete route.
- New asset uploads use Cloudinary authenticated resources and are delivered through a new authorized GET signed-URL route:

  `GET /execution/projects/:projectId/assets/:assetId/files/:fileId/access-url`

- Legacy assets remain public Cloudinary `upload` resources with permanent URLs. Do not claim they are protected. The signed route cannot revoke leaked legacy URLs.
- Do not break submission uploads or the existing submission attachment URL route.
- No schema changes, migrations, live DB writes, commits, staging, push, review, merge, or GSD roadmap/phase artifacts.

---

## 2. Existing functionality

### Milestone extensions

- Grant route exists in `strus-backend/src/modules/execution/routes/execution.routes.ts:45-49`.
- The same POST is redundantly registered in `strus-backend/src/modules/execution/routes/submission.routes.ts:47-51`; remove the duplicate registration only.
- DTO: `strus-backend/src/modules/execution/dtos/create-milestone-extension.dto.ts` (`milestoneId`, positive integer `daysAdded`, trimmed `reason` 10–5000 chars) is not parsed at runtime today.
- Controller: `strus-backend/src/modules/execution/controllers/milestone-extension.controller.ts` wraps service in `$transaction`, publishes `EXTENSION_GRANTED`, returns the extension record.
- Service: `strus-backend/src/modules/execution/services/milestone-extension.service.ts`:
  - calls `ensureExecutionAccess`;
  - enforces client-only guard via `isProjectClient(project.createdById, userId)`;
  - validates days/reason;
  - verifies milestone exists and belongs to project;
  - increments `Milestone.extensionDays` with `increment`;
  - creates `MilestoneExtension`;
  - writes `EXTENSION_GRANTED` audit metadata;
  - invalidates caches inside the transaction.
- `MilestoneExtension` records are immutable by convention: no `status`, no `updatedAt`, no update/delete repository methods.
- Effective deadline helper exists in `strus-backend/src/modules/execution/utils/milestone-deadline.util.ts`: `calculateDeadline(startedAt, allocatedDays, extensionDays)`.
- Submission timing is computed at submission creation in `strus-backend/src/modules/execution/services/submission.service.ts` and persisted as `ON_TIME`/`LATE`; later extensions do not mutate old submissions.
- `MilestoneExtensionRepository.findByMilestone` exists but has no route/service/controller and is not project-scoped.
- Execution audit already records `EXTENSION_GRANTED` metadata, but the requested Part 4 history should use the dedicated GET route introduced below, not a React audit-filter workaround.

### Project assets

Routes in `strus-backend/src/modules/execution/routes/execution.routes.ts:54-84`:

- `POST /projects/:projectId/assets`
- `GET /projects/:projectId/assets`
- `GET /projects/:projectId/assets/:assetId`
- `POST /projects/:projectId/assets/:assetId/files`
- `DELETE /projects/:projectId/assets/:assetId`

No asset PATCH/PUT/update route exists. Visibility is selected only at creation and stored in `ProjectAssetVisibility`.

Asset behavior already working:

- Creator-only create/add-files/delete via `ExecutionPermissionService.ensureProjectAssetManagement`.
- Participant-aware list/detail filtering using agreement participant rows and visibility rows.
- Soft delete with `PROJECT_ASSET_DELETED` audit and post-commit cache invalidation; Cloudinary objects are retained.
- Multipart field `files`, max 20 files, 100 MB/file, MIME allowlist.
- `ProjectAssetMapper` currently spreads raw `ProjectAssetFile` values, exposing permanent `url` and `publicId`.

Asset security gap:

- New uploads use default public Cloudinary `upload` resources.
- API metadata exposes permanent `secure_url`.
- No authorized asset-file access endpoint exists.
- Submission attachments already use a safe pattern: authorized GET + `CloudinaryService.createSignedAccessUrl`; reuse the pattern without changing submission uploads.

### Frontend

- Extension grant UI exists in `MilestoneDeliveryPanel.tsx`; client validation is partial.
- `MilestoneExecutionCard.tsx` shows cumulative `+Nd` only.
- No extension history UI or query key.
- `ProjectAssetsPanel.tsx` creates/lists/adds/deletes assets and renders direct `<a href={file.url}>`.
- Delete uses native `window.confirm`.
- Visibility is read-only and must stay read-only.
- Submission history already shows stored `submission.timing` as lowercase text.

---

## 3. Gaps

### Extension gaps

1. Duplicate POST registration must be reduced to one route.
2. Runtime Zod parsing missing from the grant controller.
3. Cache invalidation happens inside `$transaction`; move to after commit.
4. No pure helpers for update payload, audit payload, cache keys, or timing decision.
5. No extension history route/controller/service/repository mapper.
6. No backend-owned `effectiveDeadline` field on milestone responses.
7. Frontend has no extension history query/UI and no safe input validation helper.

### Asset gaps

1. Asset file metadata exposes permanent Cloudinary URLs and public IDs.
2. New asset uploads are public; Part 4 must make **new** uploads authenticated.
3. No authorized asset signed-URL route.
4. No pure helper seams for MIME/size/count/append/visibility/delivery-mode checks.
5. Delete confirmation is a native confirm, not a modal.
6. Visibility cannot be updated after creation; report clearly, do not implement.
7. Legacy public assets remain a real risk; document, do not falsely claim protection.

### Frontend gaps

1. No backend-driven effective deadline display.
2. No extension history display.
3. Direct asset links bypass backend authorization UX.
4. No asset/delete modal.
5. No frontend pure tests for Part 4 validation/wiring.

---

## 4. Implementation tasks ordered by file

Execute backend tasks first, then frontend tasks. Within each group, follow the file order below. Keep changes minimal and localized.

### Backend

#### 4.1 `strus-backend/src/core/storage/cloudinary.service.ts`

- Extend `UploadFileOptions` with `deliveryType?: 'upload' | 'authenticated'`.
- In `CloudinaryService.upload`, pass `type: options.deliveryType ?? 'upload'` to `upload_stream`. Default must remain `upload` so submission uploads are unchanged.
- Add `CloudinaryService.createAuthenticatedAssetAccessUrl(publicId, extension, mimeType)`:
  - same resource-type inference and five-minute `expires_at` behavior as `createSignedAccessUrl`;
  - additionally sets `type: 'authenticated'`;
  - keeps `sign_url: true`, `secure: true`.
- Do not modify `createSignedAccessUrl` behavior used by submissions.

#### 4.2 `strus-backend/src/modules/execution/routes/submission.routes.ts`

- Delete only the duplicate milestone-extension POST registration at lines 47–51 and the now-unused `MilestoneExtensionController` import if present.
- Leave `GET /submissions/:submissionId/attachments/:attachmentId` untouched.

#### 4.3 `strus-backend/src/modules/execution/routes/execution.routes.ts`

- Keep the existing grant route unchanged:

  `POST /projects/:projectId/milestone-extensions` → `MilestoneExtensionController.create`

- Add history route with `authenticate`:

  `GET /projects/:projectId/milestones/:milestoneId/extensions` → `MilestoneExtensionController.listByMilestone`

- Add asset access route with `authenticate`; register the more specific path before the generic `GET /projects/:projectId/assets/:assetId` handler:

  `GET /projects/:projectId/assets/:assetId/files/:fileId/access-url` → `ProjectAssetController.getFileAccessUrl`

- Do not add PATCH/PUT asset routes.

#### 4.4 `strus-backend/src/modules/execution/utils/milestone-deadline.util.ts`

- Add `determineSubmissionTiming(submittedAt, startedAt, allocatedDays, extensionDays)`:
  - wraps existing `calculateDeadline`;
  - returns `ON_TIME` when `submittedAt <= deadline`, otherwise `LATE`;
  - uses the same comparison as current `submission.service.ts`.
- Add no new deadline arithmetic. Do not introduce new day-duration constants.

#### 4.5 `strus-backend/src/modules/execution/utils/extension-workflow.ts` (new)

Create pure helpers for testability:

- `buildExtensionUpdateData(daysAdded: number, userId: string)` → `{ extensionDays: { increment: daysAdded }, updatedBy: { connect: { id: userId } } }`.
- `buildExtensionAuditPayload({ projectId, userId, milestoneId, daysAdded, totalExtensionDays, reason })` → the existing `ExecutionAuditRepository.create` input shape with `action: EXTENSION_GRANTED`.
- `collectExtensionCacheKeys(projectId, milestoneId)` → `['project:${projectId}:execution-plan', 'milestone:${milestoneId}']`; used only for tests/static verification of the invalidation contract.
- `normalizeExtensionReason(reason: string)` → trimmed reason; reject non-string before calling `.trim()` so invalid input cannot become a 500.
- `isMilestoneInProject(milestoneProjectId, projectId)` → boolean.

#### 4.6 `strus-backend/src/modules/execution/repositories/execution.repository.ts`

- Change `incrementExtensionDays` to call `buildExtensionUpdateData(daysAdded, userId)`.
- Keep `allocatedDays` untouched. Keep `extensionDays` as cumulative `increment`.

#### 4.7 `strus-backend/src/modules/execution/repositories/milestone-extension.repository.ts`

- Add `findByMilestoneForProject(projectId, milestoneId)`:
  - `where: { milestoneId, milestone: { projectId } }`;
  - `orderBy: { createdAt: 'desc' }`.
- Leave `findLatestApproved` untouched for Part 4; do not use it for history and do not add a `status` field or migration.

#### 4.8 `strus-backend/src/modules/execution/mappers/milestone-extension.mapper.ts` (new)

- `toResponse(record)` returns `{ id, milestoneId, daysAdded, reason, approvedById, createdAt }`.
- `toResponseList(records)` maps through `toResponse`.
- Do not expose `updatedAt`, `status`, or any nonexistent fields.

#### 4.9 `strus-backend/src/modules/execution/mappers/milestone.mapper.ts`

- Import `MilestoneDeadlineUtil`.
- Add `effectiveDeadline` to `toResponse`:
  - `null` when `startedAt` is null/undefined;
  - otherwise `MilestoneDeadlineUtil.calculateDeadline(startedAt, allocatedDays, extensionDays).toISOString()`.
- `toResponseList` automatically inherits the field through `toResponse`.
- This is the only source of the frontend display value.

#### 4.10 `strus-backend/src/modules/execution/services/milestone-extension.service.ts`

- In `create`:
  - keep `ensureExecutionAccess`, BR-058 client-only guard, validator calls, milestone/project checks, increment, insert, audit, and event payload unchanged;
  - replace inline update/audit payloads with `buildExtensionUpdateData`, `buildExtensionAuditPayload`, `normalizeExtensionReason`;
  - remove the two `MilestoneCache.invalidate*` awaits from inside the transaction.
- Add `listByMilestone(projectId, milestoneId, userId)`:
  - use `ExecutionPermissionService.getExecutionViewerScope(projectId, userId)`;
  - load the milestone with existing `ExecutionRepository.findMilestoneById`;
  - reject missing/deleted milestone with `MILESTONE_NOT_FOUND`;
  - reject mismatch via `isMilestoneInProject(milestone.projectId, projectId)`;
  - reject unreadable milestone via `canReadMilestone(scope, milestone.agreementParticipantId)`;
  - return `MilestoneExtensionMapper.toResponseList(...)` from `findByMilestoneForProject`.
- History reads use existing execution/milestone visibility rules. Do **not** apply the client-only grant guard to reads and do not weaken the client-only grant guard.

#### 4.11 `strus-backend/src/modules/execution/services/submission.service.ts`

- Replace the inline `ON_TIME`/`LATE` comparison at submission creation with `MilestoneDeadlineUtil.determineSubmissionTiming`.
- Do not add any code that rewrites existing `Submission.timing`.
- Do not change submission upload middleware, multipart field `attachments`, or attachment signed URL logic.

#### 4.12 `strus-backend/src/modules/execution/controllers/milestone-extension.controller.ts`

- Parse the body with `createMilestoneExtensionSchema.parse(req.body)` before service call; keep the existing `{ milestoneId, daysAdded, reason }` contract.
- After `$transaction` resolves, invalidate:
  - `MilestoneCache.invalidateExecutionPlan(projectId)`;
  - `MilestoneCache.invalidateMilestone(result.extension.milestoneId)`;
  - using `collectExtensionCacheKeys` in tests/static checks.
- Keep the event publish and 201 response shape.
- Add `listByMilestone(req, res, next)` returning `{ success: true, data: extensions }`.

#### 4.13 `strus-backend/src/modules/execution/middleware/project-asset-upload.middleware.ts`

- Export existing constants/allowlist without changing behavior:
  - `PROJECT_ASSET_MAX_FILE_SIZE` (100 MB);
  - `PROJECT_ASSET_MAX_FILES` (20);
  - `PROJECT_ASSET_ALLOWED_MIME_TYPES`.
- Keep Multer `memoryStorage`, `.array('files', 20)`, and current `fileFilter`.

#### 4.14 `strus-backend/src/modules/execution/utils/project-asset-workflow.ts` (new)

Create pure helpers:

- `isAllowedAssetMimeType(mimeType)` from the exported allowlist.
- `isWithinAssetFileLimit(fileCount)` and `isWithinAssetFileSize(file)` for validation tests; middleware remains authoritative at upload time.
- `canAppendAssetFiles(existingNames: string[], existingCount: number, incoming: Express.Multer.File[])`:
  - rejects duplicate names against existing files;
  - rejects total count > 20.
- `isAssetVisibleToParticipant(asset, participantId)` mirrors current inline visibility check.
- `buildAssetUploadOptions(resourceType)` returns:
  - `folder: 'strus/projects/assets/authenticated'`;
  - `resourceType`;
  - `deliveryType: 'authenticated'`;
  - no explicit `public_id` (Cloudinary still generates one).
- `getAssetDeliveryMode(publicId)` returns `'authenticated'` when `publicId` starts with `strus/projects/assets/authenticated/`, otherwise `'public'`.
- `buildAssetAccessResponse(url, expiresInSeconds = 300)`.

#### 4.15 `strus-backend/src/modules/execution/services/project-asset.service.ts`

- `uploadFiles`: use `buildAssetUploadOptions(resourceType)` for both create and add-files. This changes **new** asset uploads to authenticated resources only.
- Add private `authorizeAssetRead(projectId, assetId, userId)`:
  - validates UUIDs;
  - calls `ensureExecutionAccess`;
  - loads via `ProjectAssetRepository.findProjectAsset`;
  - 404 for missing/deleted asset;
  - creator bypass;
  - otherwise find agreement participant and use `isAssetVisibleToParticipant`;
  - hidden asset remains 403.
  - Do not broaden to workspace owner/admin without changing existing asset business rules.
- Refactor `getAsset` to use `authorizeAssetRead` so detail and signed access share one authorization path.
- Add `getAssetFileAccessUrl(projectId, assetId, fileId, userId)`:
  - call `authorizeAssetRead`;
  - find the file in `asset.files` by id, 404 if absent;
  - if `getAssetDeliveryMode(file.publicId) === 'authenticated'`, call `CloudinaryService.createAuthenticatedAssetAccessUrl`;
  - otherwise call existing `CloudinaryService.createSignedAccessUrl` for legacy public resources;
  - return `buildAssetAccessResponse(url)`.
- Preserve create/add-files transactions, post-commit cache invalidation, upload failure cleanup, soft delete, audit actions, and Cloudinary retention policy exactly.
- Do not add update-visibility logic or call `replaceVisibility`.

#### 4.16 `strus-backend/src/modules/execution/mappers/project-asset.mapper.ts`

- In `toResponse`/`toResponseList`, omit `url` and `publicId` from every file response.
- Add `deliveryMode: getAssetDeliveryMode(file.publicId)` to file metadata so the UI can label legacy assets if desired.
- Keep other file metadata (`id`, `originalName`, `mimeType`, `extension`, `size`, `uploadedAt`).
- This prevents new API responses from advertising permanent URLs.

#### 4.17 `strus-backend/src/modules/execution/controllers/project-asset.controller.ts`

- Add `getFileAccessUrl` handler for the new GET route, passing `req.user.id` and returning `{ success: true, data: { url, expiresInSeconds } }`.
- Do not add update handlers.

### Frontend

#### 4.18 `strus-frontend/src/features/execution/types/execution.types.ts`

- `Milestone`: add `effectiveDeadline?: string | null`.
- `ProjectAssetFile`: remove `url`; add `deliveryMode?: 'authenticated' | 'public'`.
- `MilestoneExtension`: remove stale `updatedAt?`; keep `{ id, milestoneId, daysAdded, reason, approvedById, createdAt }`.
- Add response type for asset access URL if not inline.

#### 4.19 `strus-frontend/src/features/execution/api/execution.service.ts`

- Add `getMilestoneExtensions(projectId, milestoneId)` calling the new GET route.
- Add `getAssetFileAccessUrl(projectId, assetId, fileId)` calling the new signed-URL route.
- Keep `grantExtension` payload unchanged: `{ milestoneId, daysAdded, reason }`.
- Do not add any PATCH/update-visibility method.

#### 4.20 `strus-frontend/src/features/execution/hooks/useExecutionQueries.ts`

- Add `executionKeys.extensions(projectId, milestoneId)`.
- Add `useMilestoneExtensions(projectId, milestoneId, enabled = true)` using `getMilestoneExtensions`.
- Keep `shouldRetry` behavior.

#### 4.21 `strus-frontend/src/features/execution/hooks/useExecutionMutations.ts`

- Extend `useInvalidateMilestone` to invalidate `executionKeys.extensions(projectId, milestoneId)`.
- Keep existing submissions/revisions/plan/audits/project invalidation.

#### 4.22 `strus-frontend/src/features/execution/utils/extension-validation.ts` (new)

- Pure `validateExtensionInput(daysAddedRaw: string | number, reason: string)`:
  - integer `daysAdded >= 1`;
  - trimmed reason length 10–5000;
  - returns field errors.
- Frontend validation is UX only; backend remains authoritative.

#### 4.23 `strus-frontend/src/features/execution/utils/project-asset-validation.ts` (new)

- Pure mirror helpers for UX:
  - `MAX_ASSET_FILES = 20`;
  - `MAX_ASSET_FILE_BYTES = 100 * 1024 * 1024`;
  - `ASSET_MIME_TYPES`;
  - `validateAssetFiles(files: File[])`;
  - `hasDuplicateNames(files: File[])`.
- Do not use these as authorization.

#### 4.24 `strus-frontend/src/features/execution/components/MilestoneExtensionHistory.tsx` (new)

- Render records from `useMilestoneExtensions`.
- Show `daysAdded`, `total` not needed (not in extension rows), `reason`, `approvedById`, `createdAt`.
- Include loading, empty, retryable error states.
- Render for creator and assigned professional; backend decides actual visibility.

#### 4.25 `strus-frontend/src/features/execution/components/MilestoneExecutionCard.tsx`

- Display `milestone.effectiveDeadline` when present using existing `formatDate`.
- Keep `allocatedDays` and `extensionDays` display.
- Do not import or create a frontend deadline calculator.

#### 4.26 `strus-frontend/src/features/execution/components/MilestoneDeliveryPanel.tsx`

- Use `validateExtensionInput` before `grantExtension.mutateAsync`; keep backend validation authoritative.
- Add cancel/reset for the inline extension form and reason counter.
- Render `MilestoneExtensionHistory` below the grant form.
- Pass backend `effectiveDeadline` through to delivery/submission display if a deadline label is added; do not calculate it.

#### 4.27 `strus-frontend/src/features/execution/components/SubmissionHistory.tsx`

- Replace lowercase text with a simple `ON_TIME`/`LATE` badge using only `submission.timing`.
- If showing deadline context, render the backend-provided effective deadline string only.
- Do not recompute timing from `submittedAt`.

#### 4.28 `strus-frontend/src/features/execution/components/AssetDeleteDialog.tsx` (new)

- Use existing `Modal` + `Button` primitives.
- Show asset file count/names and a clear soft-delete explanation.
- Provide Cancel/Delete actions with `isPending`.

#### 4.29 `strus-frontend/src/features/execution/components/ProjectAssetsPanel.tsx`

- Replace `window.confirm` with `AssetDeleteDialog`.
- Replace direct `<a href={file.url}>` links with an `onOpenAssetFile` handler:
  - call `executionService.getAssetFileAccessUrl`;
  - open the returned short-lived URL in a new tab;
  - show errors via existing toast pattern.
- Add `aria-label` to icon-only Add/Delete buttons.
- Add asset/participant/audit error + retry rows.
- Keep visibility as read-only summary with explicit “Visibility is fixed at creation” note. Do not render edit controls.
- Use `deliveryMode === 'public'` to show a concise “legacy public link — access may persist outside Strus” note if desired.

#### 4.30 `strus-frontend/tests/part4-frontend.test.ts` (new)

- Pure/static tests described in §5.3.

---

## 5. Test strategy

All tests below are **pure helpers, DTO/contract assertions, or static source wiring checks**. They are explicitly **not** DB/Redis integration tests and **not** live Cloudinary delivery tests. No test performs database writes.

### 5.1 Backend extension tests — 12 cases

File: `strus-backend/tests/milestone-extension.test.ts` (new)

| # | Case | Seam / assertion |
|---|------|------------------|
| 1 | Positive extension accepted | `createMilestoneExtensionSchema.safeParse({ milestoneId: uuid, daysAdded: 3, reason: '12+ chars' }).success === true`; `validateDays(3)` does not throw. |
| 2 | Zero/negative/non-integer days rejected | Schema `.int().positive()` fails; `expectAppError(() => validateDays(0), INVALID_EXTENSION_DAYS)`. |
| 3 | Empty/short/non-string reason rejected | Schema `.trim().min(10).max(5000)` fails; `normalizeExtensionReason` guarded before `.trim()`; `expectAppError` for short string. |
| 4 | Client-only grant guard | `isProjectClient(createdById, otherUserId) === false`; owner/admin viewer scope still fails client-only guard. |
| 5 | Extension record immutable | Static assert no `updatedAt`/`status`; repository exposes `create` + reads only; no update/delete call. |
| 6 | Multiple extensions accumulate | `buildExtensionUpdateData(3, userId)` and `(4, userId)` both use `extensionDays.increment`; cumulative total 7. |
| 7 | `allocatedDays` unchanged | Assert update payload has no `allocatedDays`; `MilestoneMapper.toResponse` still exposes original allocatedDays. |
| 8 | Effective deadline cumulative | `calculateDeadline(start, 10, 7) === start + 17 days`; mapper emits `effectiveDeadline` ISO string. |
| 9 | Submission timing helper | `determineSubmissionTiming(submittedAt === deadline)` → `ON_TIME`; `> deadline` → `LATE`. |
| 10 | Historical timing unchanged | Static assert `timing` set only on create/audit metadata; no update path for `Submission.timing`; UI test covers read-only display. |
| 11 | Cache invalidation contract | `collectExtensionCacheKeys` returns plan + milestone keys; static assert controller calls cache invalidation after `$transaction`. |
| 12 | Audit record | `buildExtensionAuditPayload` returns `EXTENSION_GRANTED` with `daysAdded`, `totalExtensionDays`, `reason`; fake tx/static asserts same transaction as extension create and milestone update. |

### 5.2 Backend asset tests — 16 cases

File: `strus-backend/tests/project-asset-workflow.test.ts` (new)

| # | Case | Seam / assertion |
|---|------|------------------|
| 1 | Create with files + participants succeeds | `createProjectAssetSchema.parse`, `validateFiles`, `validateParticipants`. |
| 2 | Non-creator cannot create/add/delete | Static assert all three service methods call `ensureProjectAssetManagement`; controller has no bypass. |
| 3 | Invalid project/asset UUID rejected | `ProjectAssetValidator.validateUUID`. |
| 4 | Unsupported MIME rejected | `isAllowedAssetMimeType` backed by exported middleware allowlist. |
| 5 | >100 MB file rejected | `PROJECT_ASSET_MAX_FILE_SIZE` static/middleware assertion + pure size helper. |
| 6 | >20 files rejected | `validateFiles` + `isWithinAssetFileLimit`. |
| 7 | Duplicate filename in one batch rejected | `validateFiles` → `DUPLICATE_PROJECT_ASSET_FILE`. |
| 8 | Empty/duplicate/invalid participant rejected | `validateParticipants`, DTO `.min(1)`. |
| 9 | Cross-project participant rejected | Static assert `findAgreementParticipantsByIds(tx, projectId, ids)` and count mismatch guard. |
| 10 | Client list returns all non-deleted assets | Static assert `isCreator` branch uses `findProjectAssets`. |
| 11 | Professional list contains only visible assets | Static assert `findVisibleAssets(projectId, participant.id)` uses `visibleToParticipants.some`. |
| 12 | Hidden detail denied, visible allowed | `isAssetVisibleToParticipant` pure helper mirrors service check; hidden → false, visible → true. |
| 13 | Add files appends; visibility preserved; audit + cache invalidation | Static asserts `addFiles`, `PROJECT_ASSET_UPDATED` with `FILES_ADDED`, no visibility mutation, post-commit `invalidate`. |
| 14 | Add-file duplicate-vs-existing + 20 cap rejected | `canAppendAssetFiles`. |
| 15 | Delete soft-deletes, audits, invalidates, retains Cloudinary objects | Static assert `softDelete`, `PROJECT_ASSET_DELETED`, `invalidate`, no `CloudinaryService.delete(` in delete path. |
| 16 | New uploads authenticated + authorized signed access; legacy risk stated | `buildAssetUploadOptions` has `deliveryType: 'authenticated'`; `getAssetDeliveryMode` distinguishes new/legacy; new GET route static wiring; mapper omits `url`/`publicId`; no PATCH route. |

### 5.3 Frontend tests

File: `strus-frontend/tests/part4-frontend.test.ts` (new)

Cases:

1. `validateExtensionInput` accepts positive integer + valid reason.
2. `validateExtensionInput` rejects zero/fraction/too-short/too-long inputs.
3. Static assert `getMilestoneExtensions` uses the new GET route and `grantExtension` still uses the single POST route.
4. Static assert no frontend `calculateDeadline`/deadline arithmetic import; `effectiveDeadline` is read from milestone data only.
5. `validateAssetFiles` enforces 20 files, 100 MB/file, MIME allowlist, duplicate names.
6. Static assert `ProjectAssetsPanel.tsx` has no `href={file.url}` and calls `getAssetFileAccessUrl`.
7. Static assert delete confirmation uses `AssetDeleteDialog`/`Modal` and not `window.confirm`.
8. Static assert no visibility update API or PATCH route exists in frontend execution service/types.

These tests use `node:test`, `node:assert/strict`, and `readFileSync` static checks, matching Part 3 style. They are not component interaction tests.

---

## 6. Verification commands

Run from repo root unless `cd` is shown.

Backend:

```bash
cd strus-backend
npm run typecheck
npm test
npx eslint \
  src/core/storage/cloudinary.service.ts \
  src/modules/execution/controllers/milestone-extension.controller.ts \
  src/modules/execution/controllers/project-asset.controller.ts \
  src/modules/execution/mappers/milestone.mapper.ts \
  src/modules/execution/mappers/milestone-extension.mapper.ts \
  src/modules/execution/mappers/project-asset.mapper.ts \
  src/modules/execution/middleware/project-asset-upload.middleware.ts \
  src/modules/execution/repositories/execution.repository.ts \
  src/modules/execution/repositories/milestone-extension.repository.ts \
  src/modules/execution/routes/execution.routes.ts \
  src/modules/execution/routes/submission.routes.ts \
  src/modules/execution/services/milestone-extension.service.ts \
  src/modules/execution/services/project-asset.service.ts \
  src/modules/execution/services/submission.service.ts \
  src/modules/execution/utils/extension-workflow.ts \
  src/modules/execution/utils/milestone-deadline.util.ts \
  src/modules/execution/utils/project-asset-workflow.ts \
  tests/milestone-extension.test.ts \
  tests/project-asset-workflow.test.ts
```

Frontend:

```bash
cd strus-frontend
npx tsc -p tsconfig.app.json --noEmit
npm run build
npm run lint
../strus-backend/node_modules/.bin/tsx --test tests/**/*.test.ts
```

Final:

```bash
cd /Users/hardikraghuvanshi/Desktop/Strus
git diff --check
/Users/hardikraghuvanshi/.local/share/uv/tools/graphifyy/bin/graphify update .
```

Do not run `git add`, `git commit`, `git push`, migrations, DB writes, or deployments.

---

## 7. Risks / partial / unverified

### Partial by design

- Legacy assets are public Cloudinary resources. Removing permanent URLs from new API responses and adding authorized signed delivery does **not** revoke already-leaked URLs.
- Asset visibility stays fixed at creation. No PATCH/update-visibility endpoint is implemented.
- Asset deletion remains soft delete with audit/cache invalidation and actual Cloudinary retention. Cloudinary objects are not deleted.
- Extension history is backend-owned via a new GET route; it is not inferred from audit rows in React.
- Effective deadline is backend-owned via the milestone mapper; no React calculation is added.
- Historical submission timing is displayed from persisted data only.

### Unverified

- No Postgres/Redis integration tests.
- No live Cloudinary authenticated upload or signed URL delivery.
- No manual browser E2E with real data.
- No component interaction tests; the repo has no DOM/component test framework installed.
- Workspace owner/admin asset asymmetry is preserved; broadening it would be a business-rule change.

### Risks

- Moving cache invalidation after commit changes timing but aligns with Part 3 pattern and avoids stale repopulation races.
- Excluding `url`/`publicId` from asset mapper responses could break any consumer relying on direct links; Part 4 intentionally migrates consumers to the signed URL endpoint.
- Authenticated upload folder prefix (`strus/projects/assets/authenticated/`) is used to distinguish new vs legacy delivery mode; do not change the prefix without a migration plan.
- Duplicate POST removal must keep the frontend path unchanged.

---

## 8. Final report outline

When implementation is complete, write `.planning/execution-part-4-report.md` with:

1. Objective and preserved Parts 1–3 behavior.
2. Backend files changed:
   - Cloudinary authenticated upload/signed URL helpers;
   - extension history route/service/repository/mapper;
   - extension workflow helpers, DTO parsing, post-commit cache invalidation;
   - backend-owned effective deadline;
   - asset permission reuse, mapper URL removal, soft-delete preservation.
3. Frontend files changed:
   - extension validation/history/query invalidation;
   - effective deadline display;
   - stored timing badge;
   - asset delete modal;
   - authorized file open flow;
   - read-only visibility note.
4. New endpoints:
   - `GET /execution/projects/:projectId/milestones/:milestoneId/extensions`
   - `GET /execution/projects/:projectId/assets/:assetId/files/:fileId/access-url`
5. Unchanged critical contracts:
   - single `POST /execution/projects/:projectId/milestone-extensions` payload;
   - client-only grant guard;
   - no milestone-status grant guard;
   - no asset PATCH/update-visibility route;
   - submission upload/attachment routes untouched.
6. Tests executed and results:
   - backend 12 extension cases;
   - backend 16 asset cases;
   - frontend Part 4 cases;
   - explicit note that tests are pure/static, not DB/Redis integration.
7. Verification command results:
   - backend typecheck/tests/lint;
   - frontend tsc/build/lint/tests;
   - `git diff --check`;
   - graphify update.
8. Partial/unverified section:
   - legacy public Cloudinary risk;
   - no visibility update;
   - soft-delete retention;
   - no live DB/Redis/Cloudinary/browser E2E.
9. Confirmation that no commits, staging, push, review, merge, migrations, schema changes, or live DB writes occurred.
