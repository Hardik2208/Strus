# Security Audit Follow-up and Remaining Defect Closure

Date: 2026-11-29
Baseline: `.planning/remediation/SECURITY_REPORT.md`
Detailed evidence: `.planning/remediation/followup/*.md`

All changes remain uncommitted. No commit, push, deployment, production migration, destructive database operation, credential revocation, Git history rewrite, Cloudinary asset migration, or authentication architecture change was performed.

Passing local tests are evidence of the listed local behavior only. This report does **not** declare Strus production-secure.

## Status vocabulary

| Status | Meaning |
|---|---|
| `FIXED AND VERIFIED` | Change is present and an executable local test or local HTTP request exercised the behavior. |
| `FIXED BUT NOT RUNTIME VERIFIED` | Change is present and covered by source/unit assertions, but the affected runtime path was not exercised. |
| `NOT FIXED` | Known issue remains with no change applied in this pass. |
| `REQUIRES PRODUCT DECISION` | Blocked on an owner decision about policy, semantics, UX, or acceptable thresholds. |
| `REQUIRES INFRASTRUCTURE ACCESS` | Blocked on production, provider, proxy, TLS, or authenticated browser/E2E access. |

## 1. Defects closed in this pass

### 1.1 Workspace creation validation — `FIXED AND VERIFIED`

- `WorkspaceController.create` now calls `createWorkspaceSchema.parse(req.body)` instead of casting `req.body` to a TypeScript DTO.
- Invalid bodies return the established structured response: HTTP `400`, `success: false`, `code: VALIDATION_ERROR`, and `errors` from `error.flatten()`.
- Unexpected fields are stripped by the existing Zod object schema; the server still owns `workspaceType: TEAM` and `ownerId`.
- Zod failures are logged as structured data instead of serializing the whole `ZodError` object.
- New tests: `tests/workspace-create-validation.test.ts`.
  - Unit cases: valid/trimmed input, missing fields, invalid values, stripped unexpected fields.
  - Docker HTTP case: `{}` and invalid values return `400 + VALIDATION_ERROR`; a valid body with unexpected fields returns `201` and a server-owned `TEAM` workspace.

### 1.2 Endpoint-specific rate-limit response parity — `FIXED AND VERIFIED`

- `rateLimit()` now sets `Retry-After` on `429`, matching `rateLimitBy()` and the shared mutation limiter.
- Thresholds and `ErrorCode.RATE_LIMIT_EXCEEDED` were not changed.
- New tests: `tests/rate-limit-middleware.test.ts` cover the allowed path and the over-limit `429 + Retry-After` path.

### 1.3 Verification executed

- Backend: typecheck clean, 195 tests / 185 pass / 10 skipped / 0 fail, lint 0 errors / 23 warnings, build clean, Prisma schema valid.
- Frontend: typecheck clean, 73/73 tests, lint exit `0` with warnings, production build succeeded. No frontend code changed after this gate.
- Docker integration rerun after the follow-up changes: 7/7 subtests passed across `security-tampering-http.test.ts`, `security-negotiation-idor.test.ts`, `security-mutation-rate-limit.test.ts`, and `workspace-create-validation.test.ts`.
- `docker compose config --quiet`: valid.
- Rebuilt frontend bundle scan from the baseline remains valid: 0 secret values, 0 private keys, 0 source maps across 222 checked files.

## 2. Dispute read authorization

`REQUIRES PRODUCT DECISION`

### Current behavior

| Endpoint | Current rule |
|---|---|
| `GET /api/v1/disputes/:disputeId` | `authenticate`, UUID parse, project resolution, then `ExecutionPermissionService.ensureExecutionAccess(projectId, userId)` before cache/service read. |
| `GET /api/v1/disputes/milestones/:milestoneId` | Same project-level execution-access check, then cached paginated list read. |

There is no dispute-party, milestone-assignment, reviewer, or role-specific guard. `ensureExecutionAccess` allows the project client, workspace `OWNER`/`ADMIN`, and any `ACCEPTED` agreement participant for the project, regardless of milestone assignment. It discards the computed viewer scope, so the milestone-scoped `canReadMilestone` helper is not used.

Both endpoints return free-text `reason` and `requestedResolution`. Cache keys are resource-keyed (`dispute:<id>`, `disputes:<milestone>:<page>:<limit>`), with no user/party scope. Authorization currently runs before cache lookup; any future narrowing must also run before cache access.

### Possible exposure

- An accepted professional assigned to milestone A can read milestone B's dispute details, including free text.
- A workspace `OWNER`/`ADMIN` who is not a project party can read all project disputes.
- Direct UUID manipulation bypasses UI milestone filtering.
- A dispute tied to a soft-deleted milestone can still resolve project access because those lookups do not filter `deletedAt`.
- `DisputeRepository.findAll` is an unfiltered helper with no current read-endpoint call site; wiring it without a scope would widen exposure.

### Available policy choices

1. Keep project-wide execution access.
2. Party-only reads: project client plus assigned milestone professional; owner must decide whether `OWNER`/`ADMIN` or reviewers count as parties.
3. Tiered visibility: metadata for all execution viewers, free text only for parties/reviewers.
4. Reviewer-defined access after an explicit role and assignment source are defined.

**Required owner decision:** one authoritative rule for both endpoints covering principal scope, included roles, field/lifecycle granularity, soft-deleted milestone handling, and reviewer assignment. No authorization change was made.

## 3. Cloudinary legacy exposure inventory

Detailed inventory: `.planning/remediation/followup/cloudinary-legacy-inventory.md`.

### Current state by category

| Category | New writes | Legacy/public exposure | Status |
|---|---|---|---|
| Avatars | Public `upload`, deterministic public ID `userId`, permanent `avatarUrl` returned and rendered directly. | Every non-null avatar URL is a working permanent public URL. | `REQUIRES PRODUCT DECISION` |
| Project assets | Authenticated objects, UUID public IDs, signed access after DB authorization. | Legacy public IDs outside `strus/projects/assets/authenticated/` fall back to `type: upload`; all rows still store `secure_url`. | `NOT FIXED` for legacy rows; `REQUIRES INFRASTRUCTURE ACCESS` for provider conversion. |
| Submission attachments | Authenticated objects, UUID public IDs, signed access after DB authorization. | Legacy public IDs outside `strus/submissions/authenticated/` fall back to `upload`; all rows still store `secure_url`. | `NOT FIXED` for legacy rows; `REQUIRES INFRASTRUCTURE ACCESS` for provider conversion. |
| Workspace communication attachments | Authenticated objects, UUID-style public IDs, empty stored URL, participant-authorized signed endpoint. | Any row with a non-empty `http(s)` URL is returned verbatim and reported as `expiresIn: 300`. | `NOT FIXED` |
| Project communication attachments | New attachment uploads are blocked before upload. | Legacy rows are not filtered by conversation type and use the same verbatim-URL endpoint. | `REQUIRES PRODUCT DECISION` for legacy access semantics. |
| Agreement-related files | No first-class agreement file table or URL field. Agreement-scoped project assets use `ProjectAssetVisibility`; UI renders public avatars. | Indirect exposure through project assets and avatars. | `REQUIRES PRODUCT DECISION` |

No permanent public Cloudinary URL exists in new API responses for assets, submissions, or new chat attachments. The database still stores permanent `secure_url` strings for new authenticated assets and submissions; those strings alone are not a working public fetch because the objects are `authenticated`.

### Migration plan — not executed

1. Read-only DB inventory classifies every row by table, public ID prefix, stored URL, resource type, and conversation/project context.
2. Add explicit `delivery_type` and `resource_type` columns; backfill once from current heuristics. Keep helpers only for audit/backfill.
3. Prove every authorized signed endpoint works for both rows and legacy markers; ensure `CLOUDINARY_AUTH_TOKEN_KEY` exists in every environment and preserve `auth_token.duration = 300`.
4. Remove direct legacy URL returns from `getMessageAttachmentUrl`, then remove runtime prefix heuristics from asset/submission URL issuance. Keep the frontend `openSafeUrl` HTTPS allowlist.
5. Invalidate project asset, message, and dispute-related caches during each batch.
6. For each legacy public object: create an authenticated copy with a server-generated public ID, verify signed access, update DB references, then delete the original public object.
7. Only after provider conversion succeeds, clear or replace stored permanent URL strings. Do not scrub first.
8. Decide soft-deleted asset retention before deleting provider objects.
9. Convert avatars last: add an authorized signed-avatar endpoint, update every profile/search/agreement render site, migrate objects, then clear `avatar_url`.
10. Verify old permanent URLs fail and signed URLs succeed; rehearse backup/copy and rollback with provider access.

No provider asset was migrated, deleted, or checked live.

## 4. Authentication security analysis

Detailed analysis: `.planning/remediation/followup/authentication-analysis.md`.

`REQUIRES PRODUCT DECISION`

| Topic | Current architecture | HttpOnly cookie model | Decision |
|---|---|---|---|
| XSS token theft | Access and refresh JWTs are in `sessionStorage`; any same-origin script can read and exfiltrate them. The 30-day refresh token enables takeover until replay revocation fires. | `HttpOnly` removes direct refresh-token theft, but XSS can still call APIs with an ambient cookie while the page is live. | Do not claim cookies eliminate XSS. Keep CSP/XSS work separate. |
| CSRF | Bearer tokens are not ambient; cross-site pages cannot attach them. CORS has `credentials: true` but no auth cookie is set or read. | Automatic cookie attachment makes CSRF defense mandatory for all mutations and refresh/logout. | Choose CSRF strategy before migration. |
| SameSite | Not applicable. | `Lax` recommended for same-site frontend/API; `Strict` may break top-level returns; `None` requires `Secure` and full CSRF. | Owner must decide topology. |
| Secure cookies | Not applicable. | Production requires `Secure`; local HTTP needs an env-gated exception. | Requires proxy/TLS verification. |
| CORS | Exact `FRONTEND_URL`, `credentials: true`, no wildcard. Static-only verification. | Browser client must opt in; CORS still does not prevent cookie sending. | Verify real production origin set. |
| Rotation/revocation | Conditional rotation, replay revoke, active-session checks, and socket disconnect already exist. | Preserve these controls. Add cookie clear/expire and stale-cookie retry semantics. | Do not weaken current controls. |
| Cross-tab | `sessionStorage` and single-flight are per-tab; no `BroadcastChannel`/`storage` event wiring. Logout in one tab leaves stale UI in others. | Cookie state is shared, which improves consistency but broadens compromise impact. | Decide shared-vs-per-tab semantics. |
| Compatibility | JSON tokens, Bearer header, JSON refresh body, socket handshake token are coherent today. | Requires changes to auth responses, `apiClient`, `authService`, `socketManager`, Google login, docs, and tests. Non-browser clients need a deliberate Bearer path. | Approve dual-read/dual-write transition if existing sessions matter. |

**Recommended choice:** phased hybrid target — refresh token in an `HttpOnly; Secure; SameSite=Lax` cookie, short-lived access token in JS memory only, CSRF protection on state-changing requests, and cross-tab logout/refresh events. Full HttpOnly access-token cookies require a stronger product case and larger CSRF/cross-origin surface.

## 5. Rate-limit policy validation

### Shared ceiling

The `120 requests / 60 seconds` per-user bucket applies after authentication to `POST`, `PUT`, `PATCH`, and `DELETE`. Reads do not consume it. Failed mutations do consume it. All sessions for one user share the bucket. The 121st request returned `429 + Retry-After` in an isolated HTTP test.

No current UI workflow reaches 120 authenticated mutations in 60 seconds. Uploads batch files into one request; chat has stricter `20/60s` per-action buckets; invitations, reviews, member changes, and notification reads are click-driven or server-batched. Socket join/leave has separate `30/60s` buckets and does not consume HTTP tokens. Public auth limits (`5–30/900s`, IP plus account) target credential stuffing and remain independent.

### Recommendations

- Keep `120/60s` for general authenticated CRUD. No evidence supports raising or removing it.
- Keep existing conversation `20/60s`, conversation-read `60/60s`, public-auth, and socket limits. Do not fold them into the shared bucket.
- Add a dedicated `20–30/60s` upload ceiling; one authenticated upload request can move hundreds of MB and trigger Cloudinary writes while currently costing the same as a read-receipt `PATCH`.
- Keep Redis fail-closed for now; explicitly decide whether availability warrants a narrowly scoped fail-open for the shared ceiling only, with metrics/alerts.
- Prefer socket-side join deduplication over raising socket thresholds if telemetry shows legitimate drops.

## 6. Browser security verification

### Actually executed

Read-only harness discovery only. No browser was launched, no authenticated session was created, no DevTools/network/storage inspection was performed, and no live provider or signed URL fetch was executed.

### Harness finding

No Playwright, Cypress, Puppeteer, Selenium, `playwright.config.*`, `cypress.config.*`, `e2e/`, or browser service exists in the repository. Existing `strus-frontend/tests` are Node source/pure-function tests. All browser checks below remain `REQUIRES INFRASTRUCTURE ACCESS`.

### Prepared scenarios

| Check | Status | Assertion summary |
|---|---|---|
| DevTools inspection | `REQUIRES INFRASTRUCTURE ACCESS` | No provider secrets, private keys, source maps, or raw auth headers in DevTools-visible strings; record known browser-readable tokens. |
| Network request/response exposure | `REQUIRES INFRASTRUCTURE ACCESS` | Bearer only to API origin; no tokens in URLs; no cross-account payloads or provider secrets in responses. |
| Browser storage | `REQUIRES INFRASTRUCTURE ACCESS` | Expected `sessionStorage` auth keys while logged in; no auth tokens in `localStorage`, cookies, IndexedDB, or service-worker cache; cleared on logout. |
| Frontend role tampering | `REQUIRES INFRASTRUCTURE ACCESS` | Changing `strus_dashboard_role` or unsigned JWT claims cannot obtain cross-role backend data. |
| Resource ID manipulation | `REQUIRES INFRASTRUCTURE ACCESS` | Cross-account IDs return `403`/`404` after cache warming; `x-user-id` spoofing does not widen scope. |
| Private file delivery | `REQUIRES INFRASTRUCTURE ACCESS` | Signed HTTPS URL only after authorization; no permanent public URL in DOM or API response. |
| Expired signed URL behavior | `REQUIRES INFRASTRUCTURE ACCESS` | Expired `auth_token` is rejected by Cloudinary and frontend retries via a fresh authorized URL. |
| Unauthorized socket subscriptions | `REQUIRES INFRASTRUCTURE ACCESS` | Non-party join is rejected; room scope and event schemas hold. |
| Logout and session revocation | `REQUIRES INFRASTRUCTURE ACCESS` | Logout clears local auth state and revokes DB session; other tabs must be checked. |
| Production console output | `REQUIRES INFRASTRUCTURE ACCESS` | Production build emits no token-bearing, provider-secret, or raw Axios error output. |

Prerequisites: isolated staging stack, separate Client and Professional fixtures, real production build, configured Cloudinary test credentials, CORS/socket origin alignment, access-controlled artifacts, and disposable test data.

## 7. Final security decision register

### `FIXED BUT NOT RUNTIME VERIFIED`

| Finding | Severity | Current evidence | Exploit scenario | Required owner decision | Recommended choice | Effort | Verification requirements |
|---|---|---|---|---|---|---|---|
| Broad route/resource authorization matrix | Medium | Static review across modules; executable unit coverage for submission ownership, attachment URLs, participant scopes, invitations, workspace deletion hierarchy. | A missed route could expose or mutate another tenant's resource. | Accept static-only residual risk or schedule runtime matrix. | Fund a two-account HTTP matrix over all cross-tenant routes. | 3–5 dev-days. | Positive owner/project party, negative outsider, anonymous, spoofed header, cache-warm case per endpoint. |
| Production console logging | Low | Five `console.error` sites replaced by development-gated `logDevError`; source assertions pass. | Production console could expose raw error/request details. | None beyond accepting source-level evidence. | Keep gate; capture production browser console later. | <1 day. | Production-build browser console capture during authenticated flow. |
| Socket join/leave and Redis broadcast validation | Medium | UUID/room/event schemas, `socketRateLimit()`, parser tests pass. | Forged room or event payload could subscribe to another conversation. | None for code; threshold decision listed below. | Keep validation; add live negative socket test. | 1–2 days. | Non-party join, malformed payload, cross-room broadcast, rate-limit behavior. |
| Helmet/CSP baseline and error stack leakage | Medium | Helmet defaults observed live; generic `500`; CORS allowlist reviewed statically. | Weak static-host CSP or production origin mismatch could expose data. | Confirm production origin and static-host header owner. | Keep backend defaults; set host-level CSP. | Config-only plus infra. | Live production headers and CORS preflight from real origin. |
| Cloudinary signed delivery and DB authorization | High | Backend-only secrets, 300s auth tokens, DB checks before URL issuance, UUID IDs, unit tests. | Missing DB check or live provider ACL gap could expose private files. | Confirm Cloudinary ACL/auth-token configuration. | Keep current design; add provider and browser verification. | 1–2 days plus provider access. | Live signed URL, outsider denial, expired token rejection, ACL inspection. |
| New attachment upload prohibition for project conversations | Medium | `areAttachmentsAllowedForConversation` blocks new project-chat uploads; source tests. | A future bypass could create public attachments in project chats. | Decide whether legacy project-chat attachments remain readable. | Keep new-write prohibition. | Included in file migration. | HTTP upload attempt on project conversation returns denial. |

### `NOT FIXED`

| Finding | Severity | Current evidence | Exploit scenario | Required owner decision | Recommended choice | Effort | Verification requirements |
|---|---|---|---|---|---|---|---|
| Legacy message attachments returned verbatim | High | `getMessageAttachmentUrl` returns stored `http(s)` URL and reports `expiresIn: 300`; frontend can prefer `attachment.url`. | Anyone with a leaked/permanent URL can fetch the file without authorization. | None to stop direct return; policy needed for provider conversion and project-chat legacy rows. | Route all rows through the authorized signed endpoint before provider conversion. | 1–2 days code plus migration. | Legacy and new rows: authorized `200`, outsider `403`/`404`, no direct URL in response/DOM. |
| Legacy project asset and submission fallbacks | High | Public ID prefix decides `upload` vs `authenticated`; old URL strings still stored. | A guessed or leaked permanent URL bypasses backend authorization. | Approve migration window and retention policy. | Explicit delivery state; convert provider objects; scrub URLs only after success. | 3–5 days plus provider rehearsal. | Old URL fails, signed URL succeeds, cached payloads contain no URL/publicId. |
| Permanent `secure_url` strings in new authenticated file rows | Low | Project/submission DB rows store Cloudinary `secure_url`; API mappers omit it. | A future mapper/repository regression could leak the string; the object is currently authenticated. | Accept or scrub stored strings. | Set new rows to empty/sentinel values once URL issuance no longer needs them. | <1 day plus backfill. | Mapper and DB assertions; signed URL still works. |
| Soft-deleted milestone dispute lookup | Medium | Dispute project/milestone lookup does not filter `deletedAt`; comparable negotiation lookup does. | A user with project access reads a dispute hidden with its milestone. | Define whether soft-deleted milestone disputes remain readable. | Filter `deletedAt` if hidden means inaccessible. | <1 day. | Positive visible case, negative soft-deleted case, cache invalidation check. |
| Unfiltered `DisputeRepository.findAll` helper | Low | No project/party predicate; no current read-endpoint call site. | Future wiring without scope creates broad exposure. | None unless product wants a bulk export. | Keep unused or add mandatory scope argument. | <1 day. | Static call-site assertion; scoped query test if used. |

### `REQUIRES PRODUCT DECISION`

| Finding | Severity | Current evidence | Exploit scenario | Required owner decision | Recommended choice | Effort | Verification requirements |
|---|---|---|---|---|---|---|---|
| Dispute read scope | High | Both GETs use project-level `ensureExecutionAccess`; free-text fields returned; resource-keyed cache. | Cross-milestone professional or workspace admin reads another party's dispute text. | Authoritative scope: project-wide, party-only, tiered, or reviewer-defined; roles, fields, lifecycle, soft-deleted milestones. | Party-only for full text; metadata-only for other execution viewers. | 2–4 days. | Two/multi-account HTTP tests per endpoint before cache access; cache-key or authorization assertions. |
| Dispute reviewer eligibility, publication, continuation, status vocabulary | Medium | Reviewer rules unresolved; `RESOLVED` intentionally not added. | Wrong principal publishes or resumes a dispute. | Define reviewer source, publication, continuation semantics, and status terms. | Minimal explicit reviewer assignment; no implicit admin eligibility. | 3–5 days. | State-machine tests for every role and transition. |
| Browser-accessible JWT vs cookie/session architecture | High | Tokens in `sessionStorage`; Bearer header; JSON refresh; backend rotation/revocation present. | XSS steals a 30-day refresh token and takes over the session. | Credential model, SameSite/topology, CSRF strategy, non-browser client policy, session-migration compatibility. | Hybrid: HttpOnly refresh cookie, in-memory access token, CSRF, cross-tab channel. | 5–10 days plus infra. | Backend cookie/CSRF tests, frontend storage tests, two-tab browser tests, XSS simulation, production TLS verification. |
| Cross-tab logout/refresh synchronization and stale refresh revocation | Medium | `sessionStorage` and single-flight are per-tab; no cross-tab channel. | Logout in one tab leaves stale authenticated UI; stale rotation can revoke a live session. | Shared logout, rotation propagation, stale-tab recovery, cookie sharing acceptability. | `BroadcastChannel`/storage events plus 401 retry path. | 1–2 days. | Two-tab login, refresh, logout, stale-token tests. |
| Avatar public delivery | Medium | Public `upload`, deterministic ID, permanent `avatarUrl` in profile/search/agreement UI. | Anyone with a profile can fetch the image indefinitely, even if access is later revoked. | Who may view avatars after conversion, including unauthenticated users. | Signed-avatar endpoint and authenticated objects; update all render sites. | 3–5 days plus migration. | Old URL fails; signed URL works; every render site uses authorized fetch. |
| Legacy project-conversation attachment semantics | Medium | Legacy rows not filtered by conversation type; verbatim URL endpoint. | A former project participant with a stored URL keeps access. | Whether legacy project-chat attachments remain readable and by whom. | Apply project conversation participation checks; no workspace-only assumption. | 1–2 days. | Positive/negative project participant and outsider tests. |
| Project asset soft-delete retention | Medium | Soft delete retains Cloudinary object. | Deleted assets remain fetchable if a URL was copied. | Retention period and deletion authority. | Delete provider object after retention; keep audit metadata only. | 1–2 days plus provider access. | Signed URL fails after delete; provider object absence verified. |
| Dedicated upload rate-limit threshold | Medium | `UPLOAD_ATTACHMENTS` config exists but is not wired; uploads can be hundreds of MB per request. | A single user repeatedly triggers costly uploads within the 120/60s ceiling. | Approve `20` or `30` per 60s and any exception workflow. | `20/60s` per user in addition to shared ceiling. | <1 day. | Unit and HTTP tests for upload bucket; ensure normal UI path unaffected. |
| Redis fail-closed for shared mutations | Medium | Redis error propagates from `authenticate()` to a server error. | Redis outage blocks all authenticated mutations. | Accept fail-closed or narrowly fail-open the shared ceiling with alerts. | Keep fail-closed; add monitoring before any exception. | Config/ops decision. | Redis outage simulation and alert verification. |
| Socket join/leave threshold | Low | Silent drop at `30/60s`; no client signal. | Rapid legitimate switching loses room membership. | Keep threshold or approve client dedupe/raise after telemetry. | Keep `30/60s`; add client join dedupe. | 1–2 days. | Live socket telemetry and repeated-switch test. |
| Workspace invitation role policy | Medium | Docs say OWNER-only; code permits OWNER/ADMIN. | An admin invites a member contrary to documented policy. | Authoritative invitation role. | Align docs and code to approved role. | <1 day. | Role matrix test for invite endpoint. |
| `publishActionRequestExpired` actor gap | Medium | Expiration publication needs `createdById`; `ActionRequest` has no actor field. | Expiration event cannot attribute actor correctly. | Add actor field or change publication contract. | Add server-owned actor field with migration. | 2–3 days plus migration. | Event payload test and migration rehearsal. |
| Payments, escrow, funding, ledger semantics | High | No authoritative product rules available. | Incorrect money movement or ledger state. | Define all money/state rules before enforcement. | Do not implement payments until rules are signed off. | Unknown until scoped. | Domain-spec tests and migration rehearsal. |
| `ExecutionService.ensureProjectReady` TODOs | Medium | Milestone specifications, dependencies, and project asset readiness checks unresolved. | Execution starts with incomplete prerequisites. | Define readiness rules. | Implement explicit server-side readiness gate. | 2–4 days. | State-transition tests for each prerequisite. |
| Frontend `zod` advisory | Medium | One high advisory needs a major upgrade; backend production audit reports 0 vulnerabilities. | Known vulnerable dependency path could be exploited in browser. | Approve major-version compatibility work. | Upgrade in a dedicated change with full frontend gates. | 1–3 days. | Dependency audit plus full frontend tests/build. |
| Tracked frontend `.env` hygiene | Low | Tracked file contains only a public Google OAuth client ID. | Public ID exposure is expected, but file hygiene encourages future secrets. | Remove from index/history or keep with explicit policy. | Keep values public-only and add `.env.example`; do not add secrets. | <1 day. | Secret scan before/after. |

### `REQUIRES INFRASTRUCTURE ACCESS`

| Finding | Severity | Current evidence | Exploit scenario | Required owner decision | Recommended choice | Effort | Verification requirements |
|---|---|---|---|---|---|---|---|
| Legacy Cloudinary object conversion | High | Four fallback paths and stored public URLs identified; no provider call made. | Permanent public URLs outlive authorization. | Approve provider window, rollback, and deletion authority. | Batch convert, verify, update DB, then delete originals. | 3–5 days plus rehearsal. | Read-only inventory counts, old-URL failure, signed-URL success, rollback rehearsal. |
| Live Cloudinary delivery/expiry verification | High | Auth-token options and generated URL assertions pass locally; no live fetch. | Provider ACL or token config differs from local assumptions. | Grant isolated Cloudinary test credentials. | Verify in staging before production. | 1 day. | Fetch signed URL, wait for expiry, outsider denial, ACL inspection. |
| Authenticated browser/E2E harness and all ten browser checks | High | No harness exists; all browser checks unexecuted. | Browser-only issues remain invisible to HTTP tests. | Fund isolated staging harness and separate Client/Professional fixtures. | Add Playwright-style project and run the prepared scenarios. | 3–5 days. | Traces, storage snapshots, console logs, network assertions; artifacts access-controlled. |
| Trusted proxy, TLS/HSTS enforcement, static-host CSP | High | Backend header defaults exist; host/proxy behavior not observed. | Secure cookies/HSTS/CSP assumptions fail in production. | Identify header owner and proxy trust configuration. | Enforce TLS/HSTS/CSP at the edge. | Infra-dependent. | Live headers from production origin; proxy trust test. |
| Redis network hardening | Medium | Loopback-bound locally; production topology unknown. | Unauthorized Redis access can invalidate rate limits or cache controls. | Approve network ACL/AUTH/TLS topology. | Private network plus AUTH/TLS where supported. | Infra-dependent. | Network reachability and auth tests. |
| Production migration rehearsal | High | Local migrations current; dev baseline only. | Migration fails or corrupts existing production data. | Approve backup/copy rehearsal and rollback. | Rehearse on copy before production. | Infra-dependent. | Backup, migration, verification, rollback, `_prisma_migrations` reconciliation. |
| Live SMTP/Brevo, Google OAuth, and production-provider verification | Medium | Static review only. | Email/OAuth/provider configuration mismatch breaks flows or leaks data. | Grant isolated provider test access. | Verify in staging before production. | 1–2 days. | Send/login flows and provider-side configuration checks. |
| Git history secret remediation | Medium | Working-tree and rebuilt-bundle scans found no private secret; historical public client ID exists. | Historical exposure cannot be undone by code alone. | Authorize credential revocation/history rewrite; neither was authorized. | Rotate only if the owner treats the public ID as sensitive; avoid rewrite unless required. | Infra/owner decision. | Post-rotation scan and access review. |

## 8. Conclusion

The independently fixable defects identified in this follow-up are closed: workspace creation now enforces runtime validation with the established structured error contract, and endpoint-specific rate limits now return `Retry-After`. Local static, unit, and Docker HTTP evidence is recorded above.

Dispute visibility, credential architecture, legacy file exposure, differentiated rate-limit thresholds, and all browser/production-provider behavior remain bounded by the decision and access gates above. No production security claim is made.
