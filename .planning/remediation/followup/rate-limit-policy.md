# Follow-up: shared authenticated mutation rate-limit policy review

Date: 2026-11-29
Mode: read-only analysis followed by one independently fixable follow-up (RL-4). No route thresholds, authentication architecture, or product policy were changed.
Baseline: `.planning/remediation/SECURITY_REPORT.md` (shared mutation finding at line 118, evidence at lines 39 and 64–70).

## Status vocabulary

Only the five statuses below are used.

| Label | Meaning |
|---|---|
| `FIXED AND VERIFIED` | Change is present and an executable local test or HTTP request exercised it. |
| `FIXED BUT NOT RUNTIME VERIFIED` | Change is present with source/unit assertions only. |
| `NOT FIXED` | Known gap remains; no change applied in this pass. |
| `REQUIRES PRODUCT DECISION` | Blocked on an owner decision about policy, semantics, UX, or thresholds. |
| `REQUIRES INFRASTRUCTURE ACCESS` | Blocked on production/provider/telemetry access. |

## 1. What the shipped limiter actually does

- `strus-backend/src/modules/auth/middleware/auth.middleware.ts:23-28` restricts the shared bucket to `POST`, `PUT`, `PATCH`, `DELETE`. Reads bypass it entirely.
- `auth.middleware.ts:40-46` fails closed with `401` when no resolved user is present.
- `auth.middleware.ts:48-52` calls `RateLimitService.check(req.user.id, RATE_LIMITS.AUTHENTICATED_MUTATION)`. The identity is the DB/JWT-verified user attached at `auth.middleware.ts:182-193`, not a client-controlled header, so spoofing `x-user-id` cannot move the bucket.
- `auth.middleware.ts:54-65` returns `429` with a positive `Retry-After` header and `ErrorCode.RATE_LIMIT_EXCEEDED`.
- `auth.middleware.ts:195-198` invokes it inside `authenticate()`, after token/session/user verification and after the sliding session-activity write.
- `strus-backend/src/core/rate-limit/rate-limit.config.ts:50-56` sets `120 requests / 60 s`, key `authenticated-mutation`.
- `strus-backend/src/core/rate-limit/rate-limit.service.ts:3-13,24,44` uses one atomic Redis `INCR` + first-hit `EXPIRE` per check, key `rl:<config.key>:<userId>`, and `allowed = requests <= maxRequests`. The HTTP test confirms exactly 120 allowed and the 121st rejected (`strus-backend/tests/security-mutation-rate-limit.test.ts:94-120`).
- Unit coverage: reads do not consume, all four methods share one bucket, over-limit returns `429` + `Retry-After`, unauthenticated fails closed (`strus-backend/tests/authenticated-mutation-rate-limit.test.ts:50-167`).

Consequences worth stating explicitly:

1. Every authenticated mutation consumes exactly one token, regardless of cost — a `PATCH /events/:id/read` and a multipart upload of twenty 100 MB files are equal.
2. Failed mutations also consume a token: the check runs before controllers, so `404`, validation failures, and authorization denials all count.
3. The bucket is per user across all devices and tabs; multiple sessions belonging to one user share it.
4. Redis is now a hard dependency for all mutations: an `eval` rejection propagates through `authenticate()`'s `catch` to the error middleware as a server error. This is fail-closed, not fail-open.
5. Public auth endpoints do **not** call `authenticate()`, so login/OTP/refresh/logout never touch the shared bucket.

## 2. Endpoint-specific limit inventory (all limits found)

| Class | Config and value | Identity | Applied at | Interaction with shared 120/60s |
|---|---|---|---|---|
| Authenticated mutation ceiling | `AUTHENTICATED_MUTATION` 120/60s, `rate-limit.config.ts:50-56` | DB user id | `auth.middleware.ts:195-198` (all protected routes) | The ceiling itself |
| Conversation reads | `GET_MESSAGES`, `GET_WORKSPACE_CONVERSATION`, `GET_PROJECT_CONVERSATION` 60/60s, `rate-limit.config.ts:32-48` | DB user id via `rateLimit()` | `communication/routes/conversation.routes.ts:19-53,84-96` | GETs do not consume the shared bucket |
| Send / edit / delete message | `SEND_MESSAGE`, `EDIT_MESSAGE`, `DELETE_MESSAGE` 20/60s, `rate-limit.config.ts:2-18` | DB user id via `rateLimit()` | `conversation.routes.ts:55-75` | Additional per-user bucket; 20/60s is the operative limit |
| Mark conversation read | `MARK_AS_READ` 20/60s, `rate-limit.config.ts:20-24` | DB user id via `rateLimit()` | `conversation.routes.ts:77-82` | Additional per-user bucket |
| Message attachment uploads | `UPLOAD_ATTACHMENTS` 20/60s, `rate-limit.config.ts:26-30` | DB user id via `rateLimit()` | **Not referenced anywhere** — see RL-2 | Currently no effect |
| Public auth (register, verify-email, resend-OTP, login, refresh, logout, forgot/reset, Google) | `AUTH_*` 5–30 per 900 s, `rate-limit.config.ts:60-118` | IP plus optional normalized account via `authRateLimit()` / `rateLimitBy()` | `auth/routes/auth.routes.ts:19-71,118-134`, `auth/oauth/google.routes.ts:10-14`; sequence logic at `auth/middleware/auth-rate-limit.middleware.ts:32-73` | Independent; unaffected by the shared bucket |
| Socket conversation join / leave | inline 30/60s keys `socket:conversation:join` and `socket:conversation:leave` | DB user id via `socketRateLimit()` (`core/rate-limit/socket-rate-limit.ts:3-22`) | `core/socket/socket.ts:195-207` and `socket.ts:298-310` | Independent Redis keys; socket events do not consume HTTP tokens |

Route inventory: 62 mutating route registrations were found across `strus-backend/src/**/*.routes.ts`. Ten are public auth/OAuth routes with `authRateLimit()`; the remaining 52 all include `authenticate()` and therefore the shared ceiling. Only the four communication mutation routes (`conversation.routes.ts:55-82`) add an authenticated endpoint-specific limiter. No other module does.

`rateLimitBy()` sets `Retry-After` and uses `ErrorCode.RATE_LIMITED` (`core/rate-limit/rate-limit.middleware.ts:27-47`). `rateLimit()` now also sets `Retry-After` and continues to use `ErrorCode.RATE_LIMIT_EXCEEDED` (`rate-limit.middleware.ts:63-78`); the shared limiter uses the same header (`auth.middleware.ts:55-58`). Thresholds and error codes were not changed.

## 3. Legitimate workflows that consume the shared bucket

| Workflow | Request pattern in the current UI | Endpoint-specific limit | Can it plausibly reach 120/60s? | Evidence |
|---|---|---|---|---|
| Multi-file project asset share / append | One `POST` carrying all files as repeated `files` fields | None | No from UI; possible via script | `strus-frontend/src/features/execution/api/execution.service.ts:66-83`; `ProjectAssetsPanel.tsx:107-154,202-213,436-446`; `useExecutionMutations.ts:49-75` |
| Submission with attachments | One `POST` carrying up to 10 files as `attachments` | None | No from UI | `execution.service.ts:131-145`; `strus-backend/src/modules/execution/routes/submission.routes.ts:14-19` |
| Avatar upload / removal | One `POST` or `DELETE` per action | None | No | `strus-backend/src/modules/users/routes/avatar.routes.ts:14-26` |
| Review batches (approve / request revision) | One `PATCH` per submission; no bulk endpoint and no bulk-select UI | None | No manually; a scripted reviewer could | `execution.service.ts:147-159`; `submission.routes.ts:49-59`; `useExecutionMutations.ts:123-149` |
| Workspace / agreement invitations | One `POST` per invite; modal submits a single selection | None | No from UI | `agreement.service.ts:74-105`; `useAgreementMutations.ts:74-143`; `features/workspace/components/modals/InviteMemberModal.tsx:60-79`; `workspace/routes/workspace.routes.ts:51-79` |
| Member role change / removal | One `PATCH`/`DELETE` per member, per-row menu; no bulk action | None | No | `workspace.routes.ts:45-49,75-85`; `features/workspace/components/tabs/MembersTab.tsx:148-343` |
| Chat send / edit / delete / mark-read | One request per action; mark-read is debounced 600 ms and deduped by sequence | 20/60s each | No — the 20/60s bucket binds first | `conversation.routes.ts:55-82`; `features/communication/hooks/useCommunication.ts:60-84,149-223`; `features/communication/pages/WorkspaceCommunicationTab.tsx:213-248` |
| Notification read / read-all | One `PATCH` per clicked event, or one `PATCH` for all | None | No — click-driven, and read-all is one request | `features/events/hooks/useEvents.ts:61-122,124-170`; `features/events/components/NotificationCenter.tsx:69-78`; `event/routes/event.routes.ts:31-41` |
| Auth/token flows | `POST /auth/login`, `/refresh-token`, `/logout`, OTP endpoints | `AUTH_*` 5–30/900s, IP + account | Not applicable — public routes, no `authenticate()` | `auth.routes.ts:19-71,118-134`; `lib/api/api-client.ts:208-211` |
| Socket join / leave on tab or conversation switches | Emitted on connect/unmount per realtime hook | 30/60s, separate keys | Not applicable — socket events do not consume HTTP tokens | `features/communication/hooks/useWorkspaceCommunicationRealtime.ts:66-85,217-228`; `core/socket/socket.ts:195-207,298-310` |

Two observations that reduce false-positive risk:

- The frontend's `401` interceptor retries the original request once after a token refresh (`strus-frontend/src/lib/api/api-client.ts:141-160`). Because the shared check runs only after successful authentication, the failed 401 attempt does not consume a token; the retry consumes one. There is no double-charging from refresh races.
- All file-bearing UI paths batch files into a single request, so a "20 files selected" action costs one token, not twenty.

Conclusion: no legitimate workflow in the current UI issues anywhere near 120 authenticated mutations within one minute. The 20/60s conversation buckets and the 30/60s socket buckets bind first where they apply. The ceiling is not currently a false-positive risk for normal users.

## 4. Findings and concrete recommendations

| ID | Observation | Status | Evidence | Recommendation |
|---|---|---|---|---|
| RL-1 | Shared per-user ceiling is correctly scoped, fail-closed for unauthenticated mutations, and verified by unit + isolated HTTP tests. | `FIXED AND VERIFIED` | `SECURITY_REPORT.md:39,64-70,118`; `auth.middleware.ts:23-66,195-198`; `tests/authenticated-mutation-rate-limit.test.ts:50-167`; `tests/security-mutation-rate-limit.test.ts:94-120` | Keep 120/60s as the general ceiling. No evidence supports raising or removing it. |
| RL-2 | `RATE_LIMITS.UPLOAD_ATTACHMENTS` (20/60s) is defined but never wired to a route, creating a false impression that uploads have a dedicated ceiling. | `NOT FIXED` | `rate-limit.config.ts:26-30`; only `rateLimit()` importer is `conversation.routes.ts:10`, which never references this config | Wire it (or a renamed `authenticated-upload` key) into `rateLimit(...)` after `authenticate()` and before multer on `conversation.routes.ts:55-61`, `execution/routes/execution.routes.ts:61-66,86-91`, `execution/routes/submission.routes.ts:14-19`, and `users/routes/avatar.routes.ts:14-20`; or delete the dead config entry. This adds protection and weakens nothing. |
| RL-3 | Expensive upload routes have no cost-aware limiter. Each asset `POST` can carry 20 files × 100 MB and each submission `POST` up to 300 MB (`PROJECT_ASSET_MAX_FILES`/`MAX_FILE_BYTES`, `SUBMISSION_MAX_ATTACHMENTS`/`MAX_TOTAL_UPLOAD_BYTES`); 120 such requests/min are permitted today. | `REQUIRES PRODUCT DECISION` | `execution/utils/asset-workflow.ts:6-8`; `execution/utils/submission-workflow.ts:6-8`; `execution.routes.ts:61-66,86-91`; `submission.routes.ts:14-19`; `avatar.routes.ts:14-20` | Approve a dedicated upload ceiling of 20/60s per user (reusing RL-2's config) in addition to the shared 120/60s. If product needs faster successive uploads, 30/60s is the highest value that still preserves a 4× cost separation from cheap CRUD; do not exceed 60/60s without Cloudinary throughput/cost telemetry. |
| RL-4 | Conversation-specific `rateLimit()` 429s omitted `Retry-After`, unlike `rateLimitBy()` and the shared limiter. | `FIXED AND VERIFIED` | `rate-limit.middleware.ts:69-77`; `tests/rate-limit-middleware.test.ts` exercises allowed and over-limit paths. Thresholds and `ErrorCode.RATE_LIMIT_EXCEEDED` are unchanged. | Keep the header for parity; no further action needed. |
| RL-5 | Redis outage now converts every authenticated mutation into a server error, because the limiter is inside `authenticate()` and there is no degraded mode. | `REQUIRES PRODUCT DECISION` | `auth.middleware.ts:195-198,201-203`; `rate-limit.service.ts:26-29`; `core/cache/redis.ts:5-7,17-19` | Decide explicitly between fail-closed (current, security-preferred) and a narrowly scoped fail-open for the shared ceiling only, with metrics/alerts. Do not change auth, conversation, or socket limiters in the same decision. |
| RL-6 | Socket join/leave silently drops the request at 30/60s per user (log warning, no client signal). React realtime hooks emit join on every connect and leave on unmount, so rapid conversation switching can legitimately cross 30. | `REQUIRES PRODUCT DECISION` | `core/socket/socket.ts:195-216,298-320`; `features/communication/hooks/useWorkspaceCommunicationRealtime.ts:66-85,217-228`; `socket-rate-limit.ts:3-22` | Keep the 30/60s limits (they do not affect HTTP mutations). If telemetry shows legitimate drops, prefer client-side join deduplication over raising the limit; any threshold change needs product/UX sign-off. |
| RL-7 | Public auth and socket limits are stricter than the shared ceiling and protect different threats (credential stuffing and realtime abuse). | `FIXED AND VERIFIED` | `SECURITY_REPORT.md:118`; `auth.routes.ts:19-71,118-134`; `google.routes.ts:10-14`; `auth-rate-limit.middleware.ts:49-73`; `socket.ts:195-207,298-310` | Do not fold these into the shared bucket and do not raise their thresholds. Composite IP + account bucketing (`auth-rate-limit.middleware.ts:59-65`) must remain, since changing IP alone must not reset attempts against one account. |

## 5. Proposed differentiated policy (not applied)

| Operation class | Proposed ceiling | Scope/key | Rationale |
|---|---|---|---|
| General authenticated CRUD (workspace, project, agreement, negotiation, dispute, action-request, profile, session, event read, review approve/revision) | 120 / 60 s | Existing `AUTHENTICATED_MUTATION`, per DB user | Current behavior; no legitimate UI path reaches it. Keep as-is. |
| Conversation send / edit / delete / mark-read | 20 / 60 s per action type | Existing `SEND_MESSAGE`, `EDIT_MESSAGE`, `DELETE_MESSAGE`, `MARK_AS_READ` | Already binds before the shared ceiling; preserves chat abuse protection. |
| Conversation history reads | 60 / 60 s | Existing `GET_MESSAGES`, `GET_WORKSPACE_CONVERSATION`, `GET_PROJECT_CONVERSATION` | Reads do not consume the mutation bucket; keep independent. |
| Upload-bearing mutations (message attachments, project assets, asset append, submissions, avatar) | 20 / 60 s per user | Wire `UPLOAD_ATTACHMENTS` (or `authenticated-upload`) via `rateLimit()` after `authenticate()` | Cost asymmetry: one HTTP request can move hundreds of MB and trigger Cloudinary writes; today it costs the same as a read-receipt PATCH. |
| Public auth / OAuth | 5–30 / 900 s, IP + account where applicable | Existing `AUTH_*` | Independent threat model; no evidence to weaken. |
| Socket join / leave | 30 / 60 s per user, separate keys | Existing inline configs in `socket.ts` | Independent threat model; do not consume HTTP tokens. |
| Future bulk review / bulk invitation endpoints, if introduced | Server-side batch endpoint counting as one HTTP request, plus a dedicated 60/60s bucket | New config; requires product decision | Avoids driving per-item requests toward the 120 ceiling while retaining a tighter ceiling for a high-impact role action. Do not add a lower per-item limit until such a UI exists. |

## 6. What would change this assessment

- Product telemetry showing legitimate users or automation exceeding 120 authenticated mutations/minute (currently absent in-repo) would justify revisiting the general ceiling. Any such change should be a targeted exemption or a higher bucket for the specific workflow, not a global increase.
- Enabling a bulk-invite, bulk-review, or one-request-per-file upload UI would invalidate the "one request per workflow" analysis in section 3 and require re-running this review before changing thresholds.
- Production Redis/topology decisions (RL-5) and Cloudinary cost/throughput data (RL-3) are outside this repository and were not exercised; no live provider or authenticated E2E verification was performed.
