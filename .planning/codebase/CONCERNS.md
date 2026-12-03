# Codebase Concerns

**Analysis Date:** 2026-11-27

> Navigation/context record only. Authoritative sources: Graphify at [`graphify-out/graph.json`](../../graphify-out/graph.json) / [`graphify-out/GRAPH_REPORT.md`](../../graphify-out/GRAPH_REPORT.md), plus [`docs/API/`](../../docs/API/). The architecture, business-rule, canonical-domain, and database-design docs are deleted in the working tree but retained in Git/Graphify; do not restore or alter those deletions.

## Approval Gates & Remediation State (READ FIRST)

**Current remediation state (exact):**
- Tasks 001–006 of the security/reliability remediation program are implemented but uncommitted; a new full audit and remediation program is active under the latest user instruction; all prior uncommitted changes must be preserved; no commits, staging, resets, stashes, deployments, migrations, database writes, or destructive commands are permitted. Live Strus DB must remain untouched. Schema/migration changes require separate explicit approval.

**Deferred approval items (do not implement without explicit approval):**
- WS-02, AP-01, EXEC-03, EVT-01, EVT-02, A-07, plus broader state-machine race semantics pending business decisions.
- These IDs are not present as literals in the repository source or docs (verified via repository search); treat the program tracker/orchestrator context as authoritative. No file in this document authorizes starting any deferred item.

**Practical implications for future agents:**
- The working tree contains modified auth, rate-limit, socket, agreement, negotiation, project, workspace, execution and dispute files plus untracked remediation artifacts such as `strus-backend/prisma/migrations/20261126234000_add_missing_domain_schema/`, `strus-backend/src/core/cache/invalidate-after-commit.ts`, and `strus-backend/src/modules/auth/middleware/auth-rate-limit.middleware.ts`. Preserve all of them verbatim.
- Do not run `prisma migrate`, seed scripts, Docker restarts, or anything that connects to the live Strus DB. Read-only inspection only.
- Graphify was queried with the existing graph and was not rebuilt (`graphify build` / `graphify update` are both out of scope here).

## Tech Debt

**Uncommitted remediation footprint:**
- Issue: the implemented Tasks 001–006 changes exist only in the working tree across `strus-backend/src/core/rate-limit/rate-limit.config.ts`, `strus-backend/src/core/rate-limit/rate-limit.middleware.ts`, `strus-backend/src/modules/auth/middleware/auth-rate-limit.middleware.ts`, `strus-backend/src/modules/auth/cache/forgot-password-cache.service.ts`, `strus-backend/src/modules/auth/services/refresh-token.service.ts`, `strus-backend/src/modules/auth/utils/jwt.util.ts`, `strus-backend/src/modules/auth/oauth/google.service.ts`, and `strus-backend/src/core/socket/socket-auth.ts` (among others).
- Impact: any checkout/reset/stash would destroy unreviewed security work; the current gate forbids committing it.
- Fix approach: leave the tree untouched; request explicit authorization before any VCS or deployment action.

**Documentation navigation:**
- `docs/API/` remains present in the working tree.
- Architecture, canonical-domain, database-design, and business-rule docs are deleted in the working tree; Graphify retains their content and structure.
- Safe approach: use `graphify query`, `graphify path`, `graphify explain`, and `graphify section` against the existing graph; do not restore or recreate the deleted docs.

**Post-commit cache invalidation is best-effort:**
- Issue: `strus-backend/src/core/cache/invalidate-after-commit.ts` catches all invalidation failures and only logs them (`invalidateAfterCommit`, lines 7–16).
- Impact: a failed Redis invalidation leaves stale reads after a successful DB commit, with no retry or alerting beyond logs.
- Fix approach: (when separately approved) add bounded retry/outbox-style invalidation and alerting; do not change behavior under the current gate.

**Formatting drift in shared auth utility:**
- Issue: `strus-backend/src/modules/auth/utils/jwt.util.ts` lines 70–121 use inconsistent indentation compared with the rest of the file.
- Impact: noisy diffs and harder review of reset-token changes.
- Fix approach: normalize formatting in a dedicated, separately approved cleanup; avoid drive-by edits now.

## Known Bugs

- No confirmed runtime bug is asserted by this context-only mapping (no tests or DB calls were run).
- Candidate reliability defect (unverified): the replay-detection path in `strus-backend/src/modules/auth/services/refresh-token.service.ts` lines 40–69 performs find-by-hash, then find-by-id, then a conditional revoke, before a conditional rotation at lines 121–140. Two concurrent refreshes of the same token can both observe the active session. Treat as a concurrency concern, not a confirmed bug; any fix needs approval and tests.

## Security Considerations

**Auth rate limiting:**
- Risk: `strus-backend/src/modules/auth/middleware/auth-rate-limit.middleware.ts` (`identity()`, lines 24–40) hashes `ip|normalized-email`; requests without an email fall back to IP only, and varying the email can distribute attempts across buckets. Correctness depends on Express `req.ip` / proxy trust configuration (`strus-backend/src/core/socket/socket-auth.ts` and `strus-backend/src/modules/auth/middleware/auth.middleware.ts` are also modified).
- Current mitigation: SHA-256 hashed composite key (raw identifiers not stored in Redis) and per-endpoint limits in `strus-backend/src/core/rate-limit/rate-limit.config.ts` (auth limits: 5–30 requests / 900 s).
- Recommendations: verify reverse-proxy trust settings and consider IP-only fallback bucketing; no changes in this workflow.

**Refresh-token rotation / replay:**
- Risk: see candidate defect above; files `strus-backend/src/modules/auth/services/refresh-token.service.ts` and `strus-backend/src/modules/auth/repositories/session.repository.ts`.
- Current mitigation: hashed refresh tokens, conditional `updateRefreshToken(oldHash)` compare-and-set, and conditional `revoke` on stale-token detection.
- Recommendations: single atomic rotation/revoke path under concurrency; do not implement without explicit approval.

**Password reset flow:**
- Risk: Redis availability is required for OTP/reset sessions; a Redis outage blocks recovery, and TTL handling must remain atomic.
- Current mitigation: Lua scripts in `strus-backend/src/modules/auth/cache/forgot-password-cache.service.ts` (`CONSUME_OTP_SCRIPT`, `CONSUME_RESET_TOKEN_SCRIPT`, `RESTORE_RESET_TOKEN_SCRIPT`) implement compare-and-swap single-use consumption and preserve TTL; token verification is in `strus-backend/src/modules/auth/utils/jwt.util.ts` lines 75–119.
- Recommendations: keep the Lua scripts atomic; verify expiry/replay behavior with tests before any refactor.

**Secrets:**
- Environment configuration is consumed through `strus-backend/src/core/config/env.ts`; `.env` files were not read or quoted. No secret values belong in this document.

## Performance Bottlenecks

**Automatic submission approval:**
- Problem: `strus-backend/src/modules/execution/jobs/submission-auto-approval.job.ts` (`execute()`, lines 11–49) fetches all expired submissions and awaits `SubmissionReviewService.autoApprove()` sequentially in a loop; failures are logged and skipped.
- Files: `strus-backend/src/modules/execution/jobs/submission-auto-approval.job.ts`, `strus-backend/src/modules/execution/repositories/submission-auto-approval.repository.ts`, `strus-backend/src/modules/execution/services/submission-review.service.ts`.
- Impact: large backlogs extend run time; overlapping job executions depend on idempotency in `autoApprove` (modified in the working tree).
- Improvement path: batching/locking/idempotency review, separately approved and tested.

## Fragile Areas

**Execution and approval state transitions:**
- Files: `strus-backend/src/modules/execution/services/submission-review.service.ts`, `strus-backend/src/modules/action-request/services/action-request.service.ts`, `strus-backend/src/modules/action-request/repositories/action-request-participant.repository.ts`, `strus-backend/src/modules/agreement/services/agreement.service.ts`, `strus-backend/src/modules/agreement/services/agreement-participant.service.ts`.
- Why fragile: all are modified by the uncommitted remediation work, and broader state-machine race semantics are explicitly deferred pending business decisions.
- Safe modification: read-only analysis only; do not add transitions, retries, or locking.
- Test coverage: no backend test files were found for these paths in this mapping.

**Schema/migration boundary:**
- Files: `strus-backend/prisma/schema.prisma`, `strus-backend/prisma/migrations/20261126234000_add_missing_domain_schema/migration.sql` (untracked; do not open for execution or apply).
- Why fragile: schema/migration changes require separate explicit approval and the live Strus DB must remain untouched.
- Safe modification: none in this workflow.

**Event/domain contracts:**
- Files: [`docs/API/event.md`](../../docs/API/event.md) plus Graphify-retained nodes for `docs/Architecture/BA-004.md` / domain events (including "Optimistic locking with version and updatedAt checks" and "Domain events published only after successful commits"). The source file is deleted in the working tree.
- Why fragile: EVT-01 and EVT-02 are deferred approval items; event delivery/idempotency semantics must not be inferred from this document.

## Scaling Limits

**Redis-backed rate limits and reset sessions:**
- Current capacity: configured windows are 60 s for messaging limits and 900 s for auth limits in `strus-backend/src/core/rate-limit/rate-limit.config.ts`.
- Limit: not quantified; no load test was run and no DB/Redis connection was made.
- Scaling path: benchmark and review key cardinality/eviction under separate approval.

## Dependencies at Risk

- Not assessed in this mapping. No dependency audit, install, upgrade, or manifest edit is permitted under the current gate. Relevant manifests for a future review: `strus-backend/package.json` and `strus-frontend/package.json`.

## Missing Critical Features

- Prior Task 007 deferral: superseded by the new full remediation program. Its details are not recorded in the repository; use the current program instructions only.
- Deferred approval items WS-02, AP-01, EXEC-03, EVT-01, EVT-02, A-07, and broader state-machine race semantics: blocked pending explicit approval/business decision.

## Test Coverage Gaps

**No automated backend tests located:**
- What's not tested: refresh-token replay under concurrency (`strus-backend/src/modules/auth/services/refresh-token.service.ts`), auth rate-limit identity (`strus-backend/src/modules/auth/middleware/auth-rate-limit.middleware.ts`), post-commit cache invalidation failures (`strus-backend/src/core/cache/invalidate-after-commit.ts`), and auto-approval idempotency (`strus-backend/src/modules/execution/jobs/submission-auto-approval.job.ts`).
- Files: as listed above; no `*.test.ts` / `*.spec.ts` files were found under `strus-backend/` in this mapping.
- Risk: regressions in security/reliability fixes would be invisible; no tests were run here because of the no-write/no-deployment gate.
- Priority: High for auth/session paths, Medium for cache and execution jobs — test work requires separate approval before execution.

---

*Concerns audit: 2026-11-27*
