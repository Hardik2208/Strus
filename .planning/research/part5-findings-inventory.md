# Execution Module — Part 5 Findings Inventory

Date: 2026-11-28

Scope: final integration hardening audit of the existing, uncommitted Execution
Module Parts 1–4 implementation. Backend code and schema were treated as
authoritative. No commit, staging, migration, deployment, or live data write was
performed.

Classification values: `FIXED`, `PARTIAL`, `OPEN`, `NOT REPRODUCIBLE`,
`REQUIRES PRODUCT DECISION`.

## Consolidated classification

| # | Finding | Final classification | Evidence / resolution |
|---|---|---|---|
| 1 | Duplicate execution route registration | **NOT REPRODUCIBLE** | Single execution router mount in `app.ts:53` and one extension POST in `execution.routes.ts:45-49`. |
| 2 | BigInt serialization in API responses | **FIXED** | Normal submission/asset mappers already convert `size`; Part 5 adds a projected pending-review mapper that converts `BigInt` with `Number(...)` and omits `url`/`publicId`. |
| 3 | Runtime DTO validation for execution-plan POST/PATCH | **FIXED** | `milestone.controller.ts` now calls `createExecutionPlanSchema.parse(req.body)` for both mutations; Zod errors already map to `400 VALIDATION_ERROR`. |
| 4 | `MILESTONE_UPDATED` durable event missing | **NOT REPRODUCIBLE** | Only an audit enum value exists; no notification type, publisher, factory, or write site exists. No event was invented. |
| 5 | Plan replacement violates `@@unique([agreementParticipantId, order])` for soft-deleted rows | **OPEN / REQUIRES MIGRATION APPROVAL** | `schema.prisma:1026`; replace flow soft-deletes then reuses participant/order. Code-only fixes would either drop history or change business meaning. Needs a partial unique index migration. Not applied. |
| 6 | Manual `ACTIVE → COMPLETED` bypasses milestone-completion guard | **FIXED** | `ProjectService.updateStatus` now calls `ExecutionRepository.hasIncompleteMilestones(tx, projectId)` before allowing completion, using the same rule as approval paths. |
| 7 | Approval/auto-approval does not publish `PROJECT_COMPLETED` | **FIXED** | Manual controller and auto-approval service now publish the existing event when they flip the project to `COMPLETED`. |
| 8 | Approval path bypasses project audit/conversation completion on automatic completion | **OPEN** | Direct `ProjectRepository.updateStatus` still avoids `ProjectService.updateStatus`; routing through it is a larger lifecycle change requiring approval. |
| 9 | Auto-approval durable milestone events missing | **FIXED** | `autoApprove` now publishes `MILESTONE_COMPLETED` and, when applicable, `MILESTONE_STARTED` after commit. |
| 10 | Auto-approval audit actor identity | **REQUIRES PRODUCT DECISION** | Audits still attribute the action to `submittedBy.id` with `autoApproved: true`; no system-actor convention exists. Publication uses the project creator as the client recipient, not as a fabricated audit actor. |
| 11 | Legacy public Cloudinary resources remain accessible | **OPEN / REQUIRES PRODUCT DECISION** | Old `upload`-type resources and previously leaked URLs cannot be revoked by code alone. Migration requires Cloudinary rename/re-upload plus schema/backfill approval. Not executed. |
| 12 | New asset uploads authenticated and signed URLs authorized | **FIXED** | Verified authenticated folder/type, omitted permanent URL fields, viewer/visibility checks, and file-to-asset ownership checks. |
| 13 | Soft-deleted assets / previously issued signed URLs | **PARTIAL** | API denies deleted assets; a signed URL can remain valid for its 300-second TTL and legacy permanent URLs remain valid. Soft-delete retention is intentional. |
| 14 | Asset delivery mode inferred from public-ID prefix | **PARTIAL** | Works for current data but brittle; explicit storage-mode column needs approved migration. |
| 15 | Deleted Cloudinary cleanup failure can mask upload errors | **PARTIAL** | Confirmed low-severity behavior in `cleanupUploads`; not changed because failure policy is outside current scope. |
| 16 | Cloudinary upload rejects with `undefined` when no result | **FIXED** | `cloudinary.service.ts` now rejects with a concrete `Error`. |
| 17 | Signed URL TTL hardcoded in core storage helper | **PARTIAL** | Still `5 * 60` instead of the module constant; importing module constants into core would cross a module boundary, so it is documented rather than changed. |
| 18 | Pending-review cache key is not user-scoped | **NOT REPRODUCIBLE (latent)** | Current read path bypasses the cache and filters by `project.createdById`; key is only invalidated. Must be fixed if cache-aside reads are ever enabled. |
| 19 | Submission history / pending reviews / audit pagination | **PARTIAL / REQUIRES PRODUCT DECISION** | Endpoints accept no pagination parameters and return full arrays. Docs now state this. Implementing pagination is a new API contract. |
| 20 | Approval commentary persistence | **REQUIRES PRODUCT DECISION** | DTO/frontend treat reviewer `content` as optional; no schema, mapper, audit, or event field requires retention. Not invented. |
| 21 | Revision-limit terminal behavior | **REQUIRES PRODUCT DECISION** | Backend returns `409 REVISION_LIMIT_REACHED` without setting a terminal milestone status. Part 5 preserves that rule. |
| 22 | `REVISION_ALREADY_REQUESTED` used as a 500 error code | **FIXED** | Changed to `INTERNAL_SERVER_ERROR`. |
| 23 | Concurrent duplicate active-submission race | **OPEN** | Latest-submission check occurs before the transaction; requires a locking/serializable strategy or mapping a unique violation to the existing 409. No rule invented. |
| 24 | Attachment MIME validation trusts multipart MIME and allows `application/octet-stream` | **REQUIRES PRODUCT DECISION** | Allowlist and size/count/duplicate checks are present; stricter MIME sniffing changes accepted file types. |
| 25 | Workspace owner/admin asset visibility asymmetry | **REQUIRES PRODUCT DECISION** | Backend execution viewer scope grants full view; asset service only special-cases creator or participant visibility. Existing fail-closed asymmetry preserved. |
| 26 | Asset visibility update endpoint/control | **REQUIRES PRODUCT DECISION** | No backend route exists; visibility remains fixed at creation by documented design. |
| 27 | Frontend hardcoded IDs / mock data / direct Cloudinary URLs | **NOT REPRODUCIBLE** | No production execution path contains hardcoded IDs, budgets, mock data, or permanent Cloudinary URLs. All downloads use signed URL endpoints. |
| 28 | Frontend query-key invalidation gaps | **FIXED** | Added `executionKeys.revisionsAll()` to project-level invalidation; mutation hooks now cover plan, submissions, revisions, extensions, assets, and audits. |
| 29 | Frontend plan gates did not include backend `DRAFT` status | **FIXED** | `canManagePlan` and create-mode gating now require `project.status === 'DRAFT'`. |
| 30 | Participant/revision query error and loading states ignored | **FIXED** | Participant errors are surfaced in `ProjectExecutionTab` and builder; revision loading/error and retry are surfaced in `SubmissionHistory`. |
| 31 | Create-mode Cancel button was a no-op | **FIXED** | `onCancel` is optional and omitted in create mode, so no dead control is rendered. |
| 32 | `ExecutionPlanViewer.canManagePlan` hidden fallback | **FIXED** | Prop is required with no creator fallback. |
| 33 | `getExecutionPlan` swallowed every 404 as an empty plan | **FIXED** | Broad 404 catch removed; no-plan state is returned as `[]` by the backend, while authorization/project errors surface normally. |
| 34 | Review buttons ignored milestone-status prerequisite | **FIXED** | `SubmissionHistory` requires milestone status `SUBMITTED` as well as a submit-able submission. |
| 35 | Frontend workspace OWNER/ADMIN execution-view role mismatch | **REQUIRES PRODUCT DECISION** | Backend viewer scope allows owner/admin full view; UI derives access from creator/participant data. Exposing owner/admin controls requires an explicit role contract. |
| 36 | Backend plan mutation authorization broader than UI | **OPEN** | Backend uses execution access, while UI restricts plan management to creator. Docs now state actual backend behavior and the narrower UI behavior; changing backend policy is a business decision. |
| 37 | Computed deadline fields missing from plan responses | **FIXED** | `MilestoneController` now uses `MilestoneMapper`, which computes `effectiveTotalDays`/`effectiveDeadline` and preserves ordered spec arrays. |
| 38 | Submission `timing` persisted but omitted from responses | **FIXED** | `SubmissionMapper.toResponse` now returns the persisted timing. |
| 39 | Cache invalidation after review mutations did not refresh project lists | **FIXED** | Approval, revision, and auto-approval now call `ProjectCache.syncProject(projectId)` after commit. |
| 40 | Post-commit cache failures are logged and swallowed | **PARTIAL** | `invalidateAfterCommit` still has no retry/versioned keys; stale data can persist until TTL. |
| 41 | Post-commit event-enqueue failure returns error after committed write | **OPEN** | No durable outbox exists; adding one is an architectural/product decision. |
| 42 | Event job dedupe deterministic but no durable outbox | **PARTIAL** | Existing one-shot job IDs remain; DB/event atomicity is not achieved. |
| 43 | Stale `verify-phase2-assets.ts` verification harness | **OPEN (non-production)** | Still asserts removed `url`/`publicId` fields and deletes with default type. Not wired into package scripts; not run. |
| 44 | Stale API docs for execution routes, payloads, response envelopes, pending reviews, error codes, pagination | **FIXED** | `docs/API/execution.md` and `docs/API/event.md` now contain an authoritative route table and corrected contracts; `docs/API/project.md` pagination remains correct for the separate project-audit route. |
| 45 | Plan replace transactional integrity / history retention | **FIXED** | Verified create/update/delete wrap all writes in one transaction, historical rows remain soft-deleted, and normal reads exclude them. Unique-index conflict remains item 5. |
| 46 | Frontend/backend route parity | **FIXED for consumed routes** | All 19 frontend-called execution routes match backend routes/methods. Two backend-only routes exist: submission detail and workspace pending reviews. |

## Product-decision gates (do not implement without approval)

1. Partial unique index migration for active milestone orders.
2. Legacy Cloudinary migration/backfill and public-URL revocation strategy.
3. Pagination contract for submission history, pending reviews, and execution audits.
4. Approval-commentary persistence schema and event contract.
5. Terminal milestone state when revision limit is reached.
6. Workspace owner/admin asset visibility and frontend execution-view roles.
7. Asset visibility update endpoint/UI.
8. System actor for auto-approval audits.
9. Durable outbox/retry strategy for cache and event operations.
10. Concurrent duplicate-submission conflict strategy and stricter MIME policy.

## Verification status

Automated checks are limited to typechecking, linting, builds, and pure/static
tests. There is no isolated test database, Redis instance, or Cloudinary test
harness in this repository, and the configured services are development
instances. DB/Redis-backed and live Cloudinary behavior remains **UNVERIFIED**
by automated tests and is delegated to the manual E2E plan.
