# Findings Inventory

Evidence values: CONFIRMED DEFECT, POTENTIAL DEFECT, INTENTIONAL BEHAVIOUR, NOT REPRODUCIBLE, NEEDS PRODUCT DECISION.
Severity values: P0, P1, P2, P3, P4.
Fix status values: FIXED, PARTIAL (bounded source-level fix with a documented residual gate), APPROVAL_GATED, BLOCKED, DOCUMENTED, PENDING_REVIEW, INTENTIONAL.

All findings below were source-verified from the existing working tree. No database, migration, deployment, credential rotation, or customer-data operation was performed.

## Baseline / program findings

| ID | Area | Module / File | Summary | Severity | Evidence | Fix Status |
|----|------|---------------|---------|----------|----------|------------|
| F-001 | Docs/state | `.planning/*`, `docs/*` | GSD context initially described architecture/domain/database docs as present; Git shows they are deleted in the working tree. Context corrected; deletions preserved. | P3 | CONFIRMED DEFECT (planning context) | FIXED in planning docs |
| F-002 | Auth/concurrency | `refresh-token.service.ts` | Refresh replay/same-second rotation race. | P1 | POTENTIAL DEFECT | APPROVAL_GATED → AUD4-04 |
| F-003 | Auth/rate-limit | `auth-rate-limit.middleware.ts` | Rate-limit identity split across `ip|email` values, allowing bucket distribution. | P2 | CONFIRMED DEFECT | FIXED → AUD4-01 |
| F-004 | Cache | `invalidate-after-commit.ts` | Post-commit invalidation failures were request-fatal in several paths; helper logs and swallows failures. | P2 | CONFIRMED DEFECT | FIXED → CEJ-08 |
| F-005 | Jobs | `submission-auto-approval.job.ts` | Sequential unbounded approval loop over expired submissions. | P2/P3 | POTENTIAL DEFECT | FIXED (100-row cursor pages, `id`-only projection, same completion semantics) |
| F-006 | Events | Event publishers/processor | Duplicate processing and DB/event consistency gap; no durable outbox. | P1/P2 | CONFIRMED DEFECT | PARTIAL → CEJ-03 (bounded queue dedupe); APPROVAL_GATED → CEJ-07 (outbox) |
| F-007 | Auth/OAuth | `google.service.ts`, `google.routes.ts` | OAuth token binding/account status/email verification semantics require product decision. | P1 | CONFIRMED DEFECT | PARTIAL → AUD4-05 (HS256 pin) / AUD4-06 (bcrypt timing); residual semantics gated |
| F-008 | Auth/OTP/reset | forgot-password/registration cache services | Stale OTP fallback allowed read-modify-write attempt tracking. | P1 | CONFIRMED DEFECT | FIXED → AUD4-02 |
| F-009 | Tooling | `strus-backend/package.json` | `npm run lint` failed because ESLint flat config was missing. | P3 | CONFIRMED DEFECT (tooling) | FIXED (flat config added; lint exits 0 with 57 warnings) |
| F-010 | Testing | `verify-phase2-assets.ts` | Only backend harness mutates live-style data; unsafe under program constraints. | P3 | CONFIRMED DEFECT (test safety) | BLOCKED; no isolated test DB |
| F-011 | Frontend build | Vite build output | Single 829.48 kB / 220.07 kB gzip chunk exceeds Vite's 500 kB warning. | P3/P4 | CONFIRMED OBSERVATION | DOCUMENTED; no speculative optimization |

## Frontend correctness audit

| ID | Area | File | Summary | Severity | Evidence | Fix Status |
|----|------|------|---------|----------|----------|------------|
| FE-01 | Auth refresh | `api-client.ts`, `useTokenRefresh.ts` | Duplicate proactive refresh timers. | P1 | CONFIRMED DEFECT | FIXED |
| FE-02 | Auth refresh | `api-client.ts` | Queued refresh promises hung instead of rejecting on failure. | P1 | CONFIRMED DEFECT | FIXED |
| FE-03 | API errors | `api-client.ts` | Internal error shape dropped top-level API error fields. | P2 | CONFIRMED DEFECT | FIXED |
| FE-04 | Socket lifecycle | `auth.service.ts`, `api-client.ts` | Socket singleton was not disconnected on logout/session revocation/refresh failure. | P1 | CONFIRMED DEFECT | FIXED |
| FE-05 | Dashboard realtime | `useDashboardRealtime.ts` | Invalidated query keys did not match dashboard query keys. | P2 | CONFIRMED DEFECT | FIXED |
| FE-06 | Workspace list | `WorkspacesPage.tsx` | "Load more" failure discarded loaded workspaces and offered no retry. | P3 | CONFIRMED DEFECT | FIXED |
| FE-07 | Accessibility | `UserMenu.tsx` | Account menu trigger was not keyboard-accessible. | P3 | CONFIRMED DEFECT | FIXED |
| FE-08 | JWT decoding | `useTokenRefresh.ts` | JWT base64 decoding did not handle base64url safely. | P2 | CONFIRMED DEFECT | FIXED |
| FE-09 | Sidebar | navigation components | 50-item sidebar cap is a deliberate display limit. | P4 | INTENTIONAL BEHAVIOUR | INTENTIONAL; no action |

## Auth/session audit

| ID | Area | Summary | Severity | Evidence | Fix Status |
|----|------|---------|----------|----------|------------|
| AUD4-01 | Rate limiting | `/refresh-token`, `/reset-password`, and `/google` used email-derived rate-limit identities. | P2 | CONFIRMED DEFECT | FIXED (IP-only identity for those endpoints) |
| AUD4-02 | OTP attempts | Stale OTP fallback records used non-atomic read-modify-writes. | P1 | CONFIRMED DEFECT | FIXED (Lua attempt recording) |
| AUD4-03 | Password reset | Reset token survives token resend. | P1 | CONFIRMED DEFECT | APPROVAL_GATED (auth semantics) |
| AUD4-04 | Refresh sessions | Same-second refresh token duplicate/session race. | P1/P2 | POTENTIAL DEFECT | APPROVAL_GATED (session/schema semantics) |
| AUD4-05 | JWT validation | Issuer/audience/algorithm binding is not explicit. | P1 | CONFIRMED DEFECT | PARTIAL (HS256 pin applied; issuer/audience binding gated on token rollout decision) |
| AUD4-06 | Auth responses | Account enumeration differences in auth error responses. | P2 | CONFIRMED DEFECT | PARTIAL (bcrypt compare timing equalized; uniform status/code/message gated on API contract decision) |
| AUD4-07 | Logout race | Logout and refresh can race, leaving a usable session. | P1/P2 | POTENTIAL DEFECT | APPROVAL_GATED (session semantics) |

## Schema, migration, and infrastructure audit

| ID | Area | Summary | Severity | Evidence | Fix Status |
|----|------|---------|----------|----------|------------|
| DB-001 | Production DB config | Production database configuration is unsafe for deployment. | P1 | CONFIRMED DEFECT | APPROVAL_GATED |
| DB-002 | Task 006 migration | Additive migration is structurally additive but not deploy-safe. | P1 | CONFIRMED DEFECT | APPROVAL_GATED; migration left unchanged |
| DB-003 | Schema/constraints | Relationship/constraint integrity gap requires schema decision. | P1/P2 | POTENTIAL DEFECT | APPROVAL_GATED |
| DB-004 | Data impact | Any schema adoption has customer-data/backfill implications. | P1 | CONFIRMED DEFECT | APPROVAL_GATED |
| INF-001 | Deployment config | `docker-compose.prod.yml` unsafe defaults require approval. | P1 | CONFIRMED DEFECT | PARTIAL (published Postgres/Redis ports removed; credentials, dev runtime, `env_file`, backend port remain gated) |
| INF-002 | Infrastructure | Container/deployment configuration changes are out of scope without approval. | P2 | CONFIRMED DEFECT | APPROVAL_GATED |
| INF-003 | Env template | No complete sanitized env template was available; production env config was not touched. | P2 | CONFIRMED DEFECT | FIXED (placeholder-only backend/frontend examples; real `.env` files untouched) |
| INF-004 | Operations | Backup/restore and observability gaps remain. | P2 | POTENTIAL DEFECT | APPROVAL_GATED |
| INF-005 | Queue/cache durability | Redis/queue durability configuration not production-hardened. | P2 | POTENTIAL DEFECT | APPROVAL_GATED |
| INF-006 | Secrets | Production credential/secret handling requires approval. | P1 | CONFIRMED DEFECT | APPROVAL_GATED |

Notes: Task 005 migration ordering was verified correct. Task 006 migration was verified structurally additive but not authorized for production adoption.

## Workspace / agreement / project audit

| ID | Area | Summary | Severity | Evidence | Fix Status |
|----|------|---------|----------|----------|------------|
| AUD-01 | Project search | MEMBER-scoped project search behavior requires product decision. | P2 | NEEDS PRODUCT DECISION | APPROVAL_GATED |
| AUD-02 | Agreement cache | Cache/invalidation ordering on agreement writes. | P2 | CONFIRMED DEFECT | FIXED |
| AUD-03 | Agreement access | Access check on cached agreement reads. | P1 | CONFIRMED DEFECT | FIXED |
| AUD-04 | Personal workspace removal | Removal/leave semantics beyond cache cleanup. | P2 | POTENTIAL DEFECT | APPROVAL_GATED |
| AUD-05 | Agreement creation | Non-tx project/existence reads and raw P2002 surfacing. | P2 | CONFIRMED DEFECT | FIXED (tx-scoped checks + 409 CONFLICT) |
| AUD-06 | Role/remove/leave | Role changes did not invalidate project audit cache. | P2 | CONFIRMED DEFECT | FIXED via CEJ-01/AUD-08 |
| AUD-07 | Workspace flow | Invitation list was available to any member and included processed invitations. | P2 | CONFIRMED DEFECT | FIXED (OWNER-only `canListWorkspaceInvitations`; `PENDING`-only query) |
| AUD-08 | Project audit cache | Agreement create/update/participant changes did not invalidate project audit cache. | P2 | CONFIRMED DEFECT | FIXED |
| AUD-09 | Workspace flow | Check-then-write races on agreement and workspace invitation terminal transitions. | P2 | CONFIRMED DEFECT | FIXED (conditional `claimPending` CAS updates; 409 CONFLICT on losers; tx-scoped reads) |
| AUD-10 | Action requests | Duplicate response surfaced as raw `Error`; DTO was not parsed in controller. | P2 | CONFIRMED DEFECT | FIXED (409 CONFLICT + Zod parse) |
| AUD-11 | Personal workspace slug | Slug generation was not collision-safe inside a transaction. | P2 | CONFIRMED DEFECT | FIXED (tx-scoped slug retry) |
| AUD-12 | Workspace lifecycle | Workspace/participant lifecycle decision with product impact. | P2 | NEEDS PRODUCT DECISION | APPROVAL_GATED |

## Dispute / negotiation / execution audit

| ID | Area | Summary | Severity | Evidence | Fix Status |
|----|------|---------|----------|----------|------------|
| DE-001 | Execution authorization | `ensureExecutionAccess` grants access to any workspace member, bypassing project-participation rules. | P1 | CONFIRMED DEFECT | FIXED (creator, accepted participant, or workspace OWNER/ADMIN only; MEMBER no longer blanket) |
| DE-002 | Submission review | Approval/revision did not enforce Project Client-only permission. | P0 | CONFIRMED DEFECT | FIXED (403 before any write) |
| DE-003 | Pending reviews | Pending reviews and cache key are workspace-wide, not client-scoped. | P1 | CONFIRMED DEFECT | FIXED (authorization before DB read; `createdById` scoping; no workspace-wide cache) |
| DE-004 | Terminal transitions | Pre-check/write separation allowed last-writer-wins races. | P1 | CONFIRMED DEFECT | FIXED (conditional updates + 409 on mismatch) |
| DE-005 | Expiry notifications | Active scheduler expires negotiations without publishing `NEGOTIATION_EXPIRED`; publishing job is dead code. | P2 | CONFIRMED DEFECT | APPROVAL_GATED (event recipient semantics; see CEJ-09) |
| DE-006 | Negotiation consistency | Read guard checked fewer project-id relationships than write guard. | P3 | POTENTIAL DEFECT | FIXED (full consistency check) |

DE-004 implementation covers negotiation accept/decline/expire, submission approve/revision/auto-approve, milestone source-state transitions, and duplicate dispute creation. The negotiation expiry milestone update also received the same expected-source-status guard as the accept/decline paths.

## Cache / events / jobs / sockets audit

| ID | Area | Summary | Severity | Evidence | Fix Status |
|----|------|---------|----------|----------|------------|
| CEJ-01 | Workspace cache | Removed users could retain stale workspace-list cache entries. | P1 | CONFIRMED DEFECT | FIXED (remove/delete invalidation) |
| CEJ-02 | Socket rooms | Conversation room membership was not revoked after DB membership removal. | P1 | CONFIRMED DEFECT | FIXED (post-commit room leave) |
| CEJ-03 | Event idempotency | BullMQ retries/replays can create duplicate Event rows and notifications. | P1 | CONFIRMED DEFECT | PARTIAL (deterministic job IDs for terminal events + 24h completed-job retention; durable key/outbox still gated) |
| CEJ-04 | Chat attachments | Project chat accepted attachments; 5 MB rule not enforced. | P1 | CONFIRMED DEFECT | APPROVAL_GATED (product behavior) |
| CEJ-05 | Read-only chat | `READ_ONLY` conversations could not load retained message history. | P2 | CONFIRMED DEFECT | FIXED (accessible-conversation + ACTIVE/READ_ONLY read guard) |
| CEJ-06 | Workspace delete | Hard delete cascades conversation/message deletion. | P2 | CONFIRMED DEFECT | APPROVAL_GATED (schema/lifecycle decision) |
| CEJ-07 | DB/event consistency | Post-commit publish without outbox can lose events on Redis/queue failure. | P2 | CONFIRMED DEFECT | APPROVAL_GATED (architecture) |
| CEJ-08 | Cache invalidation | Cache failures after commit could turn committed requests into 500s. | P2 | CONFIRMED DEFECT | FIXED (best-effort wrapper + invalidation before emit) |
| CEJ-09 | Expiry events | Active expiry scheduler omits expiry notifications; action-request expiry publisher is also uncalled. | P2 | CONFIRMED DEFECT | APPROVAL_GATED (event recipient semantics) |
| CEJ-10 | Cache parsing | Unguarded `JSON.parse` on corrupted Redis values could 500 requests. | P2 | CONFIRMED DEFECT | FIXED (shared `safeJsonGet`; all Redis JSON reads now guarded, including dashboard, dispute, negotiation, member, invitation, submission, and auth Lua results) |

## Continuation findings (individually investigated, source-verified)

| ID | Area | File | Summary | Severity | Evidence | Fix Status |
|----|------|------|---------|----------|----------|------------|
| BR-058 | Business rule | `milestone-extension.service.ts` | Broad OWNER/ADMIN execution permission bypassed the rule that only the project client may approve a deadline extension. | P1 | CONFIRMED DEFECT | FIXED (project-client-only approval) |
| FE-NEW-01 | Frontend/budget | `ExecutionPlanBuilder.tsx` | Budget mismatch flag was always true, the "difference" displayed the allocation total, and the serialized Decimal budget was not coerced to a number. | P2 | CONFIRMED DEFECT | FIXED |
| FE-NEW-02 | Frontend/cache | `useExecutionMutations.ts` | Execution-plan mutations invalidated `['projects', id]` instead of the project detail key used by queries. | P2 | CONFIRMED DEFECT | FIXED (`projectQueryKeys.detail`) |
| FE-NEW-03 | Frontend/dashboard | `dashboard.service.ts`, dashboard pages | Dashboard activities response (`activities`/`description`) was read as `data`/`message`, so activity lists were always empty. | P1 | CONFIRMED DEFECT | FIXED (typed mapper) |
| FE-NEW-04 | Frontend/notifications | `event.service.ts`, `useEvents.ts`, notification components | Called nonexistent `/events`, `/events/:id/read`, `/events/read-all`, and unread-count endpoints. | P1 | CONFIRMED DEFECT | PARTIAL (read-only mapping onto `/events/dashboard/*`; mark-read remains gated until a backend contract exists) |
| FE-NEW-05 | Frontend/chat | Project/workspace communication tabs | Enter-key submission bypassed the Send button's pending guard, allowing duplicate sends. | P2 | CONFIRMED DEFECT | FIXED (`send.isPending` guard in `submit`) |
| FE-NEW-06 | Frontend/permissions | `MembersTab.tsx` | ADMIN could not invite members even though the backend permits OWNER and ADMIN. | P3 | CONFIRMED DEFECT | FIXED |
| FE-NEW-07 | Frontend/navigation | `eventNavigation.ts` | Events navigated to routes that do not exist, causing fall-through to the login redirect. | P2 | CONFIRMED DEFECT | FIXED (project/workspace/agreement routes; informational events stay in place) |
| FE-NEW-08 | Frontend/auth validation | `auth.schemas.ts`, OTP pages | Frontend accepted non-numeric OTPs and weak passwords that the backend rejects. | P2 | CONFIRMED DEFECT | FIXED (numeric OTP and backend-equivalent password rules) |
| FE-NEW-09 | Frontend/cache | `ProjectAssetsPanel.tsx` | Asset share/delete did not invalidate the project audit query. | P3 | CONFIRMED DEFECT | FIXED |

## Notes

- No defect was escalated from POTENTIAL to CONFIRMED without source-level or harness evidence.
- Each previously gated/pending finding was investigated individually under the current directive. DE-001, DE-003, CEJ-05, AUD-07, AUD-09, BR-058, and FE-NEW-01–09 had code-only fixes that enforce already-documented rules and were applied. AUD4-05, AUD4-06, INF-001, CEJ-03, and FE-NEW-04 received bounded PARTIAL fixes with explicit residual gates.
- AUD-01, AUD-04, AUD-12, DE-005, CEJ-09, and every residual gate in `APPROVAL_REQUIRED.md` remain unimplemented pending approval. Workspace route ordering and non-member error-code differences were explicitly ruled out as safe fixes (documented behavior/rule decisions).
- Current status totals: 45 FIXED, 5 PARTIAL, 22 APPROVAL_GATED, 1 BLOCKED, 0 PENDING_REVIEW, 1 DOCUMENTED, 1 INTENTIONAL (75 total).
- No production-readiness claim is made while approval-gated P0/P1/P2 items remain.
- Pre-existing deleted docs and all Tasks 001–006 changes remain preserved verbatim in the working tree.
- `graphify-out/` was used as a read-only navigation source; the `graphify` CLI was unavailable in this environment. No graph rebuild or mutation was run.
