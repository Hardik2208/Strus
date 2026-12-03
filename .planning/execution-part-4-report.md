# Execution Module — Part 4 Engineering Report

Date: 2026-11-28

Status: **Complete** for the implemented scope. Automated checks passed. Parts 1–3 were preserved and remain uncommitted; work stopped before Part 5 as instructed.

## 1. Objective and preserved behavior

Part 4 completed milestone extension management and project asset management without rebuilding the existing execution lifecycle, submission workflow, agreement/workspace modules, or database schema.

Preserved from Parts 1–3:

- backend-owned milestone statuses, progression, plan data, and viewer scoping;
- submission, review, and revision records and routes;
- attachment authorization and short-lived signed delivery;
- Redis cache-aside invalidation and React Query invalidation after successful mutations;
- authoritative backend authorization; frontend checks are UX-only;
- existing soft-delete, audit, and retention semantics for project assets.

## 2. Backend changes

### Extension workflow

- `strus-backend/src/modules/execution/utils/milestone-extension-workflow.ts` (new): pure helpers for update payloads, audit metadata, cache keys, reason normalization, project/milestone checks, effective deadline, and submission timing.
- `strus-backend/src/modules/execution/services/milestone-extension.service.ts`: grant flow now uses the pure helpers, keeps the client-only grant guard, and adds a scoped history method.
- `strus-backend/src/modules/execution/controllers/milestone-extension.controller.ts`: runtime Zod parsing of `req.body`, post-commit cache invalidation, and the history handler.
- `strus-backend/src/modules/execution/repositories/milestone-extension.repository.ts`: project-scoped history lookup; removed the invalid `status: "APPROVED"` filter from the latest-extension query.
- `strus-backend/src/modules/execution/mappers/milestone-extension.mapper.ts` (new): stable extension response shape.
- `strus-backend/src/modules/execution/mappers/milestone.mapper.ts`: emits backend-computed `effectiveDeadline` and `effectiveTotalDays` from `startedAt + allocatedDays + extensionDays`.
- `strus-backend/src/modules/execution/services/submission.service.ts`: uses the pure timing helper at submission creation; historical `Submission.timing` is never recomputed.
- `strus-backend/src/modules/execution/routes/submission.routes.ts`: removed the duplicate extension POST registration; `execution.routes.ts` remains canonical.

Extension invariants enforced:

- `allocatedDays` is never changed by a grant;
- `extensionDays` accumulates via backend `increment`;
- each grant creates a separate immutable `MilestoneExtension` row;
- days are positive integers and reason is trimmed to 10–5000 characters;
- audit metadata records `{ daysAdded, totalExtensionDays, reason }`;
- extension history uses the same read scope as milestone plan data.

### Project assets

- `strus-backend/src/modules/execution/utils/asset-workflow.ts` (new): pure validation, filename sanitization, visibility, append validation, persistence builders, cache keys, and delivery-mode inference.
- `strus-backend/src/modules/execution/services/project-asset.service.ts`: create, list, detail, add-files, soft-delete, and authorized signed-access flows; post-commit cache invalidation; dedicated authenticated upload folder.
- `strus-backend/src/modules/execution/controllers/project-asset.controller.ts` and `strus-backend/src/modules/execution/routes/execution.routes.ts`: added the signed access GET handler and registered it before the generic asset detail route.
- `strus-backend/src/modules/execution/mappers/project-asset.mapper.ts`: omits permanent `url` and `publicId` from responses and exposes `deliveryMode`.
- `strus-backend/src/modules/execution/middleware/project-asset-upload.middleware.ts`, `validators/project-asset.validator.ts`, `repositories/execution.repository.ts`, and `cache/*.ts`: preserved the existing creator-only management guard, project-scoped participant checks, multipart limits, cache-aside behavior, and audit actions.
- `strus-backend/src/core/storage/cloudinary.service.ts`: optional authenticated resource type, signed delivery for both new authenticated and legacy public resources, and optional deletion type.

Asset invariants enforced:

- management remains creator-only via `ensureProjectAssetManagement`;
- professional reads are filtered by `visibleToParticipants` on the backend;
- new uploads use `strus/projects/assets/authenticated`, server-generated public IDs, and Cloudinary `type: "authenticated"`;
- legacy public resources use the existing signed `upload` delivery path;
- deletion is a soft delete with audit and cache invalidation, and retains Cloudinary objects;
- no visibility-update endpoint or `replaceVisibility` path was added.

### Backend tests

- `strus-backend/tests/milestone-extension.test.ts` — 12 pure/static extension cases.
- `strus-backend/tests/project-asset-workflow.test.ts` — 16 pure/static asset cases.

## 3. Frontend changes

- `types/execution.types.ts`: added backend-owned `effectiveDeadline`/`effectiveTotalDays`, signed asset access response, and `deliveryMode`; removed stale permanent URL and extension fields.
- `api/execution.service.ts`: added `getMilestoneExtensions` and `getAssetFileAccessUrl`; kept the single grant POST payload.
- `hooks/useExecutionQueries.ts`: added `executionKeys.extensions`, `useMilestoneExtensions`, and `useProjectAsset`.
- `hooks/useExecutionMutations.ts`: extension and asset mutations invalidate the related queries only after success.
- `utils/extension-validation.ts` (new): pure UX validation for positive integer days and 10–5000 character reasons.
- `utils/asset-validation.ts` (new): pure UX validation for 20 files, 100 MB/file, MIME allowlist, duplicate names, and filename display formatting.
- `components/MilestoneExtensionHistory.tsx` (new): loading, empty, retryable-error, and record display states.
- `components/MilestoneExecutionCard.tsx`: displays the backend-provided effective deadline; no deadline calculator was added.
- `components/MilestoneDeliveryPanel.tsx`: validated extension form with cancel/reset, reason counter, disable states, and embedded history.
- `components/SubmissionHistory.tsx`: displays persisted `ON_TIME`/`LATE` timing as a badge; no timing recomputation.
- `components/AssetDeleteDialog.tsx` (new): `Modal`-based soft-delete confirmation with file names and pending state.
- `components/ProjectAssetDetailDialog.tsx` (new): asset detail with authorized file opening, retry state, and legacy-public-resource note.
- `components/ProjectAssetsPanel.tsx`: replaced direct `href={file.url}` with signed-URL opening, replaced `window.confirm` with the delete dialog, added validation, loading/error/retry/empty states, aria labels, and read-only visibility summary.
- `tests/part4-frontend.test.ts` (new): 8 pure/static UX-contract checks, including API/query/mutation wiring and no visibility-update surface.

## 4. New endpoints

- `GET /execution/projects/:projectId/milestones/:milestoneId/extensions` — scoped extension history.
- `GET /execution/projects/:projectId/assets/:assetId/files/:fileId/access-url` — authorized short-lived Cloudinary delivery URL.

## 5. Unchanged critical contracts

- Single `POST /execution/projects/:projectId/milestone-extensions` with `{ milestoneId, daysAdded, reason }`.
- Client-only grant guard (`project.createdById === userId`); no milestone-status grant guard was introduced.
- No asset visibility PATCH/PUT route or frontend update control.
- Submission upload/attachment routes and Part 3 review contracts untouched.
- Effective deadline is backend-owned; historical submission timing is immutable.
- No schema, migration, database write, live service deployment, commit, staging, push, review, or merge was performed.

## 6. Tests executed and results

| Suite | Result |
|---|---|
| Backend Part 4 extension tests | 12/12 pass |
| Backend Part 4 asset tests | 16/16 pass |
| Full backend test suite (`npm test`) | 61/61 pass |
| Frontend Part 4 tests | 8/8 pass |
| Full frontend test suite | 13/13 pass |

All new tests are **pure helper, DTO/contract, or static source-wiring checks**. They are explicitly **not** DB/Redis integration tests and **not** live Cloudinary delivery tests. No test performs a database write.

## 7. Verification command results

All commands were run from the paths shown; final results:

- `strus-backend`: `npm run typecheck` — pass.
- `strus-backend`: `npm test` — pass, 61 tests.
- `strus-backend`: targeted `npx eslint` over changed execution files and new tests — pass, no findings.
- `strus-frontend`: `npx tsc -p tsconfig.app.json --noEmit` — pass.
- `strus-frontend`: `npm run build` — pass; only the existing large-chunk advisory.
- `strus-frontend`: `npm run lint` — pass with pre-existing warnings only; the introduced control-character regex warnings were removed.
- `strus-frontend`: `../strus-backend/node_modules/.bin/tsx --test tests/**/*.test.ts` — pass, 13 tests.
- Repository root: `git diff --check` — pass.
- Repository root: `graphify update .` — pass; AST-only refresh rebuilt 7865 nodes, 17200 edges, and 587 communities. Graphify reported 29 non-code files skipped and suggested optional LLM community relabeling; neither affects the code graph correctness for this part.

## 8. Partial, intentional, and unverified

### Intentional limitations

- Legacy assets are public Cloudinary resources. Removing permanent URLs from new API responses and adding authorized signed delivery **does not revoke already-leaked URLs**.
- Asset visibility remains fixed at creation; no update endpoint exists in the backend, so none was added to the frontend.
- Asset deletion is intentionally a soft delete with audit/cache invalidation and Cloudinary object retention.
- Workspace owner/admin asset asymmetry from the existing business rules was preserved.

### Unverified

- No Postgres or Redis integration tests were run.
- No live Cloudinary authenticated upload or signed delivery was exercised.
- No manual browser E2E with real data was performed.
- No DOM/component interaction tests were run; the repository has no such framework installed.

### Risks

- The authenticated delivery mode is inferred from the `strus/projects/assets/authenticated/` public-ID prefix because no schema migration was permitted; changing that prefix requires a migration plan.
- Consumers relying on the removed direct asset `url`/`publicId` fields must migrate to the signed access endpoint.

## 9. Final confirmation

No `git add`, `git commit`, `git push`, review, merge, migration, schema change, database write, deployment, or destructive command was performed during this part. All Part 1–4 changes remain uncommitted in the working tree.
