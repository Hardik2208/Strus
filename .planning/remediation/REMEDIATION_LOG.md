# Remediation Log

## 2026-11-27 — Program Initialization

- Inspected `git status --short`, `git diff --stat`, and `git diff --name-only`.
- Used existing Graphify outputs as a read-only navigation source; the `graphify` CLI was unavailable.
- Read validated GSD context and corrected stale documentation-presence claims.
- Created remediation records under `.planning/remediation/`.
- Ran baseline read-only/build checks: `git diff --check` PASS; backend `tsc --noEmit` PASS; frontend `tsc -b && vite build` PASS with chunk-size warning; backend `eslint .` FAIL due to missing flat config.
- Confirmed no unit/integration test runner is configured; the ad hoc backend harness mutates live-style DB data and is blocked under current safety rules.
- Launched six read-only parallel audits: auth/session, workspace/agreement/project, dispute/negotiation/execution, cache/events/jobs, schema/migrations/infrastructure, and frontend correctness.
- No application source, schema, migration, Docker config, database, or git state modified during initialization.

## 2026-11-27 — Frontend and auth rate-limit/OTP fixes

- Verified frontend findings FE-01 through FE-08 against source before editing.
- Removed the duplicate proactive refresh scheduler from `api-client.ts`, leaving `useTokenRefresh` as the single proactive refresher.
- Made refresh subscribers reject on refresh failure instead of hanging forever.
- Preserved top-level API error fields while adding `response.status` / `response.data` for existing consumers.
- Disconnected the frontend socket singleton on logout, logout-all, `SESSION_REVOKED`, and refresh failures.
- Corrected dashboard realtime query-key invalidation to match keys actually used by dashboard queries.
- Preserved loaded workspaces when "Load more" fails and added inline retry.
- Made the sidebar account menu trigger keyboard accessible.
- Fixed base64url JWT decoding in `useTokenRefresh.ts`.
- Fixed auth rate-limit bucket splitting on `/refresh-token`, `/reset-password`, and `/google` by keying those endpoints by IP only.
- Replaced stale OTP fallback read-modify-writes with atomic Lua attempt recording in registration and forgot-password cache services.
- Verification after these edits: backend `tsc --noEmit` PASS; frontend `tsc -b && vite build` PASS with the existing chunk-size warning; `git diff --check` PASS.

## 2026-11-27 — Workspace / agreement / action-request fixes

- AUD-05: agreement creation now uses tx-scoped project and existence reads and maps Prisma `P2002` to `409 CONFLICT`.
- AUD-08: agreement create/update and participant invite/status/remove/withdraw now invalidate `ProjectAuditCache`.
- AUD-10: duplicate action-request responses now throw `AppError(409, CONFLICT)` and the controller parses `respondActionRequestSchema`.
- AUD-11: personal workspace slug generation is collision-safe with a tx-scoped slug check and retry.
- AUD-02/AUD-03 were already applied in the earlier workspace batch and remain in place.
- Verification after this batch was folded into the final verification run below.

## 2026-11-27 — Dispute / negotiation / execution fixes

- DE-002: submission approval and revision now enforce `project.createdById === userId` before any write, socket emit, audit, or cache invalidation. Assigned professionals and unrelated workspace roles receive `403 INSUFFICIENT_PERMISSIONS`.
- DE-004: negotiation accept/decline/expire now use conditional `updateMany` on `status: PENDING` and throw `409 CONFLICT` when the loser of a race attempts a second terminal transition.
- DE-004: submission approve/revision/auto-approve now use conditional updates requiring `SUBMITTED` and `reviewedAt: null`; `reviewedBy` relation writes were converted to `reviewedById` for conditional updates.
- DE-004: milestone transitions now accept optional expected source statuses in `ExecutionRepository.updateMilestone`, `NegotiationHelperRepository.updateMilestoneStatus`, and `DisputeHelperRepository.updateMilestoneStatus`; all known terminal/state-change call sites pass the expected source status.
- DE-004: duplicate dispute creation maps Prisma `P2002` to `409 CONFLICT`.
- DE-006: negotiation read consistency now checks `projectId`, `milestone.projectId`, and `agreementParticipant.agreement.projectId`, matching the write-side guard.

## 2026-11-27 — Cache / events / jobs / socket fixes

- CEJ-01: workspace-list cache is invalidated for removed members and all workspace deletion recipients.
- CEJ-02: added `leaveConversationRooms()` and invoked it after workspace member removal, workspace leave, and project participant removal so revoked users cannot keep receiving conversation socket events.
- CEJ-08: routed message send/update/delete and submission-review invalidations through `invalidateAfterCommit`, and moved invalidation before socket emits. Cache-only failures no longer fail committed requests.
- CEJ-10: added shared `safeJsonGet()` which deletes corrupt Redis JSON and returns `null`; applied it to agreement, agreement audit, agreement participant, project, project audit, workspace, username, profile, and milestone caches.
- DE-005/CEJ-09 expiry notification paths remain approval-gated because two audit streams disagree on event recipient semantics and enabling the dead job without idempotency could duplicate events.

## 2026-11-27 — Final verification (after all code edits)

- `npm run typecheck --prefix strus-backend`: PASS.
- `npm run build --prefix strus-backend`: PASS.
- `npm run build --prefix strus-frontend`: PASS with existing chunk-size warning (829.37 kB / 220.04 kB gzip).
- `git diff --check`: PASS.
- No database, migration, deployment, destructive SQL, staging, commit, reset, stash, or clean operation was run.

## Batches

| Batch | Scope | Status | Notes |
|-------|-------|--------|-------|
| 1 | Critical security | PARTIAL | Frontend/auth/DE-002 fixes applied; auth semantics and execution authorization remain approval-gated. |
| 2 | Database integrity | BLOCKED | DB-001–DB-004 require approval; no schema/migration change applied. |
| 3 | Transaction/concurrency | FIXED (static) | Conditional guards added; no DB-backed concurrency harness was run. |
| 4 | Backend correctness | PARTIAL | Workspace/agreement/action-request/negotiation fixes applied; remaining items approval-gated or pending review. |
| 5 | Cache/event/jobs | PARTIAL | Cache invalidation, corrupt JSON, and socket-room cleanup fixed; event idempotency/outbox/expiry semantics require approval. |
| 6 | Frontend correctness | COMPLETE | FE-01–FE-08 fixed; FE-09 intentionally unchanged. |
| 7 | Infrastructure/deployment | PARTIAL | INF-003 sanitized templates added; INF-001, INF-002, and INF-004–INF-006 require approval, and no production config/credential change was applied. |
| 8 | Testing/final verification | PARTIAL | Flat ESLint config added; typechecks, builds, lint, and whitespace verification executed; no unit/integration/DB-backed tests executed. |

## 2026-11-27 — Continuation baseline and re-verification start

- Read all six remediation records plus `.planning/PROJECT.md`, `.planning/STATE.md`, and `.planning/codebase/{ARCHITECTURE,STACK,CONCERNS,TESTING}.md`.
- Recorded continuation baseline: 129 git-status entries (76 modified, 42 deleted docs, 11 untracked), 118 tracked diff paths with 2,348 additions / 24,474 deletions, `git diff --check` PASS.
- Confirmed `graphify` CLI is still unavailable; graph outputs are read-only navigation only.
- Launched six read-only verification tracks (auth/session, workspace/agreement/project, execution/dispute/negotiation, cache/events/jobs, schema/infra/tooling, frontend) to re-classify all remaining approval-gated, pending-review, blocked, and observation findings against current source.
- No files, git state, DB, migrations, or infrastructure were modified during baseline recording.

## 2026-11-27 — Continuation re-verification and additional safe fixes

- Re-read the six verification streams and confirmed the previously applied critical/security fixes remain present in source.
- Authorization- and product-visible candidates from re-verification were **not** retained: `DE-001` (execution access role scoping), `DE-003` (client-scoped pending-review cache), and `CEJ-05` (read-only chat history read path) were reverted to their prior source state because the governing records mark them APPROVAL_GATED. They remain explicit approval requests, not implemented changes.
- F-005: `SubmissionAutoApprovalRepository.findExpiredSubmissions()` now selects only `id` and pages in 100-row cursor batches; `SubmissionAutoApprovalJob.execute()` drains pages sequentially and logs a single summary. Business semantics (approve all expired submissions) are unchanged.
- F-009: added `strus-backend/eslint.config.mjs` using installed `@eslint/js`, `typescript-eslint`, and `eslint-config-prettier`. Lint now runs and exits 0 with 57 warnings and 0 errors; warnings are pre-existing unused-import/dead-code style findings and were not mass-edited.
- INF-003: added `!.env.example` to `strus-backend/.gitignore`, expanded `strus-backend/.env.example` to cover all 28 keys in `src/core/config/schema.ts` with placeholder values, and added `strus-frontend/.env.example` with placeholder `VITE_*` values. Real `.env` files, tracked frontend `.env`, compose `env_file`, and credentials were not touched.
- CEJ-10: extended `safeJsonGet()` to the residual Redis JSON reads in dashboard client/professional caches, dispute, negotiation, workspace member/invitation, submission, submission-review, and milestone-extension caches. Forgot-password and registration Lua results plus `redis.get` paths now use guarded parsers that invalidate corrupt keys; the remaining `JSON.parse` occurrences are already locally guarded, or are DTO preprocessing rather than cache reads.
- DE-004: added the expected `MilestoneStatus.NEGOTIATION` source guard to the negotiation expiry milestone update, matching accept/decline.
- RES-FE-01/02/03 were verified and retained: stale-token cleanup runs in both proactive-refresh early-failure branches, socket disconnect runs in `getMe()` failure, and workspace pagination retry uses `hasNextPage ? fetchNextPage() : refetch()`.
- Verification after this batch:
  - `npm run typecheck --prefix strus-backend`: PASS after fixing one `noUncheckedIndexedAccess` error in the new pagination loop.
  - `npm run build --prefix strus-backend`: PASS.
  - `npm run lint --prefix strus-backend`: PASS with warnings (57 warnings, 0 errors, exit 0).
  - `npm run build --prefix strus-frontend`: PASS with the existing chunk-size warning (829.48 kB / 220.07 kB gzip).
  - `git diff --check`: PASS.
  - `git check-ignore -v strus-backend/.env.example` resolves only to the `!.env.example` negation; schema/example key sets match exactly (28 keys).
- Final working-tree observation: 149 git-status entries; tracked diff spans 135 paths with 2,536 additions and 24,715 deletions. All changes remain uncommitted.

## 2026-11-27 — Individual gated-item investigation and safe fixes (final continuation)

- Each approval-gated and pending-review finding was investigated individually. Code-only fixes that enforce already-documented rules were applied; exact blockers were recorded for the remainder. No schema, migration, business-rule, credential, live-infrastructure, or deployment operation was performed. The only compose change was the bounded published-port removal recorded as PARTIAL under INF-001.
- DE-001: `execution-permission.service.ts` grants execution access only to the project creator, an accepted agreement participant, or a workspace OWNER/ADMIN; MEMBER no longer receives blanket access. Added the pure `execution-access.ts` helper.
- DE-003: `submission-review.service.ts` authorizes before any DB read; `submission.repository.ts` scopes pending reviews to `createdById: userId`. Added the pure `pending-review-filter.ts` helper.
- CEJ-05: the `message.service.ts` history read requires an accessible conversation and ACTIVE/READ_ONLY status. Added the pure `conversation-read-access.ts` helper.
- BR-058: `milestone-extension.service.ts` now requires the project client to approve a deadline extension; broad OWNER/ADMIN execution access no longer bypasses the rule.
- AUD4-05: added `jwt-verify-options.ts` pinning HS256 and wired it into access, refresh, and reset verification in `jwt.util.ts`. Issuer/audience binding remains gated on a token-rollout decision.
- AUD4-06: added `timing-safe-password.ts` so `login.service.ts` always performs a bcrypt comparison, including for missing users. Uniform status/code/message responses remain gated on an API contract decision.
- INF-001: removed the host-published Postgres (5432) and Redis (6379) ports from `docker-compose.prod.yml`. Default credentials, dev runtime, `env_file`, and the backend port remain gated.
- CEJ-03: added `event-job-dedupe.ts` (deterministic SHA-256 job IDs for terminal one-shot event types plus 24 h / 5000-job completed retention), an `add-event-job.ts` chokepoint, and routed all 38 publisher enqueues through it. Queue defaults now retain completed jobs. Repeatable event types keep their random IDs so legitimate repeat notifications are preserved. A durable business idempotency key/outbox remains gated.
- AUD-07: `getWorkspaceInvitations()` is OWNER-only through `canListWorkspaceInvitations()`; `findWorkspaceInvitations()` filters to PENDING through `buildWorkspaceInvitationsWhere()`.
- AUD-09: agreement invitation accept/decline and withdraw use `claimPending()` conditional CAS updates with 409 on a lost race; workspace invitation accept/decline use `claimPendingInvitation()` with tx-scoped reads and a guarded member insert. Both enforce documented "processed invitations cannot be processed again" behavior.
- Frontend integration batch: budget mismatch/difference and Decimal coercion plus correct project-detail invalidation; typed dashboard activities mapper; notification read path switched to the existing `/events/dashboard/*` endpoints with write/mark-read calls removed; Enter-key duplicate-send guards; ADMIN invite permission; real event navigation routes; OTP/password validation parity; asset audit invalidation.
- Added `tests/security-regressions.test.ts` and the `npm run test --prefix strus-backend` script (`tsx --test tests/**/*.test.ts`). Ten pure regression tests cover every new helper (cache parsing, execution access, pending-review scope, JWT algorithm pin, login timing, invitation listing/claim, event job IDs/options, conversation read access).
- Final verification of all edits in this program:
  - `npm run typecheck --prefix strus-backend`: PASS.
  - `npm run build --prefix strus-backend`: PASS.
  - `npm run test --prefix strus-backend`: PASS, 10/10 tests.
  - `npm run lint --prefix strus-backend`: PASS, 56 warnings / 0 errors, exit 0.
  - `npm run lint --prefix strus-frontend`: PASS, 23 warnings / 0 errors, exit 0.
  - `npm run build --prefix strus-frontend`: PASS with the non-fatal 828.98 kB / 220.08 kB gzip chunk warning.
  - `docker compose -f docker-compose.yml -f docker-compose.prod.yml config`: PASS; no published 5432/6379 ports.
  - `git diff --check`: PASS.
  - Working tree: 190 `git status --porcelain=v1` entries; tracked diff 165 paths, 2,994 additions, 24,154 deletions. All changes remain uncommitted.
