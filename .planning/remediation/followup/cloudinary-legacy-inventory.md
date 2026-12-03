# Cloudinary / legacy file exposure inventory

Date: 2026-11-29
Scope: read-only audit from repository root. Baseline: `.planning/remediation/SECURITY_REPORT.md` (especially lines 82–89, 106–109).
Method: `graphify query` was run before any source read, as required by `AGENTS.md`. Raw files were read only at graph- or grep-located lines. No live Cloudinary call, database query against production, migration, deletion, credential change, or application-code edit was performed.

Status vocabulary (only these values are used below): `FIXED AND VERIFIED`, `FIXED BUT NOT RUNTIME VERIFIED`, `NOT FIXED`, `REQUIRES PRODUCT DECISION`, `REQUIRES INFRASTRUCTURE ACCESS`.

## Executive summary

- New project assets, new submission attachments, and new workspace-chat attachments are uploaded as Cloudinary `authenticated` resources with server-generated IDs; metadata endpoints omit permanent URLs, and access URLs are issued only after PostgreSQL-backed authorization. This is `FIXED BUT NOT RUNTIME VERIFIED`: unit/source-wiring tests exist, but no live provider or authenticated-browser path was exercised here.
- Avatars remain permanently public Cloudinary `upload` resources with deterministic public IDs (`userId`). `avatarUrl` is stored and returned to clients. This is `REQUIRES PRODUCT DECISION`.
- Four fallback mechanisms still permit permanent public access to legacy data:
  1. `MessageAttachment.url` containing `http(s)` is returned verbatim by the attachment URL endpoint (`message.service.ts:648–666`).
  2. `resolveMessageAttachmentDeliveryType()` treats any `http(s)` URL as public `upload` (`message-attachment-policy.ts:43–52`).
  3. `getAssetDeliveryMode()` treats any public ID outside the authenticated folder as public (`asset-workflow.ts:198–212`).
  4. `getSubmissionAttachmentDeliveryMode()` treats any public ID outside the authenticated folder as public `upload` (`submission-workflow.ts:133–140`).
- New project/submission rows still persist the permanent `secure_url` in `ProjectAssetFile.url` and `SubmissionAttachment.url` even though their Cloudinary objects are authenticated. The baseline statement that new metadata "contains no permanent Cloudinary URLs" (`.planning/remediation/SECURITY_REPORT.md:88`) is accurate only for API responses, not for stored rows.
- There is no first-class agreement-file table, agreement file URL field, or agreement attachment model. Agreement-related file exposure is indirect: project assets are gated by `ProjectAssetVisibility` rows keyed to `AgreementParticipant`, and agreement UI components render profile `avatarUrl`.
- Converting already-public Cloudinary objects to authenticated delivery requires provider credentials and a rehearsed data/provider migration: `REQUIRES INFRASTRUCTURE ACCESS`.

## Shared Cloudinary primitives

| Concern | Evidence | Finding |
|---|---|---|
| Backend-only credentials | `strus-backend/src/core/storage/cloudinary.ts:5–13`; env schema `strus-backend/src/core/config/schema.ts:158–162` | Cloud name, API key, and API secret are read only in backend env. |
| Auth-token key | `strus-backend/src/core/config/schema.ts:164–176`; `strus-backend/src/core/storage/cloudinary.service.ts:119–128` | `CLOUDINARY_AUTH_TOKEN_KEY` is optional, must be 32 hex characters and not all zeroes. Missing key fails closed with HTTP 500 before URL generation. |
| Signed URL options | `strus-backend/src/core/storage/cloudinary-access.ts:9`, `20–30`, `40–57` | `secure: true`, `sign_url: true`, `auth_token.duration` default/constant `300`, `resource_type`, `type` (`upload`/`authenticated`), optional `format`. Expiry is an auth token, not `expires_at`. |
| URL construction | `strus-backend/src/core/storage/cloudinary.service.ts:113–147` | Resource type is re-derived from MIME type (`image/`, `video/`, else `raw`) at issuance; the actual uploaded `resourceType` is not persisted on the file rows. |
| Upload delivery default | `strus-backend/src/core/storage/cloudinary.service.ts:50–64`, `75–85` | `type: options.type ?? "upload"`; `public_id: options.publicId`; `overwrite: false`; response includes `result.secure_url`. Callers that omit `type` create public resources. |
| Delete helper | `strus-backend/src/core/storage/cloudinary.service.ts:94–105` | `destroy(publicId, {resource_type, type})`; callers must pass `authenticated` for authenticated assets. |
| Signed-option tests | `strus-backend/tests/cloudinary-access.test.ts:14–31`, `34–72` | Assert token duration 300, no `expires_at`, and `__cld_token__ exp` near now+300. No provider call. |

## Category inventory

### 1. Avatars

| Item | Evidence |
|---|---|
| Schema | `strus-backend/prisma/schema.prisma:562–564` — `UserProfile.avatarUrl` (`avatar_url`, VarChar 500) and `avatarPublicId` (`avatar_public_id`, VarChar 255). First introduced by `strus-backend/prisma/migrations/20260704123041_add_workspace/migration.sql:54–57`. |
| Public ID | `strus-backend/src/modules/users/services/avatar.service.ts:51–60` — upload with `folder: "strus/users/avatars"`, `publicId: userId`; no `type`, so `CloudinaryService.upload` defaults to `upload`. Documented rationale: `docs/API/userProfile.md:1687–1707` (user UUID as public identifier, deterministic replacements). |
| Stored permanent URL | `avatar.service.ts:69–76` persists `uploaded.url` and `uploaded.publicId` via `profileRepository.updateAvatar`. |
| API response | `strus-backend/src/modules/users/mappers/profile.mapper.ts:8–20`, `23–38`, `40–47` returns `avatarUrl` everywhere and `avatarPublicId` on avatar responses. |
| Browser rendering | `strus-frontend/src/features/user/pages/ProfilePage.tsx:84`; `src/components/navigation/HeaderAccountMenu.tsx:114`, `138`; `src/components/navigation/UserMenu.tsx:96`; `src/features/user/components/UserSearchAutocomplete.tsx:226`, `363`; agreement views `src/features/agreement/components/ParticipantCard.tsx:109–110`, `InviteProfessionalModal.tsx:196`, `381`, `AgreementAuditTimeline.tsx:291`. These are plain `img src` values, not signed endpoints. |
| Cleanup | `avatar.service.ts:110–129` best-effort deletion of previous public asset after DB update; `140–183` delete Cloudinary first, then DB. Orphaned prior public assets remain possible if cleanup fails. |
| Upload validation | `strus-backend/src/core/middleware/upload-avatar.middleware.ts:12–58` (2 MB, JPEG/PNG/WEBP, magic-byte check); route `strus-backend/src/modules/users/routes/avatar.routes.ts:14–26`. |

Status:
- Public URL/public ID behavior and frontend rendering: `REQUIRES PRODUCT DECISION`.
- Any future conversion of existing avatar objects to authenticated delivery: `REQUIRES INFRASTRUCTURE ACCESS`.

### 2. Project assets

| Item | Evidence |
|---|---|
| Schema | `strus-backend/prisma/schema.prisma:1187–1209` — `ProjectAssetFile.publicId` (`public_id`) and `url` (Text, NOT NULL). Created in `strus-backend/prisma/migrations/20261126234000_add_missing_domain_schema/migration.sql:308–321`. |
| New upload | `strus-backend/src/modules/execution/services/project-asset.service.ts:157–175` — folder `strus/projects/assets/authenticated`, `publicId: randomUUID()`, `type: "authenticated"`, resource type from MIME. |
| New DB row | `strus-backend/src/modules/execution/utils/asset-workflow.ts:169–195` — `buildAssetFilePersistenceData` returns both `publicId` and `url: upload.url`; `project-asset.service.ts:96–102` persists it. Append path uses the same builder (`asset-workflow.ts`, `project-asset.service.ts:442–455`). |
| Legacy marker | `strus-backend/src/modules/execution/utils/asset-workflow.ts:12–13`, `198–212` — only public ID prefix distinguishes legacy public (`strus/projects/assets/...`) from new authenticated (`.../authenticated/...`). |
| Access endpoint | Route `strus-backend/src/modules/execution/routes/execution.routes.ts:74–78` (`authenticate`), controller `src/modules/execution/controllers/project-asset.controller.ts:116–132`, service `project-asset.service.ts:398–435`. |
| Authorization before URL | `project-asset.service.ts:229–301` — UUID validation, `ExecutionPermissionService.ensureExecutionAccess`, project existence, non-deleted check, project-creator bypass or agreement-participant + `ProjectAssetVisibility` check. |
| Legacy fallback in URL issuance | `project-asset.service.ts:424–432` — `getAssetDeliveryMode(file.publicId) === "authenticated" ? "authenticated" : "upload"`. Legacy public objects get an auth-token URL with `type: upload`; the original permanent URL is already public. |
| Mapper | `strus-backend/src/modules/execution/mappers/project-asset.mapper.ts:70–92` — exposes `deliveryMode` derived from public ID but omits `url`/`publicId`. |
| Frontend | `strus-frontend/src/features/execution/components/ProjectAssetDetailDialog.tsx:36–63` shows `deliveryMode === 'public'` as "legacy public resource"; `ProjectAssetsPanel.tsx:87–105` calls the access endpoint and opens via `openSafeUrl`; `src/lib/security/safe-url.ts:9–41` permits only plain HTTPS. |
| Soft delete | `strus-backend/src/modules/execution/services/project-asset.service.ts` delete path soft-deletes only (documented in `.planning/research/part4-asset-audit.md:130–149`); Cloudinary objects are retained. |
| Tests | `strus-backend/tests/project-asset-workflow.test.ts:521–637` asserts new folder/UUID/authenticated type, 300 TTL, route order, legacy prefix behavior, and mapper omission. |

Status:
- New upload/authorized-access implementation: `FIXED BUT NOT RUNTIME VERIFIED`.
- Legacy public rows and prefix-based fallback: `NOT FIXED`.
- Provider-side conversion of legacy objects: `REQUIRES INFRASTRUCTURE ACCESS`.
- Retention of soft-deleted Cloudinary objects: `REQUIRES PRODUCT DECISION`.

### 3. Submission attachments

| Item | Evidence |
|---|---|
| Schema | `strus-backend/prisma/schema.prisma:1279–1305` — `SubmissionAttachment.publicId`, `url` (Text, NOT NULL). Migration `20261126234000_add_missing_domain_schema/migration.sql:352–366`. |
| New upload | `strus-backend/src/modules/execution/services/submission.service.ts:57–98` — folder `strus/submissions/authenticated` (defined `src/modules/execution/utils/submission-workflow.ts:10–11`), `publicId: randomUUID()`, `type: "authenticated"`. |
| New DB row | `submission.service.ts:418–457` — persists `publicId` and `url: upload.url`; mapper `src/modules/execution/mappers/submission.mapper.ts:20–72` and pending-review projection (`:161–189`) omit both. |
| Legacy marker | `strus-backend/src/modules/execution/utils/submission-workflow.ts:133–140` — prefix-based fallback; anything outside the authenticated folder is `upload`. |
| Access endpoint | Route `strus-backend/src/modules/execution/routes/submission.routes.ts:33–37` (`authenticate`), controller `src/modules/execution/controllers/submission.controller.ts:174–188`, service `submission.service.ts:728–759`. |
| Authorization before URL | `submission.service.ts:595–632` — `SubmissionRepository.findById`, `ExecutionPermissionService.getExecutionViewerScope`, `canReadMilestone` against milestone participant. |
| Legacy fallback in URL issuance | `submission.service.ts:752–759` passes `getSubmissionAttachmentDeliveryMode(attachment.publicId)` to `createSignedAccessUrl`. |
| Frontend | `strus-frontend/src/features/execution/components/MilestoneDeliveryPanel.tsx:156–173` calls the endpoint and opens via `openSafeUrl`. |
| Tests | `strus-backend/tests/submission-workflow.test.ts:332–345` asserts authenticated prefix vs legacy prefix; `tests/part5-regressions.test.ts:139–188` asserts mappers never expose permanent URL/public ID. |

Status:
- New upload/authorized-access implementation: `FIXED BUT NOT RUNTIME VERIFIED`.
- Legacy public rows and prefix-based fallback: `NOT FIXED`.
- Provider-side conversion of legacy objects: `REQUIRES INFRASTRUCTURE ACCESS`.

### 4. Workspace communication attachments

| Item | Evidence |
|---|---|
| Schema | `strus-backend/prisma/schema.prisma:1438–1464` — `MessageAttachment.publicId`, `url` (Text, NOT NULL). Migration `20261126234000_add_missing_domain_schema/migration.sql:429–443`. `Conversation` has both `workspaceId` and `projectId` (`:383–396`; schema model also has both). |
| New upload | `strus-backend/src/modules/communication/services/message-attachment.service.ts:90–135` — folder `strus/workspace-chat`, `publicId` = UUID + extension removed (`111–115`), `type: "authenticated"`, and `url: ""` (`:131`), `deliveryType: "authenticated"` (`:133`). |
| New DB row | `strus-backend/src/modules/communication/services/message.service.ts:113–175` persists `attachment.url` (`""` for new rows). |
| Workspace-only rule | `strus-backend/src/modules/communication/utils/message-attachment-policy.ts:34–41`; enforced before upload at `message.service.ts:77–87` — attachments rejected for conversations with `projectId`. |
| Access endpoint | Route `strus-backend/src/modules/communication/routes/conversation.routes.ts:84–89` (`authenticate` + read rate limit), controller `src/modules/communication/controllers/message.controller.ts:155–178`, service `message.service.ts:629–667`. |
| Authorization before URL | `strus-backend/src/modules/communication/repositories/message.repository.ts:374–408` — `findAttachmentForDelivery` requires matching attachment/message, `deletedAt: null`, and conversation participant for `userId`. |
| Legacy fallback | `message.service.ts:648–661` — `resolveMessageAttachmentDeliveryType(attachment.url)` returns `upload` for any `http(s)` URL, and the endpoint returns `attachment.url` verbatim at `:653–655` while still reporting `expiresIn: 300` at `:663–666`. |
| Mapper/frontend | `strus-backend/src/modules/communication/mappers/message.mapper.ts:4–32`, `97–100` omits `url`. `strus-frontend/src/features/communication/types/communication.types.ts:33–43` still types a legacy `url`; `MessageAttachmentItem.tsx:80–94` prefers `attachment.url` when it is a safe HTTPS URL and skips the signed endpoint. `MessageItem.tsx:24`, `499` renders the item. |
| Tests | `strus-backend/tests/communication-remediation.test.ts:301–343` asserts the legacy URL heuristic and mapper omission; URL resolution authorization is covered by repository wiring, not a live HTTP test. |

Status:
- New authenticated uploads and participant-authorized lookup: `FIXED BUT NOT RUNTIME VERIFIED`.
- Legacy `http(s)` rows returned verbatim by the URL endpoint: `NOT FIXED`.
- Provider-side conversion of legacy objects: `REQUIRES INFRASTRUCTURE ACCESS`.

### 5. Project communication attachments

| Item | Evidence |
|---|---|
| Same storage/model as workspace chat | `MessageAttachment` table (`prisma/schema.prisma:1438–1464`); `Conversation.projectId` (`prisma/migrations/20261126234000_add_missing_domain_schema/migration.sql:383–396`). |
| New writes | Blocked before upload: `strus-backend/src/modules/communication/services/message.service.ts:77–87` via `areAttachmentsAllowedForConversation` (`message-attachment-policy.ts:34–41`). |
| Legacy rows | No migration or code filters legacy `MessageAttachment` rows by conversation type. `MessageRepository.findAttachmentForDelivery` (`message.repository.ts:378–407`) checks only message/conversation participation and non-deleted message; a legacy attachment on a project conversation is still deliverable through the same URL endpoint. |
| Permanent-public path | Same as workspace chat: `message.service.ts:648–666` returns legacy `url` directly with `expiresIn: 300`. |
| Frontend | `MessageAttachmentItem.tsx:80–94` can use a legacy URL if one ever appears in a message payload; current message mapper omits it (`message.mapper.ts:18–32`). |

Status:
- New-write prohibition: `FIXED BUT NOT RUNTIME VERIFIED`.
- Legacy project-conversation attachment policy and access semantics: `REQUIRES PRODUCT DECISION`.
- Provider-side conversion of any such legacy objects: `REQUIRES INFRASTRUCTURE ACCESS`.

### 6. Agreement-related files

| Item | Evidence |
|---|---|
| No dedicated file entity | `strus-backend/prisma/schema.prisma:903–971` — `Agreement`, `AgreementParticipant`, `AgreementAudit` contain no URL, public ID, attachment, document, or file field. Repo-wide schema search finds only the four URL/public-ID fields already listed (avatars, project asset files, submission attachments, message attachments). |
| Agreement-scoped access to files | `strus-backend/prisma/schema.prisma:1212–1223` — `ProjectAssetVisibility.agreementParticipantId` links project assets to agreement participants; enforced at `project-asset.service.ts:265–298`. |
| Agreement UI avatar exposure | `strus-frontend/src/features/agreement/components/ParticipantCard.tsx:109–110`, `InviteProfessionalModal.tsx:196`, `381`, `AgreementAuditTimeline.tsx:291` render profile `avatarUrl`, which is a permanent public Cloudinary URL. |
| Audit metadata | `AgreementAudit.metadata` is JSON (`prisma/schema.prisma:955–970`); no evidence of Cloudinary URL storage there in the audited source. |

Status:
- Agreement-scoped project assets inherit the project-asset statuses above; no agreement-specific file migration is currently definable: `REQUIRES PRODUCT DECISION`.
- Agreement UI avatar rendering follows the avatar decision: `REQUIRES PRODUCT DECISION`.

## Database records that can still permit permanent public access

| Table / column | Rows at risk | Why permanent access remains |
|---|---|---|
| `user_profiles.avatar_url` + `avatar_public_id` (`schema.prisma:562–564`) | Every row with non-null `avatar_url`. | Upload omits `type` (`avatar.service.ts:51–60`), so Cloudinary object is public `upload`; `avatarUrl` is returned by `ProfileMapper` and used directly as `img src`. Public ID is deterministic (`userId`). |
| `project_asset_files.url` + `public_id` (`schema.prisma:1192–1194`) | Legacy rows whose `public_id` does not start `strus/projects/assets/authenticated/`; all rows still store a permanent `url` string. | Legacy objects are public; fallback maps them to `type: upload` (`asset-workflow.ts:204–212`, `project-asset.service.ts:424–432`). Soft delete does not remove Cloudinary objects. |
| `submission_attachments.url` + `public_id` (`schema.prisma:1284–1286`) | Legacy rows outside `strus/submissions/authenticated/`; all rows still store a permanent `url` string. | Fallback maps them to `type: upload` (`submission-workflow.ts:133–140`, `submission.service.ts:752–759`). |
| `message_attachments.url` + `public_id` (`schema.prisma:1443–1445`) | Any row with non-empty `http(s)` `url`, in workspace or project conversations. | `resolveMessageAttachmentDeliveryType` returns `upload` and `getMessageAttachmentUrl` returns the stored URL verbatim (`message-attachment-policy.ts:47–52`, `message.service.ts:648–666`). |
| Redis/project asset caches | Cached project asset payloads keyed by project/participant (`asset-workflow.ts:214–221`, `project-asset.service.ts:139–140`) | They currently omit permanent URLs via the mapper, but any pre-remediation cached payload or future mapper regression can reintroduce them. Invalidate caches during migration. |

Important distinction: for new project assets, submissions, and workspace attachments, the `url` string in the database is the permanent Cloudinary `secure_url` returned by `CloudinaryService.upload` (`cloudinary.service.ts:75–85`), but the Cloudinary object itself was created with `type: "authenticated"`, so that string alone is not a working public fetch URL. For avatars and legacy rows, the string is a working permanent public URL.

## Migration plan (order matters)

### A. Authorization prerequisites before any provider conversion

1. **Project assets**: keep `authenticate` on `GET /projects/:projectId/assets/:assetId/files/:fileId/access-url` (`execution.routes.ts:74–78`) and the `getAuthorizedAsset` chain (`project-asset.service.ts:229–301`): execution access, non-deleted asset, creator or agreement participant with explicit `ProjectAssetVisibility` match. Do not issue URLs from list/detail payloads.
2. **Submissions**: keep `authenticate` on `GET /submissions/:submissionId/attachments/:attachmentId` (`submission.routes.ts:33–37`) and the `getSubmission` scope check (`submission.service.ts:595–632`). Verify the signed endpoint issues `type: authenticated` only after this check.
3. **Workspace/project messages**: keep `authenticate` and participant lookup (`conversation.routes.ts:84–89`, `message.repository.ts:378–408`). Define explicitly whether project-conversation legacy attachments should remain readable; do not assume workspace policy applies.
4. **Agreements**: retain `ProjectAssetVisibility` as the authorization source for agreement-scoped files. If signed agreement documents are a product requirement, add a first-class model and endpoint rather than overloading project assets.
5. **Avatars**: decide who may view an avatar after conversion (public profile/search, workspace members, agreement participants, unauthenticated users). All avatar render sites listed above need a signed-URL fetch path if avatars become authenticated.

### B. Signed URL TTL policy

- Keep `PROJECT_ASSET_SIGNED_URL_TTL_SECONDS = 300` (`cloudinary-access.ts:9`) for all backend-mediated file access; the same constant is currently returned for assets (`project-asset.service.ts:433–434`), submissions (`submission.service.ts:752–759` returns the helper's signed URL without an explicit TTL field), and messages (`message.service.ts:663–666`).
- Do not rely on `expires_at`; require `auth_token.duration` (`cloudinary-access.ts:20–30`, `40–57`) and verify `__cld_token__ exp` in generated URLs (`tests/cloudinary-access.test.ts:34–72`).
- Ensure `CLOUDINARY_AUTH_TOKEN_KEY` is configured in every environment before fallback removal; missing key currently throws 500 (`cloudinary.service.ts:119–128`).
- Treat `expiresIn`/`expiresInSeconds` as advisory only; frontend has retry-on-failure, not proactive renewal (`MessageAttachmentItem.tsx:67–88`, `124–133`). Any UX change should re-request a fresh URL on 403/expiry.

### C. Fallback removal order

1. **Add explicit delivery state first.** Add a nullable/backfilled `delivery_type` (or equivalent) to the four file tables, derived from the current public-ID/URL heuristics only as a one-time backfill. Record `resource_type` too, so URL issuance no longer re-derives it from MIME type (`cloudinary.service.ts:130–135`). Backfill only after a read-only DB inventory classifies rows by the existing markers.
2. **Stop returning direct legacy URLs.** Change `getMessageAttachmentUrl` to always call `CloudinaryService.createSignedAccessUrl` using the persisted delivery type (`message.service.ts:648–666`). Keep participant authorization unchanged. Verify both legacy and new rows before proceeding.
3. **Remove heuristic fallbacks in URL issuance.** Replace `getAssetDeliveryMode(publicId)` at `project-asset.service.ts:424–432`, `getSubmissionAttachmentDeliveryMode(publicId)` at `submission.service.ts:752–759`, and `resolveMessageAttachmentDeliveryType(url)` at `message.service.ts:648–651` with the persisted field. Keep the pure helpers only for backfill/audit, not runtime delivery.
4. **Remove frontend direct-URL path.** After step 2, delete `directUrl` preference in `MessageAttachmentItem.tsx:80–94` so every attachment goes through the authorized endpoint. Keep `isSafeHttpsUrl` validation for the returned signed URL (`safe-url.ts:9–41`).
5. **Convert provider objects.** For each legacy public object, create an authenticated copy with a server-generated public ID in a dedicated folder, verify signed access, update DB `public_id`/`delivery_type`, then delete the original public object via `CloudinaryService.delete(publicId, resourceType, "upload")` (`cloudinary.service.ts:94–105`). This is `REQUIRES INFRASTRUCTURE ACCESS`; no live calls were made in this audit.
6. **Scrub permanent URL strings.** Only after step 5 succeeds for a row, clear or replace `ProjectAssetFile.url`, `SubmissionAttachment.url`, and `MessageAttachment.url` (`schema.prisma:1194`, `1286`, `1445`). New writes should set these to empty/sentinel values like the workspace-chat path already does (`message-attachment.service.ts:124–134`). Do not scrub first: that would remove the only recovery path while objects are still public.
7. **Handle soft-deleted project assets.** Decide retention, then delete Cloudinary objects for soft-deleted rows before clearing their URLs. Current delete path retains objects (`.planning/research/part4-asset-audit.md:130–149`).
8. **Avatars last.** Converting avatars changes every public profile/search/agreement render site. Add an authorized signed-avatar endpoint, update all `img src` sites listed in the avatar section, migrate objects, then clear `avatar_url`. Until a product owner approves the UX, leave avatars public: `REQUIRES PRODUCT DECISION`.
9. **Remove deprecated columns/helpers only after rollout.** Once all rows are authenticated and verified, drop or tighten the `url` columns and delete `getAssetDeliveryMode`/`getSubmissionAttachmentDeliveryMode`/`resolveMessageAttachmentDeliveryType` fallbacks from runtime code. Preserve a documented export/audit record of the pre-migration markers.

### D. Verification steps

- **Static/source gates**: re-run the existing assertions in `tests/cloudinary-access.test.ts`, `tests/project-asset-workflow.test.ts:521–637`, `tests/submission-workflow.test.ts:332–345`, `tests/communication-remediation.test.ts:301–343`, and `tests/part5-regressions.test.ts:139–188`; add assertions that no runtime path returns `attachment.url` verbatim and that mappers still omit `url`/`publicId`.
- **DB inventory (read-only)**: count rows by table and legacy marker before and after each batch; confirm no row remains with both a public Cloudinary object and an empty delivery state.
- **Signed URL inspection**: parse `__cld_token__` and assert `exp - now ≈ 300`; assert `type` matches the persisted state; assert `sign_url` present. No live Cloudinary call is needed to inspect locally generated URLs.
- **Positive/negative HTTP tests**: for each endpoint, positive principal gets 200; outsider gets 404/403; anonymous gets 401; `x-user-id` spoofing does not widen scope. Reuse the two-account pattern in `.planning/remediation/SECURITY_REPORT.md:127–143`.
- **Legacy-specific test**: before provider conversion, a legacy row must be reachable only through the authorized signed endpoint, not returned as a stored permanent URL. After provider conversion, fetching the old permanent URL must fail while the signed URL succeeds.
- **Cache verification**: invalidate project asset and message caches during migration; confirm no cached payload contains `secure_url`, `res.cloudinary.com`, `publicId`, or a raw `url` field.
- **Frontend check**: use `openSafeUrl`/`isSafeHttpsUrl` only on endpoint-returned URLs; confirm no `img`/`iframe` uses a stored permanent URL after avatar/legacy migration.
- **Soft-delete check**: after deletion, a signed URL request for a soft-deleted project asset must fail authorization, and the provider object must be deleted per retention policy.
- **Provider rehearsal**: backup/copy, batch conversion, rollback, and `_prisma_migrations` reconciliation require production/provider access; none was performed here.

## Baseline reconciliation

- `.planning/remediation/SECURITY_REPORT.md:85–88` correctly describes 300-second auth-token delivery, DB authorization before URL issuance, and server-generated UUIDs for new uploads.
- `.planning/remediation/SECURITY_REPORT.md:88` needs qualification: new project/submission DB rows still store the permanent Cloudinary `secure_url`; only API responses omit it (`project-asset.mapper.ts:82–92`, `submission.mapper.ts:50–72`).
- `.planning/remediation/SECURITY_REPORT.md:106–108` remains accurate: signed delivery is not runtime-verified here; public avatars and legacy rows are a policy decision; provider migration requires infrastructure access.

## Audit constraints

Read-only. No live Cloudinary API, no database mutation, no migration, no credential revocation, no deletion, and no application-code modification. All statuses above reflect source evidence and existing tests only.
