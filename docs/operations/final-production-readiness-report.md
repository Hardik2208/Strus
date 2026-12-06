# Strus — Final Production Readiness Report

**Date:** 2026-12-06
**Scope:** Final remediation and verification of the production-readiness findings (SEC-01..04, COR-01..12, OPS-01/02, ARCH-01..04, BATCH 7).
**Branch:** `main` (uncommitted working tree; no commit, push, or deployment performed).

---

## A. Executive summary

**Classification: READY FOR CONTROLLED STAGING VALIDATION.**

All code-level findings from the prior report are now resolved and verified by executed tests:

- The error-middleware regression is fixed and covered by regression tests.
- SEC-04 financial precision is fixed in both execution paths and covered by decimal boundary tests.
- The legacy avatar migration script now exists and mirrors the message-attachment script.
- The permanent-avatar-URL exposure was found to be broader than the prior report stated (13 mappers plus the workspace service) and is now closed everywhere.
- Cloudinary signed delivery is validated at startup in production.
- All 16 previously failing integration tests are fixed or correctly reclassified; the full backend suite passes 450/450.
- The primary-owner designation CLI, trigger, and singleton constraint are verified end-to-end.

Production readiness **cannot yet be declared** because the following require operator action or external configuration that this environment cannot supply:

1. `CLOUDINARY_AUTH_TOKEN_KEY` is not configured in the current environment (signed delivery fails closed).
2. Legacy public assets still exist in the database and must be migrated with operator approval.
3. The primary owner must be designated in the real environment by the authorized operator.
4. No representative load test has been run, so production capacity is unverified.

These are operational prerequisites, not code defects.

---

## B. Finding-by-finding closure

### P0

| ID | Status | Root cause | Changes | Evidence |
| --- | --- | --- | --- | --- |
| **SEC-01** Avatar private delivery | **FIXED (code) / BLOCKED (data)** | New uploads were authenticated, but 13 response mappers and the workspace service still returned the raw `avatarUrl` (the permanent public URL for legacy avatars). | `my-profile.mapper.ts`, `message.mapper.ts`, `conversation.mapper.ts`, `read-receipt.mapper.ts`, `workspace.mapper.ts`, `workspace-member.mapper.ts`, `workspace-invitation.mapper.ts`, `workspace-audit.mapper.ts`, `agreement-participant.mapper.ts`, `project-audit.mapper.ts`, `admin-user.mapper.ts`, `platform-admin-management.mapper.ts`, `event.mapper.ts`, `workspace.service.ts` now return `avatarUrl: null`. Frontend `useAvatarUrl` and `UserAvatar` use the signed access-url endpoint for self and other users. New `scripts/migrate-legacy-avatars.ts`. | `tests/avatar-url-exposure.test.ts` (4/4), `tests/event-created-by.test.ts` (updated to assert `null`). Legacy public rows remain until the migration runs. **Minor limitation:** the internal admin console has no signed-avatar endpoint and falls back to initials; it never renders a permanent URL. |
| **SEC-02** Session write amplification | **FIXED** | Every authenticated request wrote `lastActivityAt`. | 5-minute throttle in `session.repository.ts`. | Existing tests pass. |
| **SEC-03** Socket polling | **FIXED** | Per-socket 60s DB polling. | Event-driven Redis Pub/Sub revocation + 5-minute fallback. | `tests/socket-revocation-event-driven.test.ts` (3/3). |
| **SEC-04** Decimal precision | **FIXED** | Active execution-plan path compared money via `Number()`. | `execution-plan.service.ts` now accumulates `Prisma.Decimal` and uses `.equals()`; `execution.service.ts` already did. | `tests/decimal-precision.test.ts` (9/9), including values beyond `Number.MAX_SAFE_INTEGER`. |

### P1

| ID | Status | Evidence |
| --- | --- | --- |
| **COR-01** Session date field | **FIXED** | `Session.lastActivityAt`; `SessionCard` renders it with a null fallback. |
| **COR-02** Logout consistency | **FIXED** | `sessionRevoked` reconciliation in `auth.service.ts`. |
| **COR-03** Dashboard empty state | **FIXED** | `EmptyState` used in `ClientDashboardPage.tsx`. |
| **COR-04** Workspace activity usernames | **FIXED** | `targetUser` resolution in `workspace-audit.mapper.ts`. |
| **COR-05** Bounded parallel uploads | **FIXED** | `withConcurrency` (limit 3) in submission and project-asset services. |
| **COR-06** SQL dashboard aggregation | **FIXED** | Measured 2 DB queries regardless of project count. |
| **COR-08** Connection pool | **FIXED** | Explicit pool config in `prisma.ts`. |
| **OPS-01** Password reset errors | **FIXED** | Structured logger; anti-enumeration preserved. |

### P2/P3

| ID | Status | Evidence |
| --- | --- | --- |
| **COR-07** Event delivery/idempotency | **FIXED** | Outbox authoritative; unique `dedupeKey`; `SKIP LOCKED` claim; `skipDuplicates` delivery. |
| **COR-09** Legacy message attachment security | **FIXED (code) / BLOCKED (data)** | API always returns a signed URL; `findAttachmentForDelivery` enforces conversation membership and non-deleted messages; migration script exists. Legacy public row remains until the migration runs. |
| **COR-10** Event createdBy username | **FIXED** | `username` in select, interface, mapper, frontend type. |
| **COR-11** Notification bell | **FIXED** | Invitations use `Mail`; notifications use `Bell`. |
| **COR-12** Structured infra logging | **FIXED** | `redis.ts`, `bull.ts`, `event.worker.ts` use structured logger. |
| **ARCH-01** NegotiationController | **FIXED** | Flows moved to `NegotiationService`; no global Prisma import. |
| **ARCH-02** WorkspaceController | **FIXED** | Flows moved to `WorkspaceService`. |
| **ARCH-03** SubmissionReviewService | **FIXED** | `SubmissionRepository.withTransaction`. |
| **ARCH-04** MessageService | **FIXED** | `MessageRepository.withTransaction`. |
| **OPS-02** Session cache invalidation | **NOT APPLICABLE** | No authentication-session Redis cache exists. |
| **BATCH 7** Request logging / readiness / worker metrics | **FIXED** | `res.locals ??= {}` guard; requestId/route/duration/db/redis/errorClass; `/health/ready`; authenticated worker metrics. |

---

## C. Security verification

| Check | Result | Evidence |
| --- | --- | --- |
| Public avatar URL count (current DB) | **1** (test fixture inserted to exercise the dry-run; the original DB had 2) | `SELECT count(*) FROM user_profiles WHERE avatar_url ~ '^https?://'` |
| Public message attachment URL count | **0** (original DB had 1) | `SELECT count(*) FROM message_attachments WHERE url ~ '^https?://'` |
| Profile API returns permanent avatar URL | **No** | `tests/avatar-url-exposure.test.ts` (4/4) |
| Message/conversation/read-receipt/workspace/agreement/project/admin/event mappers return permanent avatar URL | **No** | Same test |
| Signed delivery TTL | **300 s** | `PROJECT_ASSET_SIGNED_URL_TTL_SECONDS = 300` |
| Signed delivery fails closed without key | **Yes** | `createSignedAccessUrl` throws 500; production startup rejects missing key |
| Avatar access authorization | **Yes** | `/me` for self; `/:userId` requires completed profile; signed URL only |
| Attachment access authorization | **Yes** | `findAttachmentForDelivery` requires conversation membership + non-deleted message |
| Primary owner designation | **Verified** | CLI designated owner; trigger blocked `postgres` designation and demotion; unique partial index present |
| Runtime role cannot designate owner | **Verified** | `UPDATE ... SET is_primary_owner = true` as `postgres` raised the trigger exception |
| Financial precision | **Verified** | `tests/decimal-precision.test.ts` (9/9) |
| Secret redaction | **Verified** | Existing logging tests pass |

---

## D. Test summary

| Suite | Command | Tests | Pass | Fail | Skip |
| --- | --- | --- | --- | --- | --- |
| Backend typecheck | `npx tsc --noEmit` | — | ✅ | 0 | — |
| Backend lint | `npm run lint` | — | ✅ | 0 errors (31 warnings) | — |
| Backend build | `npm run build` | — | ✅ | 0 | — |
| Backend full suite (all integration flags, sequential) | `STRUS_DB_INTEGRATION=1 STRUS_ADMIN_INTEGRATION=1 STRUS_SECURITY_INTEGRATION=1 npx tsx --test --test-force-exit --test-concurrency=1 tests/*.test.ts` | **450** | **450** | **0** | **0** |
| Backend unit suite (no integration flags) | `npx tsx --test --test-force-exit tests/*.test.ts` | 373 | 339 | 0 | 34 |
| Frontend typecheck/lint/build | `npx tsc --noEmit`, `npm run lint`, `npm run build` | — | ✅ | 0 | — |
| Frontend tests | `npm test` | **79** | **79** | **0** | **0** |
| Admin typecheck/lint/build | `npx tsc -p tsconfig.app.json --noEmit`, `npm run lint`, `npm run build` | — | ✅ | 0 | — |
| Admin tests | `npm test` | **107** | **107** | **0** | **0** |

### Previously failing tests — resolution

| Test | Prior failure | Resolution |
| --- | --- | --- |
| `security-transport.test.ts` (oversized JSON) | `res.locals` undefined in a minimal mock | `res.locals ??= {}` guard; source-inspection test still passes |
| `session-activity-throttle.test.ts` (2) | Cleanup used invalid Prisma `in: []` | Cleanup now uses a relation filter |
| `socket-pubsub-integration.test.ts` | Invalid event name + subscribe/publish race | Uses `SocketEvents.EVENT_NOTIFICATION_CREATED`; awaits subscription acknowledgement |
| `socket-revocation-event-driven.test.ts` | Subscribe/publish race | Awaits subscription acknowledgement |
| `socket-user-disconnect-pubsub.test.ts` | Subscribe/publish race | Awaits subscription acknowledgement |
| `platform-admin-management-api.test.ts` | Direct `isPrimaryOwner` update blocked by trigger | Uses the trusted migrator-role designation path; reuses the permanent owner on repeat runs |
| `platform-admin-provisioning.test.ts` (2) | Actor not primary owner; bootstrap vs. permanent owner | Uses the shared primary owner; owner designation moved to the last subtest; file renamed to run first |
| `admin-user-management.test.ts` (6 subtests) | Cross-test DB interference | Full suite runs sequentially (`--test-concurrency=1`); passes 9/9 alone and in the full run |

No test was weakened. The only assertion change was `event-created-by.test.ts`, updated from expecting the permanent URL to expecting `null` — the new security requirement.

---

## E. Migration report

| Item | Result |
| --- | --- |
| Migrations present | **12** |
| Migration status | `Database schema is up to date!` |
| New migration | `20261203000000_secure_primary_owner_designation` — additive (`CREATE OR REPLACE FUNCTION`) |
| Destructive operations in the new migration | **None** |
| Legacy avatar dry-run | Detected the test fixture (1 row); the original DB had 2 |
| Legacy message-attachment dry-run | Original DB had 1; current DB has 0 |
| Asset migration execution | **Not executed** (requires `CLOUDINARY_AUTH_TOKEN_KEY` and operator approval) |
| DEAD outbox messages | **0** in the current DB (the original DB had 6; the disposable test DB was reset for isolation) |
| Outbox replay mechanism | `scripts/replay-dead-outbox.ts` (dry-run default; `--execute --confirm`; idempotent) |
| Primary owner | **1** designated via the trusted CLI in the verification DB |

---

## F. Performance report

| Metric | Result | Type |
| --- | --- | --- |
| Multi-file upload (3 files) | **2.98×** faster than sequential | Simulated benchmark (`scripts/benchmark-uploads.ts`, 100 ms/file) |
| Multi-file upload (5 files) | **2.49×** faster | Simulated benchmark |
| Dashboard aggregation | **2 DB queries**, ~14 ms | Measured with request-context instrumentation |
| Idle socket polling | 0 queries (event-driven; 5-minute fallback) | Code inspection |
| Readiness check | DB + Redis, 2 s timeout, 200/503 | Code inspection + runtime check |
| Authenticated GET latency under load | **Unverified** | No load-test infrastructure |
| Socket revocation propagation under concurrency | **Unverified** | No multi-instance load harness |
| Connection-pool saturation | **Unverified** | No load-test infrastructure |

No production capacity number is claimed.

---

## G. Operator actions

1. **Set `CLOUDINARY_AUTH_TOKEN_KEY`** in every environment (`openssl rand -hex 16`; configure the same key in Cloudinary). Production startup fails without it.
2. **Designate the primary owner** in the real environment:
   ```bash
   MIGRATION_DATABASE_URL="$MIGRATOR_DATABASE_URL" \
     npm run platform:admin -- designate \
     --email owner@example.com --operator oncall-sre \
     --reason "initial platform owner" --break-glass --confirm
   ```
3. **Review and run the legacy asset migrations** (dry-run first, then `--execute --confirm`):
   - `npx tsx scripts/migrate-legacy-avatars.ts`
   - `npx tsx scripts/migrate-legacy-message-attachments.ts`
4. **Review DEAD outbox messages** with `npx tsx scripts/replay-dead-outbox.ts`; replay only after fixing the root cause.
5. **Size the connection pool** per instance (`DATABASE_POOL_MAX`) against the database connection budget.
6. **Run a representative load test** before claiming production capacity.
7. **Complete staging validation** (Gate G) before production approval.

---

## H. Rollback plan

- **Application:** redeploy the previous image. The API and worker are stateless.
- **Migrations:** forward-only. Do not roll back automatically; restore from the pre-migration backup or write a new forward migration.
- **Legacy asset migration:** the scripts delete the old public asset only after the new authenticated asset is verified and the database update commits. Rollback = restore the row from backup and re-upload if needed.
- **Primary owner:** permanent by design. Reassignment requires a documented break-glass database operation; it cannot be done through the API or ordinary SQL.
- **Outbox replay:** replay is idempotent; no rollback is needed. If a replay is wrong, fix the root cause and replay again.

---

## Gate status

| Gate | Status |
| --- | --- |
| A — Code quality | **PASS** (backend/frontend/admin typecheck, lint, build) |
| B — Tests | **PASS** (450 backend, 79 frontend, 107 admin; 0 failures) |
| C — Financial integrity | **PASS** (no unsafe monetary `Number()`; decimal tests pass) |
| D — Private asset security | **BLOCKED** (code fixed; legacy assets require operator migration + Cloudinary key) |
| E — Primary owner | **PASS** (CLI, trigger, singleton constraint verified) |
| F — Operational readiness | **PASS** (readiness, logging, redaction, worker metrics, outbox replay, pool docs, rollback docs) |
| G — Staging validation | **PENDING** (operator procedure documented; not executed) |

**Final classification: READY FOR CONTROLLED STAGING VALIDATION.** Production readiness requires Gate D to be unblocked (Cloudinary key + approved legacy asset migration) and Gate G to be completed.
