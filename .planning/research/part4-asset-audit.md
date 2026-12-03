# Part 4 — Project Asset Functionality Audit

**Analysis Date:** 2026-11-28
**Scope:** `strus-backend/src/modules/execution/` asset stack, `src/core/storage/cloudinary.*`, Prisma schema/migrations/generated enums, permission helpers.
**Method:** Mandatory `graphify query ... --budget 2500` run first from repo root; additional graph queries located all files; raw reads limited to located lines.
**Status key:** **CONFIRMED** = directly evidenced in code below. **UNVERIFIED** = not provable from static code (runtime/DB behavior).

---

## 1. Actual asset routes, multipart fields, DTO validation state

**CONFIRMED — routes** (`strus-backend/src/modules/execution/routes/execution.routes.ts:54-84`, mounted at `/api/v1/execution` per `strus-backend/src/app.ts:53`):

| Method | Path | Middleware | Handler |
|---|---|---|---|
| POST | `/projects/:projectId/assets` | `authenticate`, `uploadProjectAssets` | `ProjectAssetController.create` (`:54-59`) |
| GET | `/projects/:projectId/assets` | `authenticate` | `ProjectAssetController.list` (`:61-65`) |
| GET | `/projects/:projectId/assets/:assetId` | `authenticate` | `ProjectAssetController.get` (`:67-71`) |
| POST | `/projects/:projectId/assets/:assetId/files` | `authenticate`, `uploadProjectAssets` | `ProjectAssetController.addFiles` (`:73-78`) |
| DELETE | `/projects/:projectId/assets/:assetId` | `authenticate` | `ProjectAssetController.delete` (`:80-84`) |

No `PATCH`/`PUT` route for assets exists.

**CONFIRMED — multipart fields.** Multer `.array("files", 20)` (`strus-backend/src/modules/execution/middleware/project-asset-upload.middleware.ts:87-90`). Text field `visibleToParticipants` is appended once per participant by the client: `strus-frontend/src/features/execution/api/execution.service.ts:72-79`:

```ts
files.forEach((file) => form.append('files', file));
participantIds.forEach((id) => form.append('visibleToParticipants', id));
```

Controller reads `(req.files ?? []) as Express.Multer.File[]` and `req.body` typed `CreateProjectAssetDto` (`.../controllers/project-asset.controller.ts:17-31`); `addFiles` sends only `files` (`:107-121`).

**CONFIRMED — runtime DTO validation is absent.** `createProjectAssetSchema` (`strus-backend/src/modules/execution/dtos/create-project-asset.dto.ts:3-24`) preprocesses a JSON-string array, then `z.array(z.uuid()).min(1)`. Repo-wide grep finds the schema only at its own definition/type export; no route or global middleware calls `.parse()`. `strus-backend/src/app.ts:39-63` has only `express.json()`, `express.urlencoded()`, auth/routes/error middleware — no Zod validator. Service compensates partially with `ProjectAssetValidator`: `.../services/project-asset.service.ts:40-44` wraps a non-array body value in `[value]`, so a JSON-string array like `'["uuid"]'` becomes `['["uuid"]']` and fails `validateUUID`; repeated form fields (client behavior above) produce a real array and work.

`strus-backend/src/modules/execution/dtos/update-project-asset.dto.ts:3-30` defines `name`, `description`, `isPublic`, `visibleToParticipantIds` but is **unused** and its fields do not exist in the `ProjectAsset` model (`prisma/schema.prisma:1150-1174`).

---

## 2. Asset creation service

**CONFIRMED** (`strus-backend/src/modules/execution/services/project-asset.service.ts:24-144`):

- UUID + authorization: `:30` `validateUUID(projectId)`; `:33-36` `ExecutionPermissionService.ensureProjectAssetManagement(projectId, userId)`. That helper (`.../services/execution-permission.service.ts:202-234`) calls `ensureProjectAccess` (creator OR agreement participant OR workspace owner/admin — `.../project/services/project-permission.service.ts:42-95`), then enforces **creator-only** (`:212-218`) and blocks terminal statuses `COMPLETED/CANCELLED/MUTUALLY_TERMINATED` (`:220-232`).
- Explicit visibility handling: `:40-44` normalizes `visibleToParticipants` and calls `validateParticipants` (UUID, non-empty, unique). Visibility is **participant-list based only** — no `visibility` enum or `isPublic` field is persisted (`prisma/schema.prisma:1150-1220`).
- Upload before transaction: `:46` `uploadFiles(files)`, no `public_id` supplied.
- Transaction (`prisma.$transaction`, `:49-120`) contains exactly:
  1. `:50-63` `ExecutionRepository.findAgreementParticipantsByIds(tx, projectId, ids)` with `agreement: { projectId }` scope (`.../repositories/execution.repository.ts:209-225`); count mismatch → `INVALID_PROJECT_ASSET`.
  2. `:65-76` `ProjectAssetRepository.create` → `ProjectAsset` row (project + createdBy connects).
  3. `:78-89` `createFiles` → `ProjectAssetFile` rows: `publicId`, `url` (= `upload.url`, i.e. `secure_url`), `originalName`, `mimeType`, `extension` (`upload.format || filename suffix`), `size` = `BigInt(upload.bytes)`.
  4. `:91-98` `createVisibility` → one `ProjectAssetVisibility` row per valid participant.
  5. `:100-117` audit `ExecutionAuditAction.PROJECT_ASSET_CREATED`, `metadata: { assetId, files: uploadedFiles.length, visibleTo: participantIds }` (JSON column `prisma/schema.prisma:1066`).
- `:123` cache invalidation **after** commit; `:125-130` re-fetch and `ProjectAssetMapper.toResponse`.
- `:33-37` controller additionally publishes `PROJECT_ASSET_SHARED` event (`.../controllers/project-asset.controller.ts:33-37`; factory `.../event/factories/execution-event.factory.ts:200-224`).

**CONFIRMED — Cloudinary resource type / ID:** `.../services/project-asset.service.ts:150-170` uploads each buffer with `{ folder: "strus/projects/assets", resourceType }`; `determineResourceType` (`:176-188`) maps `image/*` → `image`, `video/*` → `video`, everything else → `raw`. `CloudinaryService.upload` (`src/core/storage/cloudinary.service.ts:29-71`) passes `public_id: options.publicId` (**undefined here**), `overwrite: false`, `resource_type`, returns `secure_url`/`public_id`/`bytes`/`format`. **No deterministic or sanitized server-side public ID is generated by the app** — Cloudinary auto-generates it inside the folder.

---

## 3. Listing and detail: visibility, mapper, cache

**CONFIRMED — list** (`.../services/project-asset.service.ts:194-245`):
- `ensureExecutionAccess` (`:197`), then `isCreator = project.createdById === userId` (`:202`).
- Creator: cache key `execution:assets:{projectId}` (`:205`, `.../cache/project-asset.cache.ts:11-16`), `findProjectAssets` (all non-deleted, `:211`), map, cache 10 min (`:214`).
- Non-creator: requires agreement participant (`:219-229`, 403 otherwise); cache key includes `participant.id` (`:231`); `findVisibleAssets(projectId, participant.id)` (`:237-240`).

**CONFIRMED — hidden assets are filtered server-side in list:** `.../repositories/project-asset.repository.ts:274-318` Prisma `where: { projectId, deletedAt: null, visibleToParticipants: { some: { agreementParticipantId } } }` and `include.visibleToParticipants.where` restricted to that participant (`:296-305`).

**CONFIRMED — detail** (`.../services/project-asset.service.ts:251-306`): validates UUIDs, `ensureExecutionAccess`, loads asset (`:264-267`), 404 if missing/`deletedAt !== null` (`:269-275`), creator bypass (`:277-279`), participant required (`:281-291`), then in-memory visibility check (`:293-303`):

```ts
const isVisible = asset.visibleToParticipants.some(
  (v) => v.agreementParticipantId === participant.id
);
if (!isVisible) throw new AppError("Access denied.", 403, ...);
```

Hidden asset detail returns **403**, not 404. Detail does **not** use the cache. `findVisibleAsset` exists in the repository (`...:324-366`) but is never called.

**CONFIRMED — mapper response fields** (`.../mappers/project-asset.mapper.ts:7-33`): `{ ...asset, files: files.map(f => ({ ...file, size: Number(file.size) })) }`. No allowlist: `url`, `publicId`, `originalName`, `mimeType`, `deletedAt`, all `visibleToParticipants`, and `createdBy` pass through. Detail repo uses `createdBy: { include: { profile: true } }` (`.../repositories/project-asset.repository.ts:165-169`) → full `UserProfile` fields (`prisma/schema.prisma:546-574`); list uses a narrow select (`:95-108`).

**CONFIRMED — cache invalidation:** `ProjectAssetCache.invalidate(projectId)` deletes `execution:assets:{projectId}*` via `redis.keys`/`del` (`.../cache/project-asset.cache.ts:53-63`); called after create (`:123`), addFiles (`:400`), delete (`:468`). Cache failures are swallowed (`:26-28,44-46,60-62`).

**CONFIRMED BUG — workspace owner/admin asymmetry:** `getExecutionViewerScope` grants `canViewAll` to workspace OWNER/ADMIN (`.../services/execution-permission.service.ts:136-155`), but list/detail ignore that scope and treat every non-creator as an agreement participant (`project-asset.service.ts:202,219-229,277-291`). An owner/admin without participant row gets empty/403 on assets.

---

## 4. Can visibility be changed after creation?

**CONFIRMED — NO.** Evidence:
- No PATCH/PUT asset route (`execution.routes.ts:54-84`).
- Controller has only `create`, `list`, `get`, `addFiles`, `delete` (`.../controllers/project-asset.controller.ts:11-159`).
- Service has no update/visibility method (`.../services/project-asset.service.ts:19-470`).
- `updateProjectAssetSchema` is defined but never imported (`.../dtos/update-project-asset.dto.ts:3-30`; repo-wide grep).
- `ProjectAssetRepository.replaceVisibility`/`deleteVisibility` exist (`.../repositories/project-asset.repository.ts:207-233`) but are never called anywhere (repo-wide grep).
- Frontend has no visibility-update call (`strus-frontend/src/features/execution/api/execution.service.ts:55-95`; grep for visibility in execution feature).

---

## 5. Additional file upload (append)

**CONFIRMED** route `POST /projects/:projectId/assets/:assetId/files` (`execution.routes.ts:73-78`) → `.../controllers/project-asset.controller.ts:107-130` → `.../services/project-asset.service.ts:312-414`:
- Same creator-only permission guard (`:321-324`), `validateFiles` (`:326`), asset existence + not-deleted check (`:328-339`).
- Duplicate filename against **existing** files (`:342-351`): `ErrorCode.DUPLICATE_PROJECT_ASSET_FILE`.
- Total cap `asset.files.length + files.length > 20` (`:354-360`).
- Uploads via same `uploadFiles` (`:362`); transaction only `ProjectAssetRepository.addFiles` (`:365-377`, `createMany` at `.../repositories/project-asset.repository.ts:178-185`) + audit `PROJECT_ASSET_UPDATED`, `metadata: { assetId, addedFiles, operation: "FILES_ADDED" }` (`:379-396`).
- **Appends, never replaces** — no file delete/replace call; visibility rows untouched → visibility preserved. Cache invalidated after commit (`:400`). Failure cleanup (`:401-413`).

---

## 6. Exact file validation

**CONFIRMED — middleware** (`.../middleware/project-asset-upload.middleware.ts`):
- `MAX_FILE_SIZE = 100 * 1024 * 1024` (`:6-7`), `MAX_FILES = 20` (`:9`), `multer.memoryStorage()` (`:58`), limits `fileSize`/`files` (`:60-64`), `.array("files", 20)` (`:87-90`).
- `fileFilter` (`:66-86`) rejects anything not in `ALLOWED_MIME_TYPES` (`:11-54`) with `INVALID_PROJECT_ASSET`:
  - Images: `image/jpeg`, `image/png`, `image/webp`, `image/gif`, `image/svg+xml` (`:13-17`)
  - Video: `video/mp4`, `video/quicktime`, `video/webm`, `video/x-msvideo`, `video/x-matroska` (`:20-24`)
  - Documents: `application/pdf`, `application/msword`, `application/vnd.openxmlformats-officedocument.wordprocessingml.document` (`:27-29`)
  - Excel: `application/vnd.ms-excel`, `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` (`:32-33`)
  - PowerPoint: `application/vnd.ms-powerpoint`, `application/vnd.openxmlformats-officedocument.presentationml.presentation` (`:36-37`)
  - Text: `text/plain`, `text/csv`, `application/json`, `text/markdown` (`:40-43`)
  - Archives: `application/zip`, `application/x-zip-compressed`, `application/x-rar-compressed`, `application/vnd.rar`, `application/x-7z-compressed` (`:46-50`)
  - Design/other: `application/octet-stream` (`:53`) — effectively a wildcard for undeclared binary types.

**CONFIRMED — service validator** (`.../validators/project-asset.validator.ts`): `validateUUID` regex (`:6-21`); `validateFiles` requires ≥1 file (`:30-36`), ≤20 (`:38-44`), rejects duplicate **`originalname`** exact string within batch (`:46-58`, `DUPLICATE_PROJECT_ASSET_FILE`); `validateParticipants` requires ≥1, valid UUIDs, no duplicates (`:65-91`).

**CONFIRMED — gaps:** No MIME/size re-check in service (relies on multer only). No metadata sanitization: `originalName` stored verbatim (`project-asset.service.ts:84,372`) into `VARCHAR(255)` (`schema.prisma:1185`) → overlong names can fail at DB; no `sanitize-filename` usage in asset path. No app-generated deterministic filename: `publicId` omitted at `project-asset.service.ts:158-161`.

---

## 7. Deletion

**CONFIRMED** (`.../services/project-asset.service.ts:420-469`):
- Creator-only + non-terminal guard (`:428-431`), not-deleted check (`:433-444`).
- **Soft delete only**: transaction calls `ProjectAssetRepository.softDelete` (`:446-447`) which sets `deletedAt = new Date()` (`.../repositories/project-asset.repository.ts:239-252`). Files and visibility rows are **not** deleted; hard cascade exists only at schema level (`schema.prisma:1163,1195,1210-1214`).
- Audit `PROJECT_ASSET_DELETED`, `metadata: { assetId }` (`:449-464`).
- Cache invalidation after commit (`:468`).
- **No `CloudinaryService.delete` call in delete path** → all Cloudinary objects are retained and their permanent URLs remain live.

---

## 8. Download/access security

**CONFIRMED — permanent URLs are returned.** `CloudinaryService.upload` returns `result.secure_url` (`src/core/storage/cloudinary.service.ts:55`); stored as `ProjectAssetFile.url` (`project-asset.service.ts:83,371`; `schema.prisma:1183`). Mapper spreads file objects (`.../mappers/project-asset.mapper.ts:16-20`), so API responses include `url` and `publicId`.

**CONFIRMED — no asset access/download endpoint.** Asset routes are only the five in §1 (`execution.routes.ts:54-84`). The only signed-URL pattern is for submissions: `GET /submissions/:submissionId/attachments/:attachmentId` (`.../routes/submission.routes.ts:112-116`) → `SubmissionService.getAttachmentAccessUrl` (`.../services/submission.service.ts:689-718`) → `CloudinaryService.createSignedAccessUrl` (`src/core/storage/cloudinary.service.ts:90-114`, `sign_url: true`, `expires_at` +5 min). No asset service call to that helper (repo-wide grep).

**CONFIRMED — uploads are public by default.** Upload options (`cloudinary.service.ts:35-47`) set only `folder`, `public_id`, `overwrite`, `resource_type`. No `type: "authenticated"` / `"private"` and no `access_mode`. `cloudinary.config` (`src/core/storage/cloudinary.ts:5-13`) sets credentials + `secure: true` only. Therefore resources are standard public `upload` resources: anyone with the `secure_url` can fetch directly, bypassing app authorization. **Do not describe these URLs as private.**

**Legacy-resource risk (CONFIRMED design consequence):** existing assets already have public URLs persisted in DB, caches, and frontend state; visibility filtering in list/detail only gates the API response. Soft deletion does not revoke Cloudinary access. Making assets private requires re-uploading/migrating existing resources plus an authorized signed-URL endpoint; signed URLs alone do not protect already-leaked permanent URLs. This mirrors the documented Part 3 caveat (`.planning/execution-part-3-report.md:245`).

---

## 9. Cleanup and orphan risk

- **Cloudinary failure inside a batch — CONFIRMED gap:** `uploadFiles` (`project-asset.service.ts:150-170`) loops and pushes successes; there is no try/catch inside the loop. If upload #2 throws, upload #1 remains in Cloudinary with no DB row → orphan.
- **DB transaction failure — CONFIRMED cleanup:** create catch (`:131-143`) and addFiles catch (`:401-413`) call `CloudinaryService.delete(publicId, resourceType)` for every upload in the batch (`cloudinary.service.ts:73-83`).
- **CONFIRMED over-broad create catch:** the `try` spans cache invalidation and post-commit re-fetch (`:122-130`), so a failure in `findProjectAsset` after commit still triggers Cloudinary deletion while DB rows remain committed → inconsistent state. Runtime occurrence **UNVERIFIED**.
- Minor: `CloudinaryService.upload` rejects with bare `error` even when `!result` (`cloudinary.service.ts:49-52`), so the trigger may be `undefined`.

---

## 10. Existing tests and pure helper seams

**CONFIRMED:** Backend test files are only `strus-backend/tests/submission-workflow.test.ts`, `security-regressions.test.ts`, `milestone-progression.test.ts` (glob). **No asset-specific test exists.** Runner: `npm test` → `tsx --test tests/**/*.test.ts` (`strus-backend/package.json:17`); style is `node:test` + `node:assert/strict` (`submission-workflow.test.ts:1-3`). Part 3 used three techniques reusable here: pure-helper assertions (`:67-133`), Zod contract asserts (`:304-316`), and static source wiring checks via `readFileSync` (`:272-302`). Part 3 explicitly notes DB/Redis behavior is not exercised (`.planning/execution-part-3-report.md:246`) — same gap applies to assets.

**Existing seams:** `ProjectAssetValidator.validateUUID/validateFiles/validateParticipants` (`validators/project-asset.validator.ts:13-91`); `createProjectAssetSchema` / `updateProjectAssetSchema` (`dtos/*`); `ProjectAssetMapper.toResponse/toResponseList` (`mappers/project-asset.mapper.ts:7-33`); `ProjectAssetCache.key` (`cache/project-asset.cache.ts:11-16`); `isProjectClient` / `canUseWorkspaceExecutionAccess` (`utils/execution-access.ts:3-17`); repository query methods (not pure — call `prisma`).

**Missing seams for 16-case coverage:** no exported MIME allowlist (private const in middleware `:11`), no pure visibility-decision helper (inline at service `:293-303`), no extracted upload-option/resource-type helper (private static at service `:176-188`), no pure "append allowed" helper (logic inline at service `:342-360`).

---

## 11. Concrete missing functionality, ordered by file (smallest pieces first)

1. `strus-backend/src/modules/execution/dtos/create-project-asset.dto.ts` / `update-project-asset.dto.ts` — wire runtime `.parse()` into routes/controller; align update DTO with actual persisted fields (visibility participant IDs) or delete unused fields `name/description/isPublic`. **Risk:** low-medium; introduces validation errors where none existed, JSON-string multipart behavior changes.
2. `strus-backend/src/modules/execution/routes/execution.routes.ts` — add `PATCH /projects/:projectId/assets/:assetId` (visibility update) and, if Part 4 requires private delivery, an authorized asset access route. **Risk:** low; must keep `authenticate` and existing route order.
3. `strus-backend/src/modules/execution/controllers/project-asset.controller.ts` — add `update` (and optional `getAccessUrl`) handlers mirroring `create`/`get` shape. **Risk:** low.
4. `strus-backend/src/modules/execution/services/project-asset.service.ts` — implement `updateVisibility`: creator guard, validate participants, project-scoped existence check, transaction using existing `ProjectAssetRepository.replaceVisibility`, `PROJECT_ASSET_UPDATED` audit (`operation: "VISIBILITY_UPDATED"`), then cache invalidation. Also fix owner/admin branch (§3), narrow create catch to the transaction only, add per-file rollback inside `uploadFiles`. **Risk:** high — authorization regressions and orphan/over-delete Cloudinary states.
5. `strus-backend/src/modules/execution/repositories/project-asset.repository.ts` — start using already-present `replaceVisibility` (`:222-233`) and `findVisibleAsset` (`:324-366`). **Risk:** low.
6. `strus-backend/src/modules/execution/mappers/project-asset.mapper.ts` — if access must be signed, omit `url`/`publicId` from responses and expose only an access endpoint; narrow `createdBy` shape for detail. **Risk:** medium — frontend `ProjectAssetFile` type expects `url` (`strus-frontend/src/features/execution/types/execution.types.ts:104-113`).
7. `strus-backend/src/core/storage/cloudinary.service.ts` / `cloudinary.ts` — add private upload option + signed URL helper for assets if required; plan migration for existing public resources. **Risk:** high — legacy URLs cannot be revoked by code alone.
8. `strus-backend/src/modules/execution/validators/project-asset.validator.ts` — export MIME allowlist/MAX constants or add pure helpers (`canViewAsset`, `buildAssetUploadOptions`, `canAppendFiles`) for unit tests; validate `originalName` length. **Risk:** low.
9. `strus-backend/src/modules/execution/cache/project-asset.cache.ts` — ensure visibility update invalidates all per-participant keys; existing `invalidate(projectId)` already does. **Risk:** low.
10. `strus-backend/tests/project-asset-workflow.test.ts` (new) — 16 cases below. **Risk:** low (no DB/Redis integration).

**UNVERIFIED:** exact wording/order of the user's 16-case list is not present in the repo. Mapping below is modeled on the Part 3 list (`.planning/execution-part-3-report.md:198-215`) and covers all eleven audit areas.

| # | Case | Current seam / expected assertion | Status |
|---|---|---|---|
| 1 | Create with files + participants succeeds | `createProjectAssetSchema.parse`, `validateFiles`, `validateParticipants` | Seams exist; DTO not wired |
| 2 | Non-creator cannot create/add/delete | `ensureProjectAssetManagement` behavior + static controller wiring | Helper exists; no pure test yet |
| 3 | Invalid project/asset UUID rejected | `validateUUID` | Seam exists |
| 4 | Unsupported MIME rejected | `ALLOWED_MIME_TYPES` (export needed) / static middleware check | Needs seam |
| 5 | >100 MB file rejected | Multer `fileSize` limit static assert | Static only |
| 6 | >20 files rejected | `validateFiles` + `MAX_FILES` | Seam exists |
| 7 | Duplicate filename in one batch rejected | `validateFiles` → `DUPLICATE_PROJECT_ASSET_FILE` | Seam exists |
| 8 | Empty/duplicate/invalid participant rejected | `validateParticipants`, DTO `.min(1)` | Seam exists |
| 9 | Cross-project participant rejected | `findAgreementParticipantsByIds` project scope static assert | Static only |
| 10 | Client list returns all non-deleted assets | `isProjectClient` + `findProjectAssets` static assert | Static only |
| 11 | Professional list contains only visible assets | `findVisibleAssets` `some` filter static assert + pure `canViewAsset` | Needs seam |
| 12 | Hidden detail denied (403), visible allowed | Inline check at service `:293-303` → extract `canViewAsset` | Needs seam |
| 13 | Add files appends; visibility preserved; `FILES_ADDED` audit; cache invalidation | Static asserts on `createMany`, no visibility mutation, `invalidate` | Static only |
| 14 | Add-file duplicate-vs-existing + 20-file cap rejected | Logic at service `:342-360` → extract `canAppendFiles` | Needs seam |
| 15 | Delete soft-deletes, audits, invalidates, retains Cloudinary objects | Static asserts `softDelete`, `PROJECT_ASSET_DELETED`, `invalidate`, no `delete(` in delete path | Static only |
| 16 | Visibility can be updated; URLs not exposed / access is authorized | Static asserts PATCH route, `replaceVisibility` call, audit, invalidation, mapper omits `url` | **MISSING — fails until #2-#6 implemented** |

---

*Audit: 2026-11-28 — read-only; no application code modified.*
