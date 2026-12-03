# Part 4 Frontend Integration Audit — Execution Module

**Date:** 2026-11-28
**Scope:** `strus-frontend/src/features/execution/` + closely related primitives/types/hooks. Read-only audit; no app code changed.
**Method note:** Mandatory `graphify query` was run first per `AGENTS.md`; raw files were then read at graph/query-located symbols.

Legend: **CONFIRMED** = verified in source with cited line(s). **UNVERIFIED** = not provable from the audited frontend/backend source (needs runtime/manual check or backend change).

---

## 1. What already works

### Project assets — creation, listing, visibility selection, additional files, deletion

- **Create (CONFIRMED):** staged files + participant selection → `handleCreate` `strus-frontend/src/features/execution/components/ProjectAssetsPanel.tsx:68-87` → `useCreateAsset` `strus-frontend/src/features/execution/hooks/useExecutionMutations.ts:46-58` → `executionService.createAsset` `strus-frontend/src/features/execution/api/execution.service.ts:72-80` (FormData fields `files` + repeated `visibleToParticipants`). Backend route `strus-backend/src/modules/execution/routes/execution.routes.ts:54-59`; validation `strus-backend/src/modules/execution/validators/project-asset.validator.ts:27-59,65-91`. Minimal client guards: at least one file (`:69-72`) and at least one selected professional (`:73-76`).
- **List (CONFIRMED):** hook `useProjectAssets` `useExecutionQueries.ts:41-48`; render/loading/empty `ProjectAssetsPanel.tsx:40,244-245,246-342`; service `execution.service.ts:55-59`; backend list + per-professional visibility scope `project-asset.service.ts:194-245`, route `execution.routes.ts:61-65`.
- **Detail (PARTIAL / CONFIRMED):** API method exists at `execution.service.ts:61-65` and backend route/service exist at `execution.routes.ts:67-71` and `project-asset.service.ts:251-302` (with visibility enforcement at `:280-300`), but there is **no `useProjectAsset` hook** and **no UI/detail view** (the `executionKeys.asset` key at `useExecutionQueries.ts:8-9` is unused — grep confirms only its definition).
- **Visibility selection at creation (CONFIRMED):** accepted `PROFESSIONAL` participants are derived from `useAgreementParticipants(projectId, 'PROFESSIONALS_ASSIGNED')` at `ProjectAssetsPanel.tsx:36-53`; default = all accepted (`:54-58`); checkboxes toggle selection (`:60-66,198-215`); selection is submitted at `:78-81`; read-only "Visible to" names render for creator at `:289-304`.
- **Additional files (CONFIRMED):** icon button opens hidden multi-file input (`ProjectAssetsPanel.tsx:306-317,344-354`); `handleAddFiles` at `:89-103` calls `useAddAssetFiles` (`useExecutionMutations.ts:60-72`) → `execution.service.ts:82-89` (FormData `files`) → backend route `execution.routes.ts:73-78`, service `project-asset.service.ts:312-...` with duplicate/validation at `:337-358`.
- **Deletion (CONFIRMED):** `handleDelete` `ProjectAssetsPanel.tsx:105-113` → `useDeleteAsset` `useExecutionMutations.ts:74-81` → `execution.service.ts:91-95` → route `execution.routes.ts:80-84`. Creator-only control at `:306-327`.

### Milestone execution / delivery

- **Extension granting (CONFIRMED):** form state and handler `MilestoneDeliveryPanel.tsx:42-44,152-168,239-281` → `useGrantExtension` `useExecutionMutations.ts:144-162` → `execution.service.ts:152-162` → backend route `execution.routes.ts:45-49`, creator/client-only service `milestone-extension.service.ts:35-43` + validator `milestone-extension.validator.ts:5-35`. Response type `MilestoneExtension` `execution.types.ts:206-214`.
- **Extension display (PARTIAL / CONFIRMED):** cumulative days only — `+{extensionDays}d` in `MilestoneExecutionCard.tsx:132-135`, sourced from `Milestone.extensionDays` (`execution.types.ts:47`; backend mapper `milestone.mapper.ts:21-22`). No effective-deadline date and no extension history anywhere in frontend (grep for `extensionDays|effectiveDeadline|MilestoneExtension` finds only the above).
- **Effective deadline (CONFIRMED missing in UI; backend only):** computed server-side at `submission.service.ts:332-342` via `milestone-deadline.util.ts:5-15` (`startedAt + (allocatedDays + extensionDays) days`) and used only to set submission `timing`. There is no frontend deadline helper (`execution-progress.ts:156-157` has only `formatDate`).
- **Submission timing (CONFIRMED partial):** type `Submission.timing?: 'ON_TIME' | 'LATE'` `execution.types.ts:165`; rendered as lowercased plain text in `SubmissionHistory.tsx:124-127` (no badge/tooltip/deadline context).
- **Audit display (CONFIRMED partial):** `useProjectAudits` `useExecutionQueries.ts:50-57` → `execution.service.ts:164-168` → route `execution.routes.ts:90-94` (unpaginated, newest-first `execution-audit.repository.ts:18-29`); UI `ProjectAssetsPanel.tsx:356-397` renders first 8 entries with lowercased action + `createdAt`, with loading and empty states.
- **Submission workflow (already complete from Part 3):** `SubmissionHistory.tsx:61-88` loading/error+retry/empty; status pills `:94-121`; revision feedback `:144-155`; authorized attachment open `:157-181` via `MilestoneDeliveryPanel.tsx:135-150`; review dialog `SubmissionReviewDialog.tsx:13-95`; upload validation `utils/submission-validation.ts` referenced at `MilestoneDeliveryPanel.tsx:69-92`.

---

## 2. Placeholders, non-functional, missing validation, unwired controls

All items below are **CONFIRMED** unless noted.

| Area | Gap | Evidence |
|---|---|---|
| Asset detail | Service method exists but no hook/UI; clicking an asset name/file row does not open a detail view. | `execution.service.ts:61-65`; no `useProjectAsset` in `useExecutionQueries.ts:1-83`; `ProjectAssetsPanel.tsx:248-329` |
| Visibility review | Read-only names; no per-asset review/edit, no select-all/none, no count, no reset of `selectedOverride` after create. No backend update-visibility route exists, so any edit UI would be non-functional. | `ProjectAssetsPanel.tsx:34,54-66,289-304`; routes `execution.routes.ts:54-84` (create/list/get/addFiles/delete only) |
| Add-files workflow | Hidden input uploads immediately on `onChange`; no staging/chips, no progress, no disabled/pending label, no success/error inline state. No client validation mirroring backend (20 files, 100 MB/file, MIME allowlist, duplicate names). | `ProjectAssetsPanel.tsx:89-103,306-317,344-354`; backend limits `project-asset.validator.ts:5,27-59`, `project-asset-upload.middleware.ts:6-54` |
| Create-assets file validation | Only "at least one file/participant"; no MIME/size/count/duplicate checks; participants query error/loading/empty not handled (empty list silently blocks sharing). | `ProjectAssetsPanel.tsx:36-76,149-160,198-215` |
| Delete confirmation | Native `window.confirm` with no file names/visibility context; no styled `Modal`. Icon-only Add/Delete buttons lack `aria-label`. | `ProjectAssetsPanel.tsx:105-106,306-325` |
| Asset errors | `assets.isError` and `audits.isError` are never rendered; no Retry. `addFiles.isPending` not surfaced. | `ProjectAssetsPanel.tsx:40-41,244-342,374-397` |
| Extension days input | `Number(event.target.value)` with only HTML `min={1}`; no integer/positive/max validation; empty → `0`, fractions pass client. Backend rejects (`INVALID_EXTENSION_DAYS`). | `MilestoneDeliveryPanel.tsx:243-254`; `milestone-extension.validator.ts:5-18`; `create-milestone-extension.dto.ts:7-11` |
| Extension reason | Min 10 enforced client-side; max 5000 not enforced; no char counter; no cancel/reset of the inline form. | `MilestoneDeliveryPanel.tsx:153-156,255-273`; backend `milestone-extension.validator.ts:20-35`, DTO `:13-17` |
| Extension history | No query/hook/UI; backend repository has `findByMilestone` (`milestone-extension.repository.ts:23-34`) but **no route/service/controller** exposes it. | `execution.routes.ts:41-49`; `execution.service.ts:152-162` (POST only); `executionKeys` `useExecutionQueries.ts:4-17` |
| Effective deadline | Not computed or displayed client-side; no `effectiveDeadline` on `Milestone`. | `execution.types.ts:41-63`; `MilestoneExecutionCard.tsx:92-94,128-165` |
| Audit details | Only `action` + timestamp; `actor`, `metadata`, `milestoneId` fields unused; fixed 8-row cap with no "view all" link; no error/retry. | `ProjectAssetsPanel.tsx:374-397`; type fields `execution.types.ts:193-204` |
| Query-key hygiene | `revisionsAll` (`useExecutionQueries.ts:16`) defined but never used; `asset` key (`:8-9`) defined but no hook; no `extensions` key. Duplicate hook name `useProjectAudits` exists in `features/project/hooks/useProjectQueries.ts:61-73` hitting a different endpoint (`project.service.ts:47`) — easy mis-import. | grep across `strus-frontend/src/features/execution/` |
| Plan delete confirmation | Same native `window.confirm` pattern (out of asset scope but same page). | `ProjectExecutionTab.tsx:228-236` |

**UNVERIFIED:** whether the extension `showExtension` inline form loses state across milestone collapse/expand (no persisted state beyond component) — needs manual browser check.

---

## 3. API methods, query keys, invalidation, types

**Service (`execution.service.ts`), all CONFIRMED:**
`getExecutionPlan` `:22-33` (404→`[]`), `createExecutionPlan` `:35-40`, `updateExecutionPlan` `:42-47`, `deleteExecutionPlan` `:49-53`, `getAssets` `:55-59`, `getAsset` `:61-65`, `createAsset` `:72-80`, `addAssetFiles` `:82-89`, `deleteAsset` `:91-95`, `getMilestoneSubmissions` `:97-101`, `getMilestoneRevisions` `:103-107`, `getSubmissionAttachmentUrl` `:109-119`, `submitWork` `:122-136` (progress callback), `approveSubmission` `:138-143`, `requestRevision` `:145-150`, `grantExtension` `:152-162`, `getAudits` `:164-168`.

**Query keys (`useExecutionQueries.ts:4-17`):** `all(projectId)` `['execution', projectId]`; `plan`, `assets`, `asset` (unused), `audits`, `submissions(milestoneId)` `['execution','submissions',id]`, `submissionsAll`, `revisions(milestoneId)`, `revisionsAll` (unused). Hooks: plan `:25-39`, assets `:41-48`, audits `:50-57`, submissions `:59-70`, revisions `:72-83`; shared retry `shouldRetry` `:19-23`.

**Mutations (`useExecutionMutations.ts`):** `useInvalidateExecution` `:7-18` invalidates `executionKeys.all(projectId)` + `submissionsAll()` (+ optional `projectQueryKeys.detail`). Plan/asset mutations `:20-81` all call it. `useInvalidateMilestone` `:83-98` invalidates `submissions(milestoneId)`, `revisions(milestoneId)`, `plan(projectId)`, `audits(projectId)`, project detail; used by submit/approve/revision/extension `:100-162`.

**Consequence (CONFIRMED):** extension grant refreshes plan/audits/project but there is no `extensions` key to invalidate; asset mutations refresh assets/audits via `all()` but not revisions (keys are in a separate namespace by design).

**Types (`execution.types.ts`):** `Milestone` `:41-63` (has `extensionDays?` `:47`, no deadline), `ProjectAssetFile` `:104-113` (permanent `url`), `ProjectAssetVisibility` `:115-131` (nested `user.profile` only, while `participantName` at `ProjectAssetsPanel.tsx:18-24` also reads top-level `profile`), `ProjectAsset` `:133-142`, `Submission` `:160-174` (`timing?` `:165`), `RevisionRequest` `:176-191`, `ExecutionAudit` `:193-204` (`milestoneId`, `action`, `metadata`, `actor`), `MilestoneExtension` `:206-214`. `ExecutionPlanResponse` `:98-102` exists but is unused by hooks.

**Missing keys/methods:** no `getMilestoneExtensions`, no `useMilestoneExtensions`, no `executionKeys.extensions`, no `useProjectAsset`; `revisionsAll`/`asset` dead keys (duplicate risk).

---

## 4. Permissions / role props available to Execution components

**CONFIRMED frontend chain:**
- `ProjectExecutionTab.tsx:82` `isCreator = user?.id === project.createdById` (strict equality); `canManagePlan` `:83-86` adds setup-stage gate; `isViewerProfessional` `:87-91`; `visibleMilestones` `:95-100` filters professionals to their own `agreementParticipantId`; `currentParticipantId` passed at `:226`.
- `ExecutionPlanViewer.tsx:14-19,126-129` forwards `isCreator`/`currentParticipantId` to `ProfessionalProgressSection.tsx:18-22`; `isOwnSection` `:23-27`; `showPayment` `:27`; `canSubmitWork={isOwnSection}` `:150-158`.
- `MilestoneExecutionCard.tsx:23-30,83-90` forwards `isCreator`/`canSubmitWork` to `MilestoneDeliveryPanel.tsx:32-36`; submit gate `:63-67` also requires `IN_PROGRESS` + `startedAt` + no pending submission; review buttons require `isCreator` in `SubmissionHistory.tsx:99-102`; extension UI requires `isCreator` at `MilestoneDeliveryPanel.tsx:239`.
- `ProjectAssetsPanel.tsx:26-29` receives `isCreator` only; all create/add/delete controls gated at `:138-146,162,289,306-327`.

**CONFIRMED backend alignment (do not broaden):**
- Asset management: creator-only + non-terminal project status `execution-permission.service.ts:202-229`.
- Extension: strict `isProjectClient(project.createdById, userId)` `milestone-extension.service.ts:35-43`; `execution-access.ts:12-15` is strict equality. UI `isCreator` matches exactly.
- Submission reads/creates scoped to assigned participant; audit read uses broad execution access `execution-audit.service.ts:8-13`; workspace OWNER/ADMIN broad access exists (`execution-access.ts:4-9`) but is intentionally not rendered as execution management in the UI.

**Assessment (CONFIRMED):** UI gates are narrower than or equal to backend permissions. Keep `canSubmitWork` default `false` (`MilestoneDeliveryPanel.tsx:35-36`) and pass `isOwnSection` explicitly; do not derive submit rights from `!isCreator` or from workspace role.

---

## 5. Loading / empty / error / pending states and responsive layout

- **Page:** skeleton `:49-71`; generic error `EmptyState` `:73-80` with **no retry**; pre-plan stage empty `:124-136`; no-plan empty `:138-151`.
- **Asset panel:** assets loading `:244-245`, empty `:331-342`; audits loading `:374-377`, empty `:392-396`; **no error states for assets, audits, or participants**; create pending label `:185-188`; delete disabled `:322`; add-files pending invisible.
- **Submission workflow:** loading/error+retry/empty all present (`SubmissionHistory.tsx:61-88`); approve/revision pending disabled `:189-216`; upload progress `MilestoneDeliveryPanel.tsx:75-85,221-235`.
- **Extension:** grant button disabled `:267-273` but label stays "Grant"; no inline error state.
- **Responsive (CONFIRMED):** `ExecutionDashboard.module.css:185-205` collapses grids at ≤640px; `SubmissionWorkflow.module.css:249-260` stacks history/editor/dialog rows. `ProjectAssetsPanel.tsx` uses only inline styles: header `:117-147` uses `alignItems: 'start'` and no wrap rule; file chips wrap but the audit section `:356-397` has no scroll/pagination. No `ProjectAssets.module.css` exists (`components/*.css` only contains the two modules above).
- **UNVERIFIED:** visual behavior at mid-size widths (tablet) and with long participant/file-name lists — requires manual browser check.

---

## 6. Concrete Part 4 implementation plan (smallest missing pieces)

**New files**
1. `strus-frontend/src/features/execution/components/AssetDeleteDialog.tsx` — use `Modal` (`src/components/ui/Modal.tsx:3-53`) + `Button`, show asset file count/names, Cancel/Delete with `isPending`; replace `window.confirm` at `ProjectAssetsPanel.tsx:105-106`. Mirror `SubmissionReviewDialog.tsx:35-94` structure and `SubmissionWorkflow.module.css:227-247` dialog classes.
2. `strus-frontend/src/features/execution/components/AssetFilePicker.tsx` — staged files + chips/remove + explicit "Upload files" action for both create and add-files flows; replaces direct `input.onChange→mutate` at `ProjectAssetsPanel.tsx:149-160,344-354`. Reuse chip classes `SubmissionWorkflow.module.css:175-199`.
3. `strus-frontend/src/features/execution/utils/asset-validation.ts` — pure helpers mirroring `project-asset.validator.ts:5,27-59` and `project-asset-upload.middleware.ts:6-54`: max 20 files, 100 MB/file, allowed MIME set, case-insensitive duplicate names. Add tests under `strus-frontend/tests/`.
4. `strus-frontend/src/features/execution/utils/deadline.ts` — pure `calculateEffectiveDeadline(startedAt, allocatedDays, extensionDays)` matching `milestone-deadline.util.ts:5-15`; no backend change needed.
5. `strus-frontend/src/features/execution/components/MilestoneExtensionHistory.tsx` — **derive history from existing audits** (no new backend API): filter `useProjectAudits(projectId).data` by `milestoneId === milestone.id && action === 'EXTENSION_GRANTED'`, render `metadata.daysAdded`, `metadata.totalExtensionDays`, `metadata.reason`, `createdAt`, actor. This is viable because `milestone-extension.service.ts:108-137` writes exactly those metadata keys and `ExecutionAudit` exposes them (`execution.types.ts:193-204`). A dedicated `GET .../milestone-extensions` route would require backend work (`milestone-extension.repository.ts:23-34` exists but is unused) — treat as optional follow-up, not a Part 4 frontend blocker.

**Extend existing files**
- `ProjectAssetsPanel.tsx`: compose new dialog + picker (`:68-103,105-113,149-160,306-354`); add visibility review summary (count + names, explicit "read-only" note) at `:289-304`; add error/retry rows for `assets`, `audits`, `participants` (`:36-44,244-342,374-397`); add `aria-label`s at `:308-325`; show effective deadline? no — that belongs on milestone card.
- `MilestoneExecutionCard.tsx`: display effective deadline next to allocated days at `:132-135` using `utils/deadline` and `formatDate` (`execution-progress.ts:156-157`), e.g. `Due {date} (incl. +Nd)`.
- `MilestoneDeliveryPanel.tsx`: validate `daysAdded` (integer 1..N) and `reason` (10..5000, counter) at `:152-168,243-273`; render `MilestoneExtensionHistory` for creator and professional under the grant form at `:239-281`; add cancel/reset for the inline form.
- `SubmissionHistory.tsx`: render `submission.timing` (`execution.types.ts:165`) as an ON_TIME/LATE pill with deadline tooltip at `:124-127`, using `utils/deadline` + milestone data passed from `MilestoneExecutionCard.tsx:205-209` (add an optional `effectiveDeadline` prop to `MilestoneDeliveryPanel` → `SubmissionHistory`).
- `hooks/useExecutionQueries.ts`: add `useProjectAsset(projectId, assetId)` using the already-defined `executionKeys.asset` (`:8-9`) if the detail view is added; add `executionKeys.extensions(projectId, milestoneId)` **only if** a backend route is introduced; consider renaming the local `useProjectAudits` (`:50-57`) to `useExecutionAudits` to avoid collision with `features/project/hooks/useProjectQueries.ts:61-73`.
- `hooks/useExecutionMutations.ts`: extend `useInvalidateMilestone` (`:83-98`) to invalidate the extensions key when it exists; otherwise audits invalidation already covers audit-derived history (`:93`).
- `api/execution.service.ts`: add `getMilestoneExtensions` only if backend route added; otherwise leave `getAsset` (`:61-65`) as the only unused method to wire.
- `types/execution.types.ts`: add `profile?: { firstName?: string; lastName?: string; username?: string }` to `ProjectAssetVisibility['participant']` (`:115-131`) so `participantName` (`ProjectAssetsPanel.tsx:18-24`) is typed; add nothing else unless a new extension endpoint is introduced.
- CSS: add `ProjectAssets.module.css` (or extend `ExecutionDashboard.module.css:185-205`) with wrapped header at ≤640px, scrollable audit list, and dialog/picker styles matching `SubmissionWorkflow.module.css:227-260`.

**Explicitly do not change:** backend permission services (`execution-permission.service.ts:202-229`, `milestone-extension.service.ts:35-43`), `canSubmitWork` default (`MilestoneDeliveryPanel.tsx:35-36`), or the professional milestone filter (`ProjectExecutionTab.tsx:95-100`).

---

## 7. Feasible frontend checks with existing setup

**CONFIRMED commands** (no new dependencies required; these are the exact commands used and reported in `.planning/execution-part-3-report.md:219-222`):

```bash
cd strus-frontend
npx tsc -p tsconfig.app.json --noEmit
npm run build
npm run lint
../strus-backend/node_modules/.bin/tsx --test tests/**/*.test.ts
```

- `package.json` `strus-frontend/package.json:7-12` has `dev/build/lint/preview` only; no `test` script and no Vitest/Jest/Playwright dependency (`:16-35`). Tests run via `node:test` + `node:assert/strict` using the backend's `tsx` binary — see `strus-frontend/tests/submission-workflow.test.ts:1-18`.
- **Feasible new tests:** pure helpers for asset validation (20 files / 100 MB / MIME / duplicates), effective-deadline calculation, and extension-history filtering from `ExecutionAudit[]`. Add them to `strus-frontend/tests/` and run with the `tsx --test` command above.
- **UNVERIFIED / not feasible without new tooling:** React component interaction tests (delete modal, visibility checkboxes, file-picker pending states) — no DOM/component test framework installed (`strus-frontend/package.json:16-35`). These need manual browser verification (`npm run dev`) or a future Vitest/RTL addition.
- **UNVERIFIED:** full E2E with Postgres/Redis/Cloudinary remains deferred per `.planning/execution-part-3-report.md:252`; no live database writes were performed for this audit.

---

*Audit: 2026-11-28 — read-only; no application code or graph files modified.*
