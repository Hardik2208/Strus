# Events Module Integration Final Report

Date: 2026-11-28

## 1. Executive summary and status legend

The centralized Events Module, dashboard activity feeds, recipient-specific read state, generic socket notifications, and event email dispatch are implemented across the backend and frontend. Static verification is green: backend typecheck passes, backend tests pass `102/102`, targeted backend ESLint is clean, frontend typecheck passes, frontend tests pass `39/39`, frontend build succeeds, frontend lint has `0` errors, and `git diff --check` passes. Nothing was staged, committed, pushed, deployed, migrated, or applied to production data.

This report deliberately does **not** claim production readiness. Runtime behavior that requires PostgreSQL, Redis/BullMQ, live Socket.IO clients, or an SMTP/Brevo transport remains `BLOCKED`/`UNVERIFIED` because no isolated harness or credentials were available.

| Status | Meaning |
|---|---|
| `COMPLETE` | Implemented and verified by static checks and/or automated unit tests. |
| `PARTIAL` | Implemented with a documented limitation or compatibility-only coverage. |
| `MISSING` | Required behavior or workflow call site is absent by design/scope. |
| `BLOCKED` | Cannot be executed here because an isolated runtime harness or credentials are unavailable. |
| `UNVERIFIED` | Not observed at runtime; static checks cannot establish the claim. |

| Area | Status |
|---|---|
| Centralized event persistence and dispatch | `COMPLETE` |
| Dashboard client/professional activity APIs | `COMPLETE` |
| Recipient-specific read state and unread counts | `COMPLETE` |
| Frontend event types, service, hooks, Bell/Center, Activities pages | `COMPLETE` |
| Backend/frontend socket and pagination contract parity | `COMPLETE` |
| Static checks and unit tests | `COMPLETE` |
| Publisher coverage for all historical spec event names | `PARTIAL` |
| Durable business idempotency / transactional outbox | `PARTIAL` |
| Runtime DB, queue, socket, email verification | `BLOCKED` |
| Negotiation/Dispute/Action Request business workflows | `MISSING` |
| Production readiness | `UNVERIFIED` |

## 2. Scope, source of truth, and preserved constraints

The authoritative specification is the final **Authoritative Implemented Events Module Contract (2026-11-28)** section appended to `docs/API/event.md`, plus the code in `strus-backend/src/modules/event`, `strus-backend/prisma/schema.prisma`, and `strus-backend/src/core/socket/socket-events.ts`. Earlier parts of `docs/API/event.md` are execution-domain design history and were treated as non-authoritative where they conflict with implemented code.

Backend authority was preserved for route paths, response envelopes, pagination shape, audience rules, event names, permissions, and business rules. The uploaded `strus-frontend.zip` was treated only as a reference snapshot; it did not replace current source.

No new schema migration was introduced. No public/fake endpoint, fabricated unread badge, hardcoded count, parallel socket contract, or duplicate event system was added. The existing Communication Module changes and other pre-existing working-tree work were left intact.

## 3. Architecture preserved

The implementation preserves the existing stack and boundaries:

- Backend: Express + TypeScript, Prisma, Redis/BullMQ, Socket.IO, and the existing mail transport.
- Frontend: React + TypeScript + Vite, TanStack Query, Zustand, Axios, and the existing design tokens/components.
- One `Event` / `EventRecipient` model pair remains authoritative.
- One `event-processing` queue and one `EventWorker`/`EventProcessor` path remain authoritative.
- Business modules publish only after successful transaction commits.
- The Events module owns recipient resolution, event persistence, dashboard activity creation, email generation/delivery, and generic socket delivery.

## 4. Schema and persistence

`Event`, `EventRecipient`, audience/resource/type enums, indexes, foreign keys, and `EventRecipient.readAt` already exist in `strus-backend/prisma/schema.prisma` and the committed migration. `readAt` is authoritative recipient state, so a migration was not needed.

`EventService` persists the `Event` and its `EventRecipient` rows in a single transaction before dispatching channels. Channel failures are isolated and logged after persistence; they do not roll back the dashboard activity. Email and socket delivery are best-effort channel wrappers.

The persisted event type enum remains the backend source of truth. The frontend mirrors real `EventType` values and uses a presentation fallback for unknown values rather than inventing types.

## 5. Backend HTTP API and contracts

All routes are mounted under `/api/v1/events`, require the existing authenticated user context, and use the standard `{ "success": true, "data": ... }` envelope.

| Method | Route | Response `data` |
|---|---|---|
| `GET` | `/api/v1/events/dashboard/client` | `{ activities, nextCursor, hasMore }` |
| `GET` | `/api/v1/events/dashboard/professional` | `{ activities, nextCursor, hasMore }` |
| `GET` | `/api/v1/events/dashboard/:perspective/unread-count` | `{ count: number }` |
| `PATCH` | `/api/v1/events/:eventId/read` | `{ eventId, readAt }` |
| `PATCH` | `/api/v1/events/dashboard/:perspective/read-all` | `{ count: number }` |

Pagination is canonical: ordering is `createdAt DESC, id DESC`; `limit` defaults to `20` and is bounded to `1..100`; the repository fetches `limit + 1` rows and computes `hasMore`; `nextCursor` is the object `{ createdAt, eventId }`, serialized by clients as a JSON query-string value. Invalid cursors are rejected at the DTO boundary. Client and professional feeds are filtered by `EventRecipient` audience (`CLIENT`/`BOTH` and `PROFESSIONAL`/`BOTH`).

## 6. Recipient-specific read state

`GET .../unread-count` counts only the caller's unread recipient rows for the requested audience. `PATCH /events/:eventId/read` updates only the caller's recipient row, is idempotent for already-read events, and returns `404 EVENT_NOT_FOUND` when no recipient row exists. `PATCH .../read-all` updates only the caller's unread rows in the requested audience and returns the changed count.

`EventResponse` exposes `readAt: Date | null` from `EventRecipient`. The frontend unread badge is rendered only from `GET .../unread-count`; loading/error states hide the badge instead of fabricating a number. Optimistic cache updates are rolled back on mutation failure and invalidated on settle.

For single-event read socket notifications, the count perspective is derived from the persisted event audience; `BOTH` defaults to the client count, and clients still refetch their active perspective.

## 7. Centralized dispatch pipeline

The implemented pipeline is:

`business transaction commit → publisher → BullMQ event-queue → EventWorker → EventProcessor → notification factory / recipient resolver → EventService.createWithoutTransaction → NotificationDispatcherService → email + socket channels`

Business modules do not resolve recipients, build event rows, render emails, or emit notification sockets. Recipient resolution excludes the actor where appropriate and routes by event phase for negotiation/dispute events.

There is no transactional outbox. A queue failure after a committed business mutation can still produce an error response while the database state remains committed; this is documented under known gaps.

## 8. Email delivery

`EventEmailDispatcher` is the sole event-email entry point. It uses the existing `EventEmailService` templates and the existing `MailService` transport. Supported types are `PROJECT_ACTIVATED`, `SUBMISSION_UNDER_REVIEW`, `PROJECT_COMPLETED`, negotiation created/accepted/declined/expired, dispute created/resolution-proposed/resolved/closed, and action request responded where factory data is available.

Recipients are filtered to active, non-deleted users with an email address. Project/milestone/workspace context comes from event metadata with a project-title database fallback. Interpolated metadata and name values are HTML-escaped before template rendering. Per-recipient channel failures are logged and isolated.

The repository transport is Nodemailer SMTP configured by `SMTP_*`; no Brevo API client exists in this codebase. `COMPLETE` for dispatcher wiring/templates; `BLOCKED` for live delivery and `PARTIAL` if Brevo was expected as the transport.

## 9. Socket notifications

Backend constants `event:notification:created` and `event:notification:read` are mirrored in `strus-frontend/src/core/realtime/socket-events.ts`. Payloads are `{ event: AppEvent }` and `{ eventId, readAt, count }` respectively, with dates serialized as ISO strings. Created notifications are emitted to authenticated user rooms only after event and recipient persistence. `mark-all-read` emits an empty `eventId` because no single event is acknowledged.

Socket delivery is best-effort and never rolls back persisted dashboard activities. Existing business-domain socket events remain unchanged; the Events module adds these two generic notification events rather than inventing a parallel contract.

## 10. Queue, worker, retries, and dedupe

The single `event-processing` queue uses the canonical `create-event` job name, three attempts, exponential 1s backoff, bounded completed-job retention, and retained failed jobs. Terminal one-shot jobs use deterministic SHA-256 job IDs, which provide bounded queue-level replay dedupe for a 24-hour/5000-completed-job window. This is **not** durable business idempotency.

`EventProcessor` now throws on unknown notification job types instead of silently acknowledging them, and a regression test covers that behavior. Live BullMQ enqueue, concurrency, retry, and dedupe behavior are `BLOCKED` without an isolated Redis harness.

## 11. Publisher coverage and workflow gaps

Confirmed post-commit publishers include workspace/project/agreement/negotiation/dispute flows, execution plan create/update, project asset shared, submission created (persisted as `SUBMISSION_UNDER_REVIEW`), revision requested, milestone started/completed, extension granted, project activated/completed, negotiation expired, and action request responded.

Two audit findings were fixed in this pass:

1. Submission approval no longer enqueues duplicate milestone/project events. Approval publishing was centralized in `SubmissionReviewService.approve()` after commit; the controller retains only the separate revision-requested publish.
2. The scheduler now calls `NegotiationExpiryJob.execute()`, so expired negotiations publish `NEGOTIATION_EXPIRED`.

Factories/publishers exist for dispute resolution/resolved/closed and action request created/expired, but their business workflows do not call them. Those workflows were not implemented in this integration and are reported as `MISSING`/`PARTIAL` rather than hidden behind fake endpoints or UI actions. Historical spec names absent from the Prisma enum (`SUBMISSION_APPROVED`, `EXTENSION_REQUEST_CREATED`, `EXTENSION_REJECTED`, bare `SUBMISSION_CREATED`) were not exposed as frontend event types.

## 12. Frontend data layer and contract parity

`strus-frontend/src/features/events/types/event.types.ts` mirrors the backend `EventType`, audience, resource, cursor, and response shapes. `eventMapping.ts` maps backend `description` to the UI `message`, preserves `readAt`, supplies an empty metadata object when missing, serializes object cursors, and maps `{ activities, nextCursor, hasMore }` to the UI pagination model.

`event.service.ts` calls only the five authenticated backend routes. Query keys are scoped by perspective, authenticated user, and page size so client/professional caches cannot collide. Mutations use optimistic updates with rollback followed by invalidation.

## 13. Frontend UI and dashboard integration

`NotificationBell` derives perspective from the router with an optional prop override and renders the real unread count. `NotificationCenter` loads paginated events, marks one or all events read, retries errors, closes cleanly, and navigates through shared `EventRow` components. `ActivitiesPage` uses the same event list hook and supports real cursor pagination. `RecentActivities` and both client/professional dashboards consume mapped backend activities.

Navigation uses real routes only: `/dashboard/client/activity`, `/dashboard/professional/activities`, `/dashboard/professional/projects/:projectId`, `/workspaces/:workspaceId`, and `/workspaces/:workspaceId/projects/:projectId`. No `/projects/:resourceId` route was fabricated. Informational events remain open rather than navigating to a nonexistent page.

There is no DOM interaction harness in this repository; UI behavior is `COMPLETE` at source-contract level but `UNVERIFIED` for browser-level interaction.

## 14. Frontend realtime integration

`useDashboardRealtime` subscribes to the two new generic socket events and invalidates event, unread-count, and dashboard queries after notifications and reconnects. Existing invitation/agreement/communication socket subscriptions remain separate and unchanged. This avoids duplicate invalidation while keeping notification state aligned with persisted backend state.

## 15. Tests added

Backend tests in `strus-backend/tests/events-module.test.ts` now cover:

- JSON cursor DTO parsing and invalid-cursor rejection.
- Audience isolation for client/professional feeds.
- Stable cursor preservation and `limit + 1` lookahead handling.
- Empty-feed response shape.
- Recipient-specific `readAt` mapping.
- Negotiation/dispute actor exclusion and audience routing.
- Deterministic one-shot job IDs and bounded retention.
- Processor routing and unknown-type rejection.
- Channel failure isolation.
- Email recipient/context resolution and escaping.
- Per-event and read-all recipient-scoped mutations with correct socket counts.

`tests/part5-regressions.test.ts` was updated to assert that approval publishing is centralized in the service and not duplicated in the controller.

Frontend tests in `strus-frontend/tests/events-frontend.test.ts` cover backend-to-UI mapping, object cursor serialization, type/presentation fallbacks, cache dedupe/read patching, unread arithmetic, timestamp/count formatting, and navigation resolution against real routes.

Baseline before event edits: backend `88/88`, frontend `29/29`. Final: backend `102/102`, frontend `39/39`. The delta is 14 backend tests and 10 frontend tests.

## 16. Verification evidence

| Check | Result |
|---|---|
| Backend baseline `npm run typecheck` / `npm test` | PASS / `88/88` |
| Frontend baseline typecheck / tests / build | PASS / `29/29` / PASS |
| Backend final `npm run typecheck` | PASS |
| Backend final `npm test` | PASS, `102/102` |
| Backend targeted ESLint (event modules, socket constants, scheduler, submission review, tests) | `0` errors, `0` warnings |
| Frontend final `npx tsc -p tsconfig.app.json --noEmit` | PASS |
| Frontend final `../strus-backend/node_modules/.bin/tsx --test tests/**/*.test.ts` | PASS, `39/39` |
| Frontend final `npm run build` | PASS; one pre-existing >500 kB chunk warning |
| Frontend final `npm run lint` | `0` errors, `22` pre-existing warnings; none in event/dashboard files |
| Root `git diff --check` | PASS |
| `git diff --cached --name-only` | empty |
| Graphify query | CLI absent from PATH; used documented inline NetworkX fallback against `graphify-out/graph.json` |
| Graphify update | `uv tool run --from graphifyy graphify update .` rebuilt AST graph: 8140 nodes, 18129 edges, 586 communities |

The graphify update was AST-only; it did not perform semantic doc extraction. Graphify reported that community labels are now hub-renamed pending an optional `graphify label` refresh. This does not affect code correctness.

## 17. Deviations, limitations, and risks

| Item | Status | Detail |
|---|---|---|
| Centralized event/persistence/dispatch contract | `COMPLETE` | Backend and frontend agree on routes, payloads, cursor shape, and socket names. |
| Real recipient-specific unread state | `COMPLETE` | Backend-owned `readAt`; no hardcoded frontend count. |
| Live PostgreSQL cursor/read queries | `BLOCKED` | No isolated database harness; query plans and concurrency were not exercised. |
| Live BullMQ processing/retry/dedupe | `BLOCKED` | No isolated Redis harness. |
| Live multi-client Socket.IO delivery | `BLOCKED` | No multi-client harness. |
| Live SMTP/Brevo delivery | `BLOCKED` | No credentials or delivery harness; Brevo client is absent. |
| Browser-level component interaction | `UNVERIFIED` | Tests are pure helper/unit tests; no DOM harness exists. |
| Durable business idempotency / outbox | `PARTIAL` | Only bounded queue-level dedupe exists. |
| Negotiation/Dispute/Action Request workflows | `MISSING` | Factories/publishers exist for some transitions, but call sites are absent by scope. |
| Brevo transport expectation | `PARTIAL` | Existing transport is SMTP; no Brevo integration was fabricated. |
| `BOTH` single-event socket count | `PARTIAL` | Defaults to the client perspective; clients must refetch the active perspective. |
| Production readiness | `UNVERIFIED` | Static checks and unit tests cannot establish runtime correctness or deployability. |

## 18. Handoff and remaining work

All changes remain uncommitted and unstaged. No migration was run, no production data was touched, and no deployment/push occurred. The working tree also contains pre-existing Communication Module and remediation work; this report does not claim those files were created in this pass.

Before any production-readiness claim, the following are required:

1. Run an isolated PostgreSQL harness for cursor pagination, audience isolation, and concurrent read-state updates.
2. Run an isolated Redis/BullMQ harness for retries, deterministic dedupe, and failed-job retention.
3. Verify multi-client Socket.IO room delivery and reconnect invalidation.
4. Verify email rendering/delivery with the intended transport; decide explicitly whether SMTP is sufficient or Brevo must be added.
5. Add DOM/component interaction coverage for Bell/Center/Activities controls.
6. Add a transactional outbox or durable idempotency key if notification loss/duplication after commit is unacceptable.
7. Wire the missing Negotiation/Dispute/Action Request workflow call sites only if those workflows are brought into scope.

The implementation handoff is otherwise `COMPLETE` for the static contract and `PARTIAL` for end-to-end runtime assurance.
