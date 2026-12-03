# Strus production-readiness report

**Date:** 2026-11-28
**Defect-status legend (only values used below):** `FIXED`, `PARTIAL`, `OPEN`, `NOT REPRODUCIBLE`, `REQUIRES PRODUCT DECISION`.

## A. Scope, authority, and preservation

- Work was confined to the local working tree. No commit, staging, push, deployment, production migration, or destructive database operation was performed.
- All changes remain uncommitted (`git status --porcelain`: 410 entries before this report file was added). The pre-existing deletions of `docs/Architecture/BA-*.md`, `docs/Business-Rules/br.md`, `docs/Canonical-Domain-Model/CDM-*.md`, and `docs/Database Design/DDS-*.md` were preserved; `.planning/PROJECT.md` records that they are intentional working-tree state with content retained in Graphify.
- Product model and business invariants were preserved. Unresolved business rules were not invented; they are listed in section H.
- The code knowledge graph was refreshed after source changes with `python -m graphify update . --force` (9390 nodes, 20326 edges, 651 communities). This is the AST-only update; semantic doc re-extraction was not run.

## B. Architecture and ownership corrections

| Area | Defect status | Evidence |
|------|---------------|----------|
| Action Request response ownership | `FIXED` | HTTP respond no longer applies domain work; the durable outbox dispatcher is the sole owner. `NegotiationContinuationService.getDomainOutcomeState()` derives `domainOutcomeApplied` / `domainOutcomePending` from persisted `ExecutionAudit`. |
| Duplicate Action Request response | `FIXED` | Already-recorded decisions return persisted state with HTTP 200 and message `"Action request response was already recorded."`; no domain work is reapplied. A retry no longer emits a second `ACTION_REQUEST_RESPONDED` notification (`if (!duplicateResponse)` guard). |
| Worker lifecycle | `FIXED` | No import-time BullMQ worker in the API. `event.worker.ts` exports `createEventWorker()`; only `outbox.worker.ts` constructs and closes it. |
| Redis/Socket isolation | `FIXED` | Socket bridge publishes on the command client and subscribes via `redis.duplicate()`; dedicated `connectRedisSubscriber()` / `closeRedis()` lifecycle. |
| API prefix | `FIXED` | All backend routers mount from validated `env.API_PREFIX`; no hardcoded `/api/v1` in `app.ts`. |
| Health semantics | `FIXED` | `${API_PREFIX}/health`, `/health/live` and `/health/health` are liveness; `/health/ready` checks only PostgreSQL (`SELECT 1`) and Redis (`ping`) with 2s timeouts. Optional providers are excluded. |
| Frontend refresh race | `FIXED` | Proactive and reactive refresh share one single-flight `refreshAccessToken()`; normalized errors and session cleanup. |
| Socket dedupe/listeners | `FIXED` | Dedupe by `payload?.event?.id`; status listeners no longer receive an immediate current-status callback; session recheck and timer cleanup present. |

## C. Reliability and security hardening

- `FIXED`: env validation rejects placeholder secrets, validates URL schemes, documents `SHADOW_DATABASE_URL`, validates `API_PREFIX`, and rejects an all-zero `CLOUDINARY_AUTH_TOKEN_KEY`; a missing key still fails closed for signed URLs.
- `FIXED`: duplicate Action Request retries reconcile from `findById`, treat post-audit notification as best-effort, and preserve the committed decision.
- `FIXED`: workspace membership transitions publish durable events via `WorkspacePublisher`; socket conversation-leave authorization is rechecked; dead frontend subscriptions and missing query invalidations were corrected; retry/error states were added to the listed dashboard, agreement, session, workspace, and project pages.
- Backend production dependency audit (`npm audit --omit=dev`): 0 vulnerabilities. Frontend audit: 1 high advisory (`zod` constrained-collection memory exhaustion) — `REQUIRES PRODUCT DECISION` because the fix is a major-version upgrade.

## D. Wiring and integration verification

- `FIXED`: `ClientDashboardController.getWorkspaces` is now reachable through authenticated `GET /api/v1/dashboard/client/client-dashboard/workspaces`; a static regression test asserts the route, and an unauthenticated request returns 401 rather than 404 after reload.
- `FIXED`: project audits are served by `ProjectAuditController.getByProject` through `project.routes.ts`; the zero-byte orphan `project-audit.routes.ts` was removed.
- `FIXED`: all previously identified unwired publisher call sites, realtime subscriptions, and invalidation paths were connected or removed where no consumer/contract existed.
- `docker compose config --quiet` and `docker compose -f docker-compose.yml -f docker-compose.prod.yml config --quiet` both render successfully. The Compose healthcheck targets `/api/v1/health/live`.

## E. Gate evidence

| Gate | Result |
|------|--------|
| Backend `npm run typecheck` | Clean, no output |
| Backend `npm run build` | Clean, no output |
| Backend `npm test` | 172 tests, 166 pass, 6 skipped, 0 fail |
| Backend `npm run lint` | Exit 0; 0 errors, 23 warnings |
| Backend `npx prisma validate` | `The schema at prisma/schema.prisma is valid 🚀` |
| Frontend `npx tsc --noEmit` | Clean, no output |
| Frontend `npm test` | 69 tests, 69 pass, 0 fail |
| Frontend `npm run lint` | Exit 0; warnings only |
| Frontend `npm run build` | Success; 2466 modules, 901.17 kB JS (240.33 kB gzip), chunk-size warning only |
| `git diff --check` | No whitespace errors |
| Backend prod audit | 0 vulnerabilities |
| Frontend prod audit | 1 high (`zod`) — see section H |

The six backend skips are pre-existing environment-dependent tests; no failing or cancelled tests remain.

## F. Live local-stack evidence

- `docker compose up -d --build backend` rebuilt backend and migrate images; `strus-migrate-dev` exited 0; backend reported healthy.
- Health responses from `127.0.0.1:3000`:
  - `/api/v1/health` → 200 `{"status":"ok",...}`
  - `/api/v1/health/live` → 200 `{"status":"ok",...}`
  - `/api/v1/health/ready` → 200 `{"status":"ready","checks":{"database":"up","redis":"up"},...}`
- Authenticated smoke test with a 60-second JWT from an existing active local session: all nine routes returned 200 — `/api/v1/auth/me`, `/api/v1/users/me`, `/api/v1/workspaces`, `/api/v1/project/me`, client overview, client requires-attention, professional overview, `/api/v1/events/dashboard/client?limit=5`, and unread count. The only data touched was the session's sliding `last_activity_at`; no other application data was changed.
- Migration state: local dev DB was baselined with `prisma migrate resolve --applied` for all 8 migrations after backup and an empty schema diff; `prisma migrate status` reports `Database schema is up to date!`. Logical backup: `/private/var/folders/2n/762h1f1x00qb39ddtg9l_m1r0000gn/T/opencode/strus-dev-db-before-migration-baseline.sql`.
- Dev Compose startup no longer runs `prisma db push --accept-data-loss`; migrations are a one-shot service with `service_completed_successfully`.

## G. Documentation parity

Updated, uncommitted: `README.md`, `strus-backend/README.md`, `docs/API/action-request.md`, `docs/API/client-dashboard.md`, `docs/API/professional-dashboard.md`, `docs/API/project.md`, `docs/API/userProfile.md`, `docs/API/negotiation.md`, `docs/API/event.md`, `docs/API/execution.md`, `docs/API/dispute.md`.

Corrected drift includes health routes, migration/deployment workflow, Action Request persisted state and duplicate-safe 200, the stale `/recent-activity` example, professional `/pending-invitations`, username routes, `project/me`, negotiation routes, stale execution paths, and dispute validation/pagination. Business-blocked topics were deliberately left unresolved: dispute reviewer eligibility/assignment, resolution publication, continuation semantics/status vocabulary, expired-action-request actor, payments/escrow, JWT-vs-cookie, and invitation OWNER-only-vs-OWNER/ADMIN.

## H. Remaining defects and decision gates

| Area | Defect status | Gate / evidence |
|------|---------------|-----------------|
| Dispute reviewer eligibility/assignment, resolution publication, continuation semantics, status vocabulary | `REQUIRES PRODUCT DECISION` | No documented rule; `RESOLVED` was not invented. |
| `publishActionRequestExpired` actor | `REQUIRES PRODUCT DECISION` | Requires `createdById`, but `ActionRequest` has no actor field; docs forbid inventing a participant. |
| Payments, escrow, funding, ledger semantics | `REQUIRES PRODUCT DECISION` | Not defined in the preserved contracts. |
| Browser-accessible JWT vs HttpOnly cookie/session architecture | `REQUIRES PRODUCT DECISION` | Contract change affects all clients and session invalidation. |
| Workspace invitation OWNER-only docs vs OWNER/ADMIN code | `REQUIRES PRODUCT DECISION` | Conflicting authoritative sources; no unilateral rule change. |
| Frontend `zod` high advisory | `REQUIRES PRODUCT DECISION` | Major-version upgrade required. |
| `ExecutionService.ensureProjectReady` TODOs for milestone specifications, dependencies, and project assets | `REQUIRES PRODUCT DECISION` | DTOs validate shape, but no documented referential/readiness rules were found. |
| JWT issuer/audience binding and uniform auth responses | `REQUIRES PRODUCT DECISION` | Token-rollout and API-contract decisions remain (prior bounded fixes retained). |
| Production deployment defaults and env/credential adoption | `REQUIRES PRODUCT DECISION` | Published DB/Redis ports were removed; remaining production config changes need approval. |
| Live SMTP/Brevo, Cloudinary, Google OAuth, production-provider credentials | `OPEN` | No credentials; no live provider claims. |
| Authenticated browser/E2E harness | `OPEN` | No harness available; only API-level smoke evidence is claimed. |
| Production migration rehearsal | `OPEN` | Needs backup/copy restore, existing-data upgrade, rollback/forward recovery, and `_prisma_migrations` reconciliation outside dev. |
| Previously reported live 500s (`outbox_messages` missing, `events.source_key` missing) | `NOT REPRODUCIBLE` | Local stack now healthy after baselining and schema projection fixes; no recurrence in final gates/smoke. |

## I. Final disposition

All independently fixable production blockers identified in this pass are `FIXED` and verified by the gates in section E and the live evidence in section F. No remaining `PARTIAL` defect was left without a documented residual gate. Production readiness is **not claimed**: the `REQUIRES PRODUCT DECISION` and `OPEN` items in section H require business decisions, external credentials, a browser/E2E harness, or a rehearsed production migration. No commit, push, deployment, or production data operation was performed.
