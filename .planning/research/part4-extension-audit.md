# Part 4 Milestone-Extension Audit

**Analysis Date:** 2026-11-28
**Scope:** `strus-backend/src/modules/execution/`, Prisma schema/generated client, project/agreement permission helpers.
**Method:** Mandatory `graphify query` run first; then targeted `graphify explain` and reads of located lines only. No application code modified.

---

## 1. Grant path: route, controller, DTO, service, repository

**CONFIRMED — route**
`strus-backend/src/modules/execution/routes/execution.routes.ts:45-49`

```ts
router.post(
  "/projects/:projectId/milestone-extensions",
  authenticate,
  MilestoneExtensionController.create
);
```

`POST /execution/projects/:projectId/milestone-extensions` (mounted via `strus-backend/src/modules/execution/routes/index.ts:8`).

**CONFIRMED — duplicate registration**
`strus-backend/src/modules/execution/routes/submission.routes.ts:47-51` registers the *same* POST path with the *same* controller. Both routers are mounted (`routes/index.ts:8-9`). Runtime effect UNVERIFIED (same handler, Express first match wins), but it is redundant and should be removed from one file.

**CONFIRMED — controller**
`strus-backend/src/modules/execution/controllers/milestone-extension.controller.ts:18-67`

```ts
const { projectId } = req.params;
const userId = req.user.id;
const result = await prisma.$transaction((tx) =>
  MilestoneExtensionService.create(tx, projectId, userId, req.body)
);
await ExecutionPublisher.publishExtensionGranted({ ... });
res.status(201).json({ success: true, message: "Milestone extension granted successfully.", data: result.extension });
```

**CONFIRMED — DTO / payload**
`strus-backend/src/modules/execution/dtos/create-milestone-extension.dto.ts:3-18`

```ts
export const createMilestoneExtensionSchema = z.object({
  milestoneId: z.uuid(),
  daysAdded: z.coerce.number().int().positive(),
  reason: z.string().trim().min(10).max(5000),
});
```

Payload fields: URL `projectId`; body `milestoneId`, `daysAdded`, `reason`. Frontend sender matches at `strus-frontend/src/features/execution/api/execution.service.ts:152-161` (`{ milestoneId, daysAdded, reason }`).

**CONFIRMED — Zod is NOT parsed at runtime.** The only two references to `createMilestoneExtensionSchema` are its declaration and its `z.infer` type (`create-milestone-extension.dto.ts:3,22`). The route has only `authenticate`; the controller passes raw `req.body` to the service. Runtime checks are the domain validators in §2/§3, which run *after* the permission check. Consequence: a non-string `reason` reaches `reason.trim()` (`validators/milestone-extension.validator.ts:23`) and throws `TypeError` (500), not `INVALID_EXTENSION_REASON`.

**CONFIRMED — service / repository**
- Service: `strus-backend/src/modules/execution/services/milestone-extension.service.ts:26-156`.
- Extension insert: `strus-backend/src/modules/execution/repositories/milestone-extension.repository.ts:10-17` (`tx.milestoneExtension.create`).
- Milestone update: `strus-backend/src/modules/execution/repositories/execution.repository.ts:180-202`.

---

## 2. Authorization rule (exact guard)

**CONFIRMED — client-only guard**
`strus-backend/src/modules/execution/services/milestone-extension.service.ts:32-46`

```ts
const project = await ExecutionPermissionService.ensureExecutionAccess(projectId, userId);

// BR-058: only the project client may approve a deadline extension.
// Broad execution access (owner/admin) must not bypass this rule.
if (!isProjectClient(project.createdById, userId)) {
  throw new AppError(
    "Only the project client can approve a deadline extension.",
    403,
    ErrorCode.INSUFFICIENT_PERMISSIONS
  );
}
```

`strus-backend/src/modules/execution/utils/execution-access.ts:12-17`

```ts
export function isProjectClient(projectCreatedById: string, userId: string): boolean {
  return projectCreatedById === userId;
}
```

**Effective grant rule:** only the user whose id equals `project.createdById` (the project client/creator). Broad execution access is deliberately insufficient.

**CONFIRMED — workspace roles / assigned professional**
`strus-backend/src/modules/execution/services/execution-permission.service.ts:126-155` gives `canViewAll` to the client, to workspace `OWNER`/`ADMIN`, and (`:157-181`) to any agreement participant. All of those pass `ensureExecutionAccess` (`:185-196`) but then fail the client-only guard above. Workspace owner/admin and assigned professional **cannot** grant.

**CONFIRMED — project/milestone state eligibility**
There is **no** project-status or milestone-status guard in `MilestoneExtensionService.create`. `ensureProjectExists` only rejects a missing project (`project/services/project-permission.service.ts:252-268`); `findMilestoneById` only filters `deletedAt: null` (`execution/repositories/execution.repository.ts:168-178`); the service additionally checks `milestone.projectId === projectId` (`milestone-extension.service.ts:70-76`). Eligible: any existing project + any non-soft-deleted milestone belonging to it, regardless of status.

---

## 3. Model fields, immutability, deadline arithmetic

**CONFIRMED — `MilestoneExtension` fields**
`strus-backend/prisma/schema.prisma:1034-1053`

```prisma
model MilestoneExtension {
  id String @id @default(uuid()) @db.Uuid
  milestoneId String @map("milestone_id") @db.Uuid
  daysAdded Int @map("days_added")
  reason String? @db.Text
  approvedById String @map("approved_by_id") @db.Uuid
  createdAt DateTime @default(now()) @map("created_at")
  milestone Milestone @relation(...)
  approvedBy User @relation(...)
  @@index([milestoneId])
  @@map("milestone_extensions")
}
```

Migration agrees: `strus-backend/prisma/migrations/20261126234000_add_missing_domain_schema/migration.sql:233-242` has no `status` and no `updated_at`. Generated model confirms no `status` (`src/generated/prisma/models/MilestoneExtension.ts:188-199`).

**Immutability:** no `updatedAt` column; repository exposes only `create` and reads (`milestone-extension.repository.ts:10-49`) — no `update`/`delete`. This is *convention-level* immutability, not DB-enforced. Service always writes a trimmed non-null `reason` (`milestone-extension.service.ts:90-105`).

**CONFIRMED — `Milestone.extensionDays` semantics**
`prisma/schema.prisma:977-979`: `allocatedDays Int` and `extensionDays Int @default(0)`. `extensionDays` is a cumulative delta added to the original allocation, not a replacement deadline.

`strus-backend/src/modules/execution/utils/milestone-deadline.util.ts:5-31`

```ts
static calculateDeadline(startedAt, allocatedDays, extensionDays): Date {
  return new Date(startedAt.getTime() + (allocatedDays + extensionDays) * this.MILLISECONDS_PER_DAY);
}
static isLate(submittedAt, startedAt, allocatedDays, extensionDays): boolean {
  return submittedAt > this.calculateDeadline(startedAt, allocatedDays, extensionDays);
}
```

`strus-backend/src/modules/execution/repositories/execution.repository.ts:186-201`

```ts
data: {
  extensionDays: { increment: daysAdded },
  updatedBy: { connect: { id: userId } },
},
```

**CONFIRMED — `allocatedDays` is untouched.** The update data contains only `extensionDays` and `updatedBy`. Multiple grants accumulate (`increment`), and effective deadline = `startedAt + (allocatedDays + sum(daysAdded))` days.

---

## 4. Extension history

**CONFIRMED — no history endpoint.** Repo-wide grep for `milestone-extensions` finds only the POST routes and the frontend `grantExtension`; no GET/list endpoint and no frontend history request.

**CONFIRMED — repository read methods exist but are incomplete/unused**
`strus-backend/src/modules/execution/repositories/milestone-extension.repository.ts:23-49`

```ts
static findByMilestone(milestoneId: string) {
  return prisma.milestoneExtension.findMany({
    where: { milestoneId }, orderBy: { createdAt: "desc" },
  });
}
static async findLatestApproved(milestoneId: string) {
  return prisma.milestoneExtension.findFirst({
    where: { milestoneId, status: "APPROVED" },
    orderBy: { createdAt: "desc" },
  });
}
```

- `findByMilestone` has **no callers** (grep: only its definition). It is not project-scoped.
- `findLatestApproved` filters `status`, but `MilestoneExtension` has **no `status` field** (§3). Compile/runtime impact UNVERIFIED without a build, but the filter is invalid against schema/generated types. It is called by `strus-backend/src/modules/negotiation/repositories/negotiation-helper.repository.ts:156-164`.

**Existing pattern to reuse:** `ExecutionAuditController.getByProject` (`controllers/execution-audit.controller.ts:11-28`) → `ExecutionAuditService.getProjectAudits` (`services/execution-audit.service.ts:6-18`, uses `ensureExecutionAccess`) → `ExecutionAuditRepository.findByProjectId` (`repositories/execution-audit.repository.ts:23-34`). Clone this controller/service/repository trio for extensions, using `findByMilestone` and adding a project-scope check.

**CONFIRMED — no backend extension mapper exists.** The controller returns raw Prisma records (`milestone-extension.controller.ts:59-67`). The closest mapper is `mappers/milestone.mapper.ts:4-50`, which exposes `allocatedDays` and `extensionDays` but not extensions. Frontend shape is declared at `strus-frontend/src/features/execution/types/execution.types.ts:206-214`:

```ts
{ id, milestoneId, daysAdded, reason, approvedById, createdAt, updatedAt? }
```

`updatedAt?` is stale — the schema has no `updatedAt`.

De facto alternative history: `GET /projects/:projectId/audits` includes `EXTENSION_GRANTED` records with metadata (`execution-audit.controller.ts:11-28`).

---

## 5. Cache files and invalidation timing

**CONFIRMED — invalidation is inside the transaction, before commit.** Controller opens `$transaction` (`milestone-extension.controller.ts:32-40`); service calls cache del at `milestone-extension.service.ts:140-146`:

```ts
await MilestoneCache.invalidateExecutionPlan(projectId);
await MilestoneCache.invalidateMilestone(dto.milestoneId);
```

Because these awaits are inside the transaction callback, they execute before `$transaction` resolves/commits. A rollback still clears cache; a concurrent reader can repopulate stale values between clear and commit and hold them for TTL.

**Keys cleared** (`strus-backend/src/modules/execution/cache/milestone.cache.ts:14-24,49-55,79-85`):
- `project:${projectId}:execution-plan`
- `milestone:${milestoneId}`

**CONFIRMED — missing**
- `strus-backend/src/modules/execution/cache/milestone-extension.cache.ts:9-65` defines `extensionKey`, `get`, `set`, `invalidate` but has **zero call sites** outside its own file (grep). Nothing invalidates `milestone-extension:<extensionId>` on grant, and no history cache exists yet.
- `ClientDashboardOverviewCache` is imported at `milestone.cache.ts:5` but never used there; it is invalidated elsewhere (`project/cache/project.cache.ts:154`). Whether dashboard overview shows deadline data is UNVERIFIED.
- No post-commit hook/invalidation boundary — smallest fix is to move the two cache calls out of the `$transaction` callback (controller after await, or service returning cache keys).

---

## 6. Audit record

**CONFIRMED — same transaction, append-only**
`strus-backend/src/modules/execution/services/milestone-extension.service.ts:108-138`

```ts
await ExecutionAuditRepository.create(tx, {
  project: { connect: { id: projectId } },
  actor: { connect: { id: userId } },
  milestone: { connect: { id: dto.milestoneId } },
  action: ExecutionAuditAction.EXTENSION_GRANTED,
  metadata: {
    daysAdded: dto.daysAdded,
    totalExtensionDays: updatedMilestone.extensionDays,
    reason: dto.reason.trim(),
  },
});
```

- Enum: `prisma/schema.prisma:167` (`EXTENSION_GRANTED`); generated `src/generated/prisma/enums.ts:195,328`.
- Writer: `repositories/execution-audit.repository.ts:10-17` — `tx.executionAudit.create`.
- Model (`prisma/schema.prisma:1055-1072`) has `createdAt` but no `updatedAt`; repository exposes only `create`/`findByProjectId`. Append-only at code level is CONFIRMED.

---

## 7. Submission timing

**CONFIRMED — computed from current `extensionDays`**
`strus-backend/src/modules/execution/services/submission.service.ts:332-342`

```ts
const deadline = MilestoneDeadlineUtil.calculateDeadline(
  startedAt, milestone.allocatedDays, milestone.extensionDays
);
const timing =
  submittedAt <= deadline ? SubmissionTiming.ON_TIME : SubmissionTiming.LATE;
```

Stored on create at `:374` (`timing`) with `submittedAt` (`:376`), and also written into audit metadata at `:474-477` (`timing`, `extensionDays`).

`MilestoneDeadlineUtil.isLate` (`utils/milestone-deadline.util.ts:17-31`) expresses the same rule but has **no callers**; submission uses the inline comparison instead.

**CONFIRMED — historical timing is stored and immutable.** `MilestoneSubmission.timing SubmissionTiming @default(ON_TIME)` (`prisma/schema.prisma:1235`). Repo-wide grep for `timing` in backend `src` finds only `submission.service.ts:339,374,474` (creation/audit) — no update path. Later extensions do not rewrite old submissions' `timing`.

---

## 8. Tests and pure helper seams

**CONFIRMED — zero extension tests.** Grep for `extension|Extension` in `strus-backend/tests/*.test.ts` returns no matches. Existing test files: `tests/submission-workflow.test.ts`, `tests/milestone-progression.test.ts`, `tests/security-regressions.test.ts`. Runner: `strus-backend/package.json:17` — `"test": "tsx --test tests/**/*.test.ts"` (Node test runner via tsx; no Postgres/Redis needed for pure tests).

**Pure seams available now (no DB/Redis):**
- `strus-backend/src/modules/execution/dtos/create-milestone-extension.dto.ts:3` — `createMilestoneExtensionSchema.safeParse`.
- `strus-backend/src/modules/execution/validators/milestone-extension.validator.ts:5,20` — `validateDays`, `validateReason` (throw `AppError` with `ErrorCode`).
- `strus-backend/src/modules/execution/utils/milestone-deadline.util.ts:5,17` — `calculateDeadline`, `isLate`.
- `strus-backend/src/modules/execution/utils/execution-access.ts:12` — `isProjectClient`.
- `strus-backend/src/modules/execution/utils/milestone-progression.ts:25` — `buildExecutionViewerScope` (pattern used in `tests/submission-workflow.test.ts:41-54`).
- `strus-backend/src/modules/execution/mappers/milestone.mapper.ts:4,53` — `toResponse`, `toResponseList`.
- `strus-backend/src/core/errors/ErrorCodes.ts:1` — `ErrorCode` enum; `expectAppError` helper pattern at `tests/submission-workflow.test.ts:59-65`.

**CONFIRMED — missing seams:** no pure helper for (a) building the milestone update (accumulation / `allocatedDays` untouched), (b) submission timing decision (inline at `submission.service.ts:339-342`), (c) audit payload, (d) cache-key collection, (e) extension response mapping. Those require a fake Prisma tx or Redis to test today. Service/repository/cache are static with module-level `prisma`/`redis` singletons; no dependency injection.

---

## 9. Concrete missing functionality (ordered by file) + 12-case test strategy

### Implementation gaps, ordered by file

1. `strus-backend/src/modules/execution/routes/execution.routes.ts:45-49` and `routes/submission.routes.ts:47-51` — delete one duplicate POST registration. **Risk:** low; verify frontend path unchanged.
2. `strus-backend/src/modules/execution/routes/execution.routes.ts` — add GET history route (e.g. `GET /projects/:projectId/milestones/:milestoneId/extensions`) with `authenticate`. **Risk:** must scope by `projectId` to avoid cross-project leakage.
3. `strus-backend/src/modules/execution/controllers/milestone-extension.controller.ts:18-67` — parse body with `createMilestoneExtensionSchema` (or add validation middleware), add `listByMilestone`, and move cache invalidation to after `$transaction` resolves. **Risk:** Zod error shape vs `AppError`; map to existing error middleware before switching. Post-commit move removes stale-cache race.
4. `strus-backend/src/modules/execution/services/milestone-extension.service.ts:26-156` — add `listByMilestone` using `ensureExecutionAccess` + project-scope validation (mirror `execution-audit.service.ts:6-18`); add pure builders for update/audit/cache keys; keep BR-058 client-only guard for grant. **Risk:** history viewers may need broader role than granters — decide explicitly, do not weaken grant guard.
5. `strus-backend/src/modules/execution/repositories/milestone-extension.repository.ts:23-49` — add project-scoped find (join/filter via milestone), fix/remove `findLatestApproved`'s nonexistent `status` filter. **Risk:** negotiation behavior changes; if `status` is intended, requires schema migration + regenerated client (`prisma/schema.prisma:1034-1053`).
6. `strus-backend/src/modules/execution/mappers/milestone-extension.mapper.ts` (new) — map to `{ id, milestoneId, daysAdded, reason, approvedById, createdAt }`; align `strus-frontend/src/features/execution/types/execution.types.ts:206-214` by removing stale `updatedAt?`. **Risk:** contract drift if UI already relies on `updatedAt`.
7. `strus-backend/src/modules/execution/utils/milestone-deadline.util.ts:1-32` — add pure `determineSubmissionTiming(...)` (wrap existing `calculateDeadline`) and optionally `buildExtensionUpdate(...)`; switch `submission.service.ts:332-342` and `execution.repository.ts:186-201` to them. **Risk:** low; preserves current arithmetic exactly.
8. `strus-backend/src/modules/execution/cache/milestone-extension.cache.ts:9-65` — either wire `invalidate(extension.id)` post-commit when history caching is added, or delete dead cache class. **Risk:** dead code currently harmless; avoid adding a second cache layer without an endpoint.
9. `strus-backend/tests/milestone-extension.test.ts` (new) — 12 pure cases below, using Node `test` + `assert/strict` and the `expectAppError` pattern.

**Not required for core Part 4:** no schema change for accumulation, deadline, audit, or immutable timing — all already modeled.

### 12-case pure test strategy (no Postgres/Redis)

| # | Case | Seam / assertion |
|---|------|------------------|
| 1 | Positive days | `createMilestoneExtensionSchema.safeParse({ milestoneId: uuid, daysAdded: 3, reason: "12+ chars" }).success === true`; `validateDays(3)` does not throw. |
| 2 | Zero / negative days | Schema `.positive()` fails for `0`/`-1`; `expectAppError(() => validateDays(0), ErrorCode.INVALID_EXTENSION_DAYS)`. |
| 3 | Empty / invalid reason | Schema `.trim().min(10)` fails for `""`/short; `expectAppError(() => validateReason("short"), ErrorCode.INVALID_EXTENSION_REASON)`. Add guard for non-string reason before `reason.trim()` (currently 500). |
| 4 | Unauthorized | `isProjectClient(projectCreatedById, otherUserId) === false`; `buildExecutionViewerScope` with `WorkspaceRole.OWNER/ADMIN` still yields non-client → expect 403 guard at `milestone-extension.service.ts:40-46`. |
| 5 | Immutable record | Static/fake-tx assertion: model has no `updatedAt`/`status`; repository exposes no `update`/`delete`; only `create` called on fake tx. |
| 6 | Multiple extensions accumulate | Pure `buildExtensionUpdate(3)` then `(4)` → `{ extensionDays: { increment: 3 } }`, `{ increment: 4 }`; cumulative total 7 (currently only via Prisma `increment` at `execution.repository.ts:192`). |
| 7 | `allocatedDays` unchanged | Assert update payload has no `allocatedDays` key and keeps original `allocatedDays` in `MilestoneMapper.toResponse`. |
| 8 | Effective deadline cumulative | `calculateDeadline(start, 10, 7).getTime() === start.getTime() + 17 * 86400000`. |
| 9 | Submission timing uses deadline | Pure `determineSubmissionTiming`: `submittedAt === deadline` → `ON_TIME`; `> deadline` → `LATE`; mirrors `submission.service.ts:339-342`. |
| 10 | Historical timing unchanged | Assert persisted `timing` is only set on create and is present in audit metadata (`submission.service.ts:374,474-477`); a later extension does not mutate prior submission record. |
| 11 | Cache invalidation | Pure `collectExtensionCacheKeys(projectId, milestoneId)` → `["project:<id>:execution-plan", "milestone:<id>"]`; integration/fake-redis test asserts calls occur **after** `$transaction` resolves, not inside. |
| 12 | Audit record | Pure `buildExtensionAuditPayload(...)` → `action: EXTENSION_GRANTED`, `metadata: { daysAdded, totalExtensionDays, reason }`; fake tx asserts `executionAudit.create` called in same transaction as `milestoneExtension.create` and `milestone.update`. |

---

*Audit: 2026-11-28. All line numbers refer to the workspace state at analysis time.*
