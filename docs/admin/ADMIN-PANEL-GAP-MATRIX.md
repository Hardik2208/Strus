# Strus Admin Panel — Stage 1 Audit and Gap Matrix

Date: 2026-12-04
Scope: `strus-backend`, `strus-admin`, `strus-frontend` (read-only inspection plus the
two stale policy unit tests fixed in Stage 2).
Method: source inspection of the actual working tree, Prisma schema, migrations,
database grants, tests and the local Docker database. Previous implementation
reports were treated as claims to verify, not as evidence.

Classification legend:

- **Verified** — implemented and exercised in this audit.
- **Implemented / unverified** — code exists but was not adequately exercised.
- **Partial** — some layers exist, others are missing.
- **Missing** — no implementation.
- **Security defect** — an actual authorization or data-exposure defect.
- **Ambiguity** — implementation is blocked on an unresolved business/product rule.

---

## 1. Gap matrix

| Feature | Existing implementation | Missing implementation | Required change | Verification | Classification |
|---|---|---|---|---|---|
| Admin identity (`GET /admin/me`) | `AdminController.me`, `PlatformAdminService.requireActiveByUserId`, DB-backed role resolution, rate limit | — | None | Real Super Admin login returned 200; browser dashboard rendered | Verified |
| Platform admin governance (list/lookup/detail/create/role/suspend/restore/revoke/regrant) | Routes, middleware (`requirePrimaryOwner`), policy, provisioning service, audit service, management API | Primary-owner designation not exercised against a correctly provisioned DB role | Provision `strus_migrator` + `strus_app` in a disposable DB and run the suite with `MIGRATION_DATABASE_URL` | 3 integration failures: designation via runtime role rejected by DB trigger; authenticated provisioning actor not primary owner | Implemented / unverified |
| Primary-owner database protection | `is_primary_owner` column, partial unique index, `platform_admins_protect_primary_owner` trigger, `current_user = 'strus_migrator'` designation gate | No designated owner in the local DB; no disposable DB with the migrator role | Create disposable DB roles and designate through the CLI/migrator path | Local DB: 0 primary owners, 50 admin rows, runtime role `postgres` (superuser) | Implemented / unverified |
| User management (list/detail/suspend/reactivate) | Full module, transactional suspension, session revocation, socket disconnect, audit, role matrix | — | None | `STRUS_ADMIN_INTEGRATION=1` user-management test passed this audit | Verified |
| Platform audit write model | `PlatformAuditService`, append-only repository, DB triggers, grants scripts, integrity test | — | None | Integrity integration test passed; triggers enabled | Verified (application) |
| Audit DB privilege model | `scripts/db/*` roles, grants, verification SQL, security doc | Local dev DB uses `postgres` superuser; `strus_app`/`strus_migrator` do not exist | Run grants/verification against a disposable DB with dedicated roles | Local: `has_table_privilege` = all true; no `strus%` roles | Implemented / unverified |
| Audit viewer API | `PlatformAuditRepository.findRecent/findByActorAdminId/findByTargetAdminId` | Route, controller, DTOs, filters, pagination, safe projection | Add read-only paginated API with action/actor/actor-type/target/date/request filters | No admin route exists | Missing |
| Audit viewer UI | Navigation entry (unavailable) and `AdminComingSoonPage` | List, filters, pagination, detail | Build read-only screens; no mutation controls | `/audit-logs` renders coming-soon | Missing |
| Operational dashboard metrics | Static identity card and navigation list | Users/admins/disputes/action-request aggregates, role-scoped visibility, refresh | Add aggregation API + frontend cards with loading/error/empty states | No metrics endpoint or query | Missing |
| Dispute queue API | `DisputeRepository.findAll(page, limit)` (unfiltered, unused by routes) | Admin route, status/origin/search filters, cursor or stable pagination, counts, role authorization | Add DB-side filtered, paginated admin queue with counts | Only create/get-by-id/get-by-milestone routes exist | Missing |
| Dispute detail API | `DisputeRepository.findDetails` (dispute + creator profile + milestone + project + assigned participant) | Safe admin DTO, submissions, revisions, negotiations, action request, execution audit, result, responses | Add explicit detail projection and admin authorization | No admin route; current mapper exposes only scalar dispute fields | Missing |
| Dispute queue/detail UI | Coming-soon page | Queue, filters, detail, evidence, review, ruling, continuation, manual intervention | Build screens against new APIs | `/disputes` renders coming-soon | Missing |
| Begin review (`OPEN → UNDER_REVIEW`) | `ExecutionAuditAction.DISPUTE_UNDER_REVIEW` exists | Service, guarded transition, admin attribution, audit, event | Add transactional guarded transition + audit + event | No route/service | Missing |
| Ruling publication | `DisputeResult` model, `DisputeDecision` enum, publishers available but unused | Ruling type/directives persistence, validation, guarded publication, one-result enforcement, audit/outbox | Blocked by unresolved ruling contract (see decision doc) | No route/service; `DisputeDecision` is payment-oriented | Ambiguity |
| Ruling directives contract | None | Enum/field for `RESUME_EXECUTION`/`APPROVE_SUBMISSION`/`REQUIRE_REVISION`, validated directive payload | Requires approved schema design + additive migration | No occurrence of these ruling types in the repository | Ambiguity |
| Dispute continuation service | `dispute-continuation.service.ts` exists but is 0 bytes | Whole service | Blocked until ruling outcome semantics are approved | File empty; no call sites | Missing (blocked) |
| Outbox dispatch | Durable outbox, retries, dead-letter, idempotent claim | Type-aware dispatch; dispute branch | Switch on `ActionRequestType`; route to negotiation or dispute continuation | Dispatcher always calls `NegotiationContinuationService` | Partial |
| Action Request creation for disputes | Generic `ActionRequestService.create` accepts `DISPUTE_CONTINUATION` + `disputeResultId` | Publisher call after ruling publication; participant resolution; same-transaction creation | Add only after ruling publication is approved | No call site creates a dispute continuation | Partial |
| Action Request expiry | Generic `ActionRequestService.expire`, scheduler batch expiry | Dispute-specific expiry handling, manual-intervention flag, audit | Add dispute-aware expiry branch | `action-request-expiration.job.ts` is empty; scheduler calls generic expire | Partial |
| Manual intervention | None | Flag/queue, authorized manual resolution, guarded transitions, audit | Blocked on approved manual-resolution rules | No code | Ambiguity |
| Dispute evidence | None | Schema association, authorization, signed-URL endpoint, access audit | Requires approved evidence model/linking decision | No `evidence` model or field anywhere | Ambiguity |
| Cloudinary signed delivery | `CloudinaryService.createSignedAccessUrl`, TTL helper, submission and project-asset access endpoints, message attachment policy | Dispute evidence signed URL | Reuse existing helper after evidence association is approved | Submission mapper omits permanent URLs; access endpoint authorizes first | Partial (evidence missing) |
| Dispute closure | `DisputeStatus.CLOSED`, `closedAt`, `DISPUTE_CLOSED` publisher | Closure rules, authorization, transitions, audit | Blocked on approved closure semantics | No route/service | Ambiguity |
| Dispute events | `DisputePublisher` methods for created/resolution-proposed/resolved/closed | Calls from review/ruling/closure workflows | Wire after lifecycle services exist | Only `publishDisputeCreated` is called | Partial |
| Dispute read authorization | Existing reads require project execution access | Explicit platform-admin read policy and field-level redaction | Define admin read scope before admin detail API | `.planning/remediation/followup/dispute-read-authorization.md` records the product decision as unresolved | Ambiguity |
| Admin route authorization | `authenticate`, `requirePlatformAdmin`, `requirePlatformRole`, `requirePrimaryOwner`, read/mutation rate limits | Dispute/audit/dashboard routes | Reuse existing middleware | Existing routes inspected | Verified (existing) |
| Admin frontend navigation | Role-aware navigation; Users and Administrators wired | Disputes and Audit Logs enabled routes | Enable after APIs exist | `ADMIN_NAVIGATION` marks both unavailable | Partial |
| Test coverage | 229 backend tests, 90 admin tests, 73 frontend tests | Dispute lifecycle, dispute continuation, evidence authorization, audit viewer, dashboard | Add tests with each stage | See section 2 | Partial |

---

## 2. Test evidence from this audit

Commands were run against the actual working tree. No production system was used.

| Suite | Result |
|---|---|
| Backend default `npm test` (before Stage 2 fix) | 229 tests, 211 pass, **2 fail**, 16 skipped |
| Backend default `npm test` (after Stage 2 fix) | 229 tests, **213 pass, 0 fail**, 16 skipped |
| `platform-admin-policy.test.ts` | 19 pass, 0 fail |
| Admin `npm test` | 90 pass, 0 fail |
| Frontend `npm test` | 73 pass, 0 fail |
| Backend `npm run typecheck` / `npm run build` | Pass |
| Admin `npm run typecheck` / `npm run lint` / `npm run build` | Pass |
| Admin integration (`STRUS_ADMIN_INTEGRATION=1`, `STRUS_DB_INTEGRATION=1`) | 44 tests, 41 pass, **3 fail** |
| User management integration | Pass |
| Outbox integration (5 tests) | Pass |
| Platform audit integrity | Pass |
| Platform administrator authorization | Pass |
| Platform administrator management API | **Fail** — runtime role cannot designate primary owner |
| Platform administrator provisioning | **Fail** — authenticated actor is not primary owner |

The two failing unit tests were stale expectations that allowed Super Admin
assignment without the break-glass flag. They were corrected without weakening
the policy: the secure default still rejects Super Admin assignment, and the
CLI-only flag is now explicit in the test.

The three integration failures are environment/test-fixture defects, not
application authorization regressions:

1. The test designates the primary owner through the runtime Prisma client.
2. The database trigger now requires `current_user = 'strus_migrator'`.
3. The local database has no `strus_migrator` role and runs as `postgres`.

---

## 3. Environment findings

Local Docker database:

| Check | Result |
|---|---|
| Runtime role | `postgres` (superuser) |
| `strus_app` / `strus_migrator` roles | Absent |
| Primary owner rows | 0 |
| Administrator rows | 50 (integration fixtures) |
| `platform_audit_logs` append-only triggers | Enabled |
| `has_table_privilege` on audit table | SELECT/INSERT/UPDATE/DELETE/TRUNCATE all true |

Consequences:

- Runtime least-privilege claims cannot be verified on this database.
- Primary-owner designation cannot be exercised on this database.
- The integration failures above must be resolved in a disposable database with
  the migration role, not by weakening the trigger.

No records were deleted and no destructive command was run.

---

## 4. Security findings

| ID | Finding | Severity | Status |
|---|---|---|---|
| SEC-A1 | Local runtime is a superuser, so audit grants are not enforced locally | Environment | Documented |
| SEC-A2 | Dispute reads are project-wide; cross-milestone professionals and non-party workspace admins can read dispute free text | Product/authorization | Open decision |
| SEC-A3 | No dispute-evidence association exists, so an admin evidence endpoint cannot be safely built yet | Design | Blocked |
| SEC-A4 | Primary-owner designation path is untested against the migrator role | Verification | Open |
| SEC-A5 | Audit viewer does not exist, so audit data cannot be inspected through the admin panel | Functional | Missing |

No new security defect was found in the existing admin user-management or
administrator-governance authorization paths.

---

## 5. What can proceed without further approval

- Dispute queue (DB-side filters, pagination, counts, role checks).
- Dispute detail with a safe admin DTO and explicit field allow-list.
- Guarded `OPEN → UNDER_REVIEW` transition with audit.
- Read-only audit viewer API and UI.
- Operational dashboard metrics with role-scoped visibility.
- Dispute-aware Action Request expiry flagging (without applying an unapproved
  ruling outcome).
- Cloudinary signed-URL reuse once the evidence association is decided.

## 6. What is blocked

- Ruling publication and ruling directives.
- Dispute continuation outcome application.
- Termination behavior.
- Dispute closure semantics.
- Manual intervention actions.
- Evidence model and access policy.
- Admin dispute read scope (unless the proposed matrix is approved).

See `docs/admin/DISPUTE-RULING-APPROVAL-REQUIRED.md`.
