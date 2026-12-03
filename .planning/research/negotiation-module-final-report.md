# Negotiation Module Final Engineering Report

Date: 2026-11-28

## 1. Executive summary and status legend

The Negotiation workflow is implemented end-to-end across the Strus backend and frontend while preserving the separation between Negotiation, Dispute, and ActionRequest. Client-only initiation is enforced in both the service and controller boundaries using authenticated project ownership. Professional response, acceptance, decline, and ActionRequest continuation paths are available without exposing Negotiation or Dispute creation to Professionals.

Static verification is green: backend typecheck, backend tests `113/113`, backend lint with `0` errors, backend build, frontend typecheck, frontend tests `52/52`, frontend lint with `0` errors, frontend production build, and `git diff --check` all returned `PASS`. Runtime behavior requiring PostgreSQL, Redis/BullMQ, live Socket.IO clients, SMTP/Brevo, or an authenticated browser is `BLOCKED`/`UNVERIFIED` because no isolated harness or credentials were available. Nothing was staged, committed, pushed, deployed, migrated, or applied to production data.

Evidence status labels:

| Label | Meaning |
|---|---|
| `PASS` | Command or assertion executed successfully with captured result. |
| `FAIL` | Command or assertion executed and failed. No unresolved implementation `FAIL` remains. |
| `BLOCKED` | Verification could not run because a required harness, service, or credential is unavailable. |
| `UNVERIFIED` | Behavior is implemented/wired in source but was not observed at runtime. |

Work status labels:

| Label | Meaning |
|---|---|
| `COMPLETE` | Implemented and verified by static checks and/or automated tests. |
| `PARTIAL` | Implemented with a documented limitation, usually unavailable runtime verification or a preserved hardcoded policy. |
| `MISSING` | Not implemented in this change set. Used only for explicitly out-of-scope or absent capabilities. |
| `BLOCKED` | Cannot be completed or validated in this environment. |
| `UNVERIFIED` | Source wiring exists but runtime proof is absent. |

## 2. Scope, authority, and decisions

Authoritative source: current repository code. Where documentation and code disagreed, code was treated as authoritative.

Key decisions carried through implementation:

| Decision | Status |
|---|---|
| Preserve Negotiation/Dispute/ActionRequest separation | `COMPLETE` |
| No new Dispute module implementation | `MISSING` by design, explicitly out of scope |
| No `DisputeStatus.RESOLVED` addition | `COMPLETE`; schema does not define it and adding it would require approval/migration |
| Maximum proposals remains `2` per milestone | `PARTIAL`; hardcoded in `strus-backend/src/modules/negotiation/constants.ts` |
| Response and continuation deadlines remain seven calendar days | `PARTIAL`; hardcoded named constants, not configurable |
| No schema migration needed | `COMPLETE`; Prisma models/enums/unique constraints already present |
| Current repository is authoritative over conflicting docs | `COMPLETE` |
| No commit, push, deploy, staging, production migration, or production data change | `COMPLETE` |

## 3. Baseline and working-tree state

Before Negotiation work, the recorded baseline was backend typecheck `PASS`, backend tests `102/102`, frontend typecheck `PASS`, and frontend tests `45/45`. After this work, the suites are `113/113` and `52/52` respectively: `+11` backend tests and `+7` frontend tests.

The working tree still contains extensive uncommitted work from prior tasks plus this task's changes. `git diff --cached --name-only` returned no output at final verification, so no changes were staged. `git diff --check` returned no output. No commit, push, deploy, migration, or production data operation was performed.

## 4. Domain sequencing and state transitions

Required sequencing is enforced:

1. Revisions are exhausted.
2. The latest submission becomes `SubmissionStatus.REJECTED`.
3. The milestone becomes `MilestoneStatus.REVISION_LIMIT_REACHED`.
4. Only then is Negotiation exposure possible.
5. Acceptance creates a `NEGOTIATION_CONTINUATION` ActionRequest.
6. Unanimous `CONTINUE` resumes the milestone as `IN_PROGRESS`; any `TERMINATE` moves the project to `MUTUALLY_TERMINATED`.
7. Decline or expiry moves the milestone to `UNDER_DISPUTE` as the next-escalation state, without creating a Dispute record.

Evidence: `strus-backend/src/modules/negotiation/utils/negotiation-eligibility.ts`, `strus-backend/src/modules/execution/utils/submission-workflow.ts`, `strus-backend/src/modules/negotiation/services/negotiation.service.ts`, and `strus-backend/src/modules/action-request/services/negotiation-continuation.service.ts`.

Status: `COMPLETE` for source and unit coverage; `UNVERIFIED` for database-backed state transitions.

## 5. Schema and migration assessment

No schema migration was required. `strus-backend/prisma/schema.prisma` already contains:

- `Negotiation` with `negotiationNumber`, `proposedSettlement`, `proposedPercentage`, `proposedAmount`, `status`, `responseDeadline`, and `@@unique([milestoneId, negotiationNumber])`.
- `Dispute` as a separate model with a unique `milestoneId`.
- `ActionRequest` with optional unique `negotiationId`, generic `type`, `status`, and `deadline`.
- `ActionRequestParticipant` with unique `[actionRequestId, userId]`.
- Execution audit actions including `NEGOTIATION_CREATED`, `NEGOTIATION_ACCEPTED`, `NEGOTIATION_DECLINED`, `NEGOTIATION_EXPIRED`, `NEGOTIATION_CONTINUED`, `REVISION_LIMIT_REACHED`, and `MILESTONE_REJECTED`.

Status: `COMPLETE` for assessment. No migration was executed.

## 6. Eligibility rules and constants

`evaluateNegotiationEligibility()` blocks creation unless all of the following hold:

- authenticated user is the project client;
- milestone status is `REVISION_LIMIT_REACHED`;
- latest submission status is `REJECTED`;
- no pending Negotiation exists;
- latest Negotiation number is below the maximum.

`MAX_NEGOTIATIONS_PER_MILESTONE = 2`, `NEGOTIATION_RESPONSE_DAYS = 7`, and `NEGOTIATION_CONTINUATION_DAYS = 7` live in `strus-backend/src/modules/negotiation/constants.ts`. The read-only endpoint `/api/v1/negotiation/milestones/:milestoneId/eligibility` uses the same pure gate.

Status: `PARTIAL`. Rules are implemented and tested, but maximum/deadlines are hardcoded and not configurable.

## 7. Backend creation boundary and DTO

The create request is parsed at the controller with `createNegotiationSchema.parse(req.body)` in `strus-backend/src/modules/negotiation/controllers/negotiation.controller.ts`. Identity comes from `req.user.id`, never from `req.body.userId`. The controller resolves the milestone project and calls `ExecutionPermissionService.ensureExecutionAccess()` before the transaction.

The service re-checks that `milestone.project.createdById === request.userId`, verifies the assigned participant belongs to the same project, and re-evaluates eligibility inside the transaction. `P2002` from the unique proposal constraint maps to `409 CONFLICT`.

The Zod DTO validates integer percentage `0..100`, positive amount, reason length, and the no-payment/partial-payment consistency rules.

Status: `COMPLETE` for source and unit coverage; `UNVERIFIED` for live authenticated HTTP behavior.

## 8. Transactional persistence and audit

Creation, acceptance, decline, and expiry all persist their state changes through `Prisma.TransactionClient`. Creation writes a `NEGOTIATION_CREATED` audit record; acceptance writes `NEGOTIATION_ACCEPTED`; decline writes `NEGOTIATION_DECLINED`; expiry writes `NEGOTIATION_EXPIRED`. `NEGOTIATION_CONTINUED` is written after ActionRequest completion.

Revision exhaustion persists `SubmissionStatus.REJECTED` and `MilestoneStatus.REVISION_LIMIT_REACHED` in the same review transaction and writes both `REVISION_LIMIT_REACHED` and `MILESTONE_REJECTED` audit records. The boundary returns `ErrorCode.REVISION_LIMIT_REACHED`.

Status: `COMPLETE` for implementation/source assertions; `UNVERIFIED` for actual transaction isolation and atomic rollback behavior without PostgreSQL.

## 9. Acceptance to ActionRequest to Events

`NegotiationService.acceptNegotiation()` atomically:

- accepts the Negotiation;
- creates a `NEGOTIATION_CONTINUATION` ActionRequest via `ActionRequestService.create()`;
- includes both project client and assigned professional as participants;
- sets a seven-day continuation deadline;
- writes the acceptance audit record with `actionRequestId` and deadline metadata.

`NegotiationController.acceptNegotiation()` publishes `NegotiationPublisher.publishNegotiationAccepted()` and `ActionRequestPublisher.publishActionRequestCreated()`, emits the Negotiation socket event, and invalidates Negotiation/milestone caches.

Status: `COMPLETE` for wiring and static verification; `UNVERIFIED` for live queue/worker/socket delivery.

## 10. Decline, expiry, and next escalation

Decline validates that the caller is the assigned professional, that the negotiation is pending, and that the response deadline has not passed. It transitions the Negotiation to declined, moves the milestone to `UNDER_DISPUTE`, writes audit metadata, publishes a Negotiation event, emits a socket event, and invalidates caches.

Expiry is executed by `NegotiationExpiryJob`, which calls `NegotiationService.expireNegotiation()` in a transaction after checking status and deadline. The milestone moves to `UNDER_DISPUTE`, caches are invalidated, socket events are emitted to both sides, and the event is published through the existing Negotiation publisher. The centralized `execution.scheduler.ts` invokes the job and isolates failures with a specific log message.

Expired notifications use `NegotiationRecipientResolver.resolveNegotiationExpired()` and `buildNegotiationExpiredRecipients()`, deduplicating the case where client and professional are the same user.

Status: `COMPLETE` for implementation; `UNVERIFIED` for scheduler timing and delivered notifications.

## 11. Continuation interpretation

`ActionRequest` remains generic. `NegotiationContinuationService.applyCompletedRequest()` only interprets requests whose type is `NEGOTIATION_CONTINUATION`, status is `COMPLETED`, and `negotiationId` is present.

`interpretNegotiationContinuation()` requires exactly two participants and unanimous `CONTINUE` to continue. Any `TERMINATE` means termination. The service then either resumes the milestone as `IN_PROGRESS` or sets project status to `MUTUALLY_TERMINATED`, writes `NEGOTIATION_CONTINUED` audit metadata including both decisions, and invalidates Negotiation/execution/project caches.

Status: `COMPLETE` for domain logic and tests; `UNVERIFIED` for completion-machine runtime behavior.

## 12. Events, notifications, sockets, and caches

The implementation reuses existing infrastructure and does not introduce a duplicate notification system:

- `NegotiationPublisher` for created/accepted/declined/expired lifecycle events.
- `ActionRequestPublisher` for `ACTION_REQUEST_CREATED` and response events.
- `NegotiationRecipientResolver` for recipient derivation.
- Existing Event factory, dispatcher, email dispatcher, and dedupe configuration.
- Existing socket event types and `NegotiationSocket`.
- Existing Negotiation, milestone, execution, and project caches with invalidation after commit.

Status: `PARTIAL`. Code wiring is `COMPLETE`; live delivery is `BLOCKED`/`UNVERIFIED`.

## 13. Scheduler hardening

`strus-backend/src/modules/execution/jobs/execution.scheduler.ts` imports and invokes `NegotiationExpiryJob.execute()`. A try/catch isolates failures per scheduler pass and logs `Negotiation expiry scheduler job failed.` The expiry job also isolates failures per Negotiation so one bad record does not stop the remaining records.

Status: `COMPLETE` for source and test assertion; `UNVERIFIED` for live scheduled execution.

## 14. Dispute separation and client-only creation

Dispute remains a separate module and no full Dispute workflow was added. `strus-backend/src/modules/dispute/controllers/dispute.controller.ts` now derives `isClient` from `context.project.createdById === req.user.id` and rejects non-clients with `403 INSUFFICIENT_PERMISSIONS`. The prior `isAcceptedAgreementParticipant` allowance was removed. Assigned Professionals must use Negotiation response endpoints.

Decline/expiry set the milestone to `UNDER_DISPUTE` but do not auto-create a Dispute record.

Status: `COMPLETE` for restriction and separation; `MISSING` for full Dispute module, intentionally out of scope.

## 15. Frontend role-safe UI

`MilestoneResolutionPanel.tsx` derives visibility from authenticated identity and backend eligibility:

- `isCreator` comes from `user?.id === project.createdById` in `ProjectExecutionTab.tsx`.
- Eligibility is queried only for `isCreator`.
- The creation form and `Negotiate` button appear only when `canCreateNegotiation(isCreator, eligibility)` is true.
- All authorized users can view Negotiation history.
- `canRespondToNegotiation()` shows Accept/Decline only for the assigned Professional on a pending Negotiation.
- `canRespondToActionRequest()` shows Continue/Terminate only for a pending participant on an accepted Negotiation.
- No `createDispute` call or control exists in the resolution panel/service.

Status: `COMPLETE` for source and unit tests; `UNVERIFIED` for authenticated browser/DOM interaction.

## 16. Revision-limit UI boundary

`SubmissionHistory.tsx` now exposes a `Finalize revision limit` action instead of a disabled `Request revision` action at the boundary. `MilestoneDeliveryPanel.tsx` catches `REVISION_LIMIT_REACHED`, invalidates `execution` and `negotiations`, closes the review dialog, and shows a non-error success message that Negotiation is available.

`useDashboardRealtime.ts` subscribes to the four Negotiation socket events and invalidates `negotiations`, `disputes`, `execution`, and dashboard event queries through the existing event refresh helper.

Status: `COMPLETE` for source and unit tests; `UNVERIFIED` for live socket/browser refresh.

## 17. Tests added and coverage

Backend: `strus-backend/tests/negotiation-workflow.test.ts` adds `11` tests covering eligibility, DTO validation, seven-day calculation, expiry recipients, continuation interpretation, revision-limit persistence, authenticated transaction checks, DTO/identity controller wiring, expiration cache/socket/scheduler wiring, client-only Dispute creation, and ActionRequest domain delegation.

Frontend: `strus-frontend/tests/negotiation-frontend.test.ts` adds `7` tests covering role-safe creation visibility, assigned-Professional response controls, ActionRequest participant controls, draft validation parity, absence of Dispute creation, revision-limit UI behavior, and socket invalidation wiring.

Important limitation: several tests are source-assertion tests. They prove wiring, not runtime transaction, concurrency, queue, socket, email, or browser behavior.

Status: `COMPLETE` for added static regression coverage; `PARTIAL` for runtime coverage.

## 18. Verification evidence

All commands were executed in the repository with the stated working directory.

| Command | Result | Evidence status |
|---|---|---|
| `npm run typecheck` in `strus-backend` | `PASS`, no output | `PASS` |
| `npm test` in `strus-backend` | `PASS`, `# tests 113`, `# pass 113`, `# fail 0` | `PASS` |
| `npm run lint` in `strus-backend` | `PASS`, `0 errors`, `27 warnings` | `PASS` |
| `npm run build` in `strus-backend` | `PASS`, no output | `PASS` |
| `npx tsc --noEmit` in `strus-frontend` | `PASS`, no output | `PASS` |
| `../strus-backend/node_modules/.bin/tsx --test tests/**/*.test.ts` in `strus-frontend` | `PASS`, `# tests 52`, `# pass 52`, `# fail 0` | `PASS` |
| `npm run lint` in `strus-frontend` | `PASS`, `0 errors`, `22 warnings` | `PASS` |
| `npm run build` in `strus-frontend` | `PASS`; Vite chunk-size warning only | `PASS` |
| `git diff --check` at repository root | `PASS`, no output | `PASS` |
| `git diff --cached --name-only` at repository root | empty; no staged changes | `PASS` |
| `npx eslint` on touched backend Negotiation/ActionRequest/Dispute/review files and backend test | `0 errors`, `1 warning` in untouched `action-request.routes.ts` | `PASS` |
| `npx oxlint` on touched frontend resolution/execution/dashboard files and frontend test | `PASS`, no output | `PASS` |
| `graphify update .` via stored Python interpreter | `PASS`; re-extracted 31 changed files; rebuilt 8210 nodes / 18341 edges / 581 communities | `PASS` |

The bare shell command `graphify` is not on `PATH` in this environment. The installed module was invoked successfully with `$(cat graphify-out/.graphify_python) -m graphify update .`. Dirty `graphify-out/` files are expected after rebuild.

## 19. Blocked and unverified runtime areas

| Area | Status | Reason |
|---|---|---|
| PostgreSQL-backed transaction, uniqueness, and concurrency behavior | `BLOCKED` / `UNVERIFIED` | No isolated database harness was available. |
| Redis/BullMQ event queue and worker delivery | `BLOCKED` / `UNVERIFIED` | No isolated Redis harness was available. |
| Live Socket.IO delivery to multiple clients | `BLOCKED` / `UNVERIFIED` | No multi-client socket harness was available. |
| SMTP/Brevo email delivery | `BLOCKED` / `UNVERIFIED` | No credentials or delivery harness were available. |
| Authenticated browser/DOM interaction | `BLOCKED` / `UNVERIFIED` | No browser harness with project-seeded users was available. |
| Production migration/data verification | `BLOCKED` / `UNVERIFIED` | No migration was required and no production data operation was permitted. |

These limitations mean the implementation is not claimed as production-ready solely from static checks.

## 20. Final assessment and residual risks

Overall implementation status: `PARTIAL` — code and static verification are `COMPLETE`; runtime validation is `BLOCKED`/`UNVERIFIED`.

Completed:

- sequencing gate and transaction re-check;
- client-only creation at controller and service boundaries;
- Professional Acceptance/Decline and ActionRequest Continue/Terminate;
- generic ActionRequest integration and domain-owned continuation interpretation;
- Execution Audit records for all lifecycle transitions;
- Events/socket/cache reuse without duplicate notification implementation;
- scheduler-isolated expiry;
- role-safe frontend UI without Dispute creation;
- meaningful backend and frontend regression tests;
- all available static verification commands.

Residual risks and follow-up requirements:

1. Run an integration test against an isolated PostgreSQL database to prove atomicity, uniqueness, and concurrent create behavior.
2. Run the event worker with isolated Redis/BullMQ and assert created/accepted/declined/expired/action-request events are delivered exactly once.
3. Exercise multi-client Socket.IO flows and browser UI with seeded client, assigned professional, and non-assigned professional accounts.
4. Decide whether maximum proposals and seven-day deadlines should become configuration; until then they remain hardcoded by design.
5. Keep Dispute creation client-only if a future Dispute module is implemented; do not reintroduce participant-based escalation authority.
6. Do not treat the `UNDER_DISPUTE` escalation state as proof that a Dispute record exists; none is auto-created by this change set.

No unresolved `FAIL` was observed in the executed verification set.
