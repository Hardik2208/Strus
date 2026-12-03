# Security Hardening Audit

Date: 2026-11-29
Scope: `Strus` monorepo (backend, frontend, local Compose stack). All work remains uncommitted.

Follow-up and decision register: `.planning/remediation/SECURITY_FOLLOWUP_REPORT.md`.

No commit, push, deployment, production migration, destructive database operation, history rewrite, or credential revocation was performed.

## Status vocabulary

| Label | Meaning used in this report |
|---|---|
| `FIXED AND VERIFIED` | Change is present and an executable local test or local HTTP request exercised the behavior during this audit. |
| `FIXED BUT NOT RUNTIME VERIFIED` | Change is present and covered by source/unit assertions, but the affected production-like runtime path was not exercised. |
| `NOT FIXED` | Known issue remains with no change applied in this pass. |
| `REQUIRES PRODUCT DECISION` | Work is blocked on an owner decision about policy, semantics, UX, or acceptable thresholds. |
| `REQUIRES INFRASTRUCTURE ACCESS` | Work or verification is blocked on production, provider, proxy, TLS, or authenticated browser/E2E access. |

Passing tests are necessary evidence, not proof that Strus is secure. This report explicitly does **not** declare Strus production-secure.

## Stage 4 evidence

### Local stack

- `strus-backend`, `strus-postgres`, and `strus-redis` healthy.
- `strus-migrate-dev` exited `0`.
- `GET /api/v1/health/ready` returned `200`.
- `prisma migrate status`: `Database schema is up to date!` (8 migrations).
- `docker compose config --quiet`: valid.

### Backend gates

- `npx tsc --noEmit`: clean.
- `npm test`: 195 tests, 185 pass, 10 skipped, 0 fail.
- `npm run lint`: 0 errors, 23 pre-existing warnings.
- `npm run build`: clean.
- `npx prisma validate`: schema valid.
- Live `/api/v1/health/live` headers include Helmet defaults plus `Permissions-Policy: accelerometer=(), camera=(), geolocation=(), microphone=(), payment=(), usb=()`.
- A 200 KB JSON body to `/api/v1/auth/login` returned `413` after the body-limit error mapping change.
- Four unit tests exercise the shared mutation limiter directly: reads do not consume the bucket, POST/PUT/PATCH/DELETE share one user-scoped bucket, over-limit requests return `429` with `Retry-After`, and unauthenticated mutations fail closed.
- Workspace creation now parses `createWorkspaceSchema`; unit tests cover valid/trimmed input, missing fields, invalid values, and stripped unexpected fields. A Docker HTTP test proved `400 + VALIDATION_ERROR` for bad bodies and `201` with server-owned `TEAM` type for a valid body containing unexpected fields.
- Endpoint-specific `rateLimit()` now sets `Retry-After` on `429`, matching `rateLimitBy()` and the shared mutation limiter; two unit tests cover the allowed and over-limit paths.
- Four Docker integration test files were rerun together after the follow-up changes: 7/7 subtests passed (tampering, negotiation IDOR, mutation rate limit, workspace validation).

### Frontend gates

- `npx tsc --noEmit -p tsconfig.app.json`: clean.
- `npm test`: 73 tests, 73 pass.
- `npm run lint`: exit `0` with warnings.
- `npm run build`: succeeded; Vite emitted the existing large-chunk warning.

### Two-account tampering tests

Both tests ran inside the backend container with `STRUS_SECURITY_INTEGRATION=1`, created isolated accounts and data, and cleaned up afterward.

- `tests/security-tampering-http.test.ts`
  - Positive: workspace owner read returned `200`.
  - Negative: authenticated non-member read by workspace ID returned `404`.
  - Negative: member and audit routes returned `404` for the non-member.
  - Tampering: `x-user-id` spoofing did not widen `/workspaces` scope.
  - Negative: anonymous request returned `401`.
- `tests/security-negotiation-idor.test.ts`
  - Three accounts: project client, assigned professional, and an accepted professional assigned to another milestone.
  - Positive: client and assigned professional read both negotiation endpoints with `200`.
  - Negative: the other accepted professional received `404` on both detail and milestone-list endpoints despite passing project-level access.
  - Tampering: `x-user-id` spoofing still returned `404`.

### Authenticated mutation rate-limit HTTP test

`tests/security-mutation-rate-limit.test.ts` ran inside the backend container with `STRUS_SECURITY_INTEGRATION=1` and created an isolated account, device, session, and token.

- 120 authenticated `DELETE /auth/sessions/<missing-id>` requests reached the controller and returned `404`.
- The 121st request returned `429` with a positive `Retry-After` header before reaching the controller.
- The test user and Redis bucket were isolated by a random user ID; test rows were deleted afterward.

### Bundle and secret scan

After rebuilding `strus-frontend/dist`:

- 17 secret values from local env files were checked across 222 frontend source/dist files: 0 leaked values.
- Private-key pattern hits: 0.
- Frontend source-map files: 0.
- Dangerous HTML sinks (`dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `eval(`, `new Function(`) in `strus-frontend/src`: 0.
- Only the public Google OAuth client ID was found in the tracked frontend env file and in one historical commit; no private frontend secret was found in source or bundle. Credential revocation and history rewrite were not authorized.

### Cloudinary and file access audit

- Cloudinary secrets remain backend-only.
- New delivery uses a backend-generated Cloudinary auth token with a 300-second TTL.
- Authorization is checked against PostgreSQL before project asset, submission attachment, and message attachment URLs are issued.
- New uploads use server-generated UUID public IDs.
- API responses for new project/submission metadata omit permanent Cloudinary URLs and public IDs; the database rows still store Cloudinary `secure_url` strings even though the objects themselves are authenticated.
- Legacy public URLs remain a separate policy decision; no live Cloudinary API calls were made.

## Findings and dispositions

| Area | Evidence and current state | Status |
|---|---|---|
| Negotiation detail/list read IDOR | `GET /negotiation/:negotiationId` and `GET /negotiation/milestones/:milestoneId/negotiations` now resolve party context and enforce `isNegotiationParty` before cache or service reads. `findMilestoneForPartyCheck` supplies project client and assigned professional IDs. Local HTTP test proved `200` for both parties and `404` for an accepted professional assigned to another milestone. | `FIXED AND VERIFIED` |
| Workspace detail/member/audit IDOR | Services resolve membership before cache hits; request-specific roles are applied to cached responses. Local two-account HTTP test proved owner `200`, outsider `404`, spoofed-header list did not leak, anonymous `401`. | `FIXED AND VERIFIED` |
| Broader route/resource authorization matrix | Static review covered workspace, project, agreement, execution, submission, asset, communication, event, dashboard, user profile, session, and action-request paths. No additional high/critical bypass was found. Automated unit coverage exists for submission ownership, attachment URLs, participant scopes, invitation listing, and workspace deletion hierarchy; the full matrix was not exercised over HTTP. | `FIXED BUT NOT RUNTIME VERIFIED` |
| Dispute read scope | `GET /disputes/:disputeId` and `GET /disputes/milestones/:milestoneId` currently require project-level access but do not restrict reads to dispute parties. Intended read principals are unspecified. | `REQUIRES PRODUCT DECISION` |
| Unsafe browser URL rendering | `safe-url.ts` accepts only plain HTTPS URLs without credentials; file links and previews use `openSafeUrl`/`isSafeHttpsUrl` and `referrerPolicy="no-referrer"`. Executable tests cover positive and negative URLs and source wiring. No authenticated browser harness was used. | `FIXED AND VERIFIED` |
| Token-bearing production console logging | Five production `console.error` sites were replaced with development-gated `logDevError`. Source assertions check that raw Axios errors are not logged in production paths. Browser console output was not captured. | `FIXED BUT NOT RUNTIME VERIFIED` |
| Upload MIME/content sniffing | Shared magic-byte/MIME validator is applied to avatars, project assets, submissions, and message attachments. Text MIMEs reject NUL/binary content; undetectable binary formats require an explicit generic MIME. Three executable validator tests pass. No live Cloudinary upload was performed. | `FIXED AND VERIFIED` |
| Socket join/leave and Redis broadcast validation | Conversation IDs are UUID-validated; Redis broadcasts are Zod-validated and restricted to `user|workspace|conversation:<uuid>` rooms and known socket events; `socketRateLimit()` is applied to join/leave. Executable parser tests pass; no live socket client harness was used. | `FIXED BUT NOT RUNTIME VERIFIED` |
| Explicit JSON/form body limit and error mapping | `express.json` and `express.urlencoded` are pinned to `100kb`; `entity.too.large` maps to `413` instead of a generic `500`. Unit test and live 200 KB request both produced `413`. | `FIXED AND VERIFIED` |
| API `Permissions-Policy` | Dedicated middleware sets a restrictive policy. Live response header was observed on `/api/v1/health/live`. | `FIXED AND VERIFIED` |
| Helmet/CSP baseline and error stack leakage | Helmet defaults were observed in live response headers. Error middleware returns generic `500` for unknown errors; no stack-trace response path was found in static review. CORS allowlist was verified statically, not against a production origin set. | `FIXED BUT NOT RUNTIME VERIFIED` |
| Cloudinary signed delivery and DB authorization | Backend-only secrets, auth-token URLs with 300-second TTL, DB authorization before URL issuance, and server-generated UUID public IDs are present and covered by backend unit tests. No live Cloudinary provider verification was performed. | `FIXED BUT NOT RUNTIME VERIFIED` |
| Public avatar and legacy public file policy | Avatars and legacy project/message attachment rows can still use permanent public URLs. Whether to migrate or keep them is a policy decision. | `REQUIRES PRODUCT DECISION` |
| Legacy Cloudinary object migration | Migrating existing Cloudinary objects to private/authenticated delivery requires provider credentials and a rehearsed data migration. | `REQUIRES INFRASTRUCTURE ACCESS` |
| Project asset soft-delete retention | Soft-deleted rows retain Cloudinary objects; retention/deletion policy is unspecified. | `REQUIRES PRODUCT DECISION` |
| Browser-accessible JWT vs HttpOnly cookie/session architecture | Access and refresh tokens remain browser-accessible. Moving to HttpOnly cookies or sessions affects CSRF, CORS, and client storage architecture. | `REQUIRES PRODUCT DECISION` |
| Cross-tab logout/refresh synchronization and stale refresh revocation | Local single-flight refresh was added, but cross-tab logout propagation and stale/rotated refresh-token handling across tabs are unchanged. | `REQUIRES PRODUCT DECISION` |
| Workspace invitation role policy | Docs describe OWNER-only invitations while code permits OWNER/ADMIN. The authoritative rule needs an owner decision. | `REQUIRES PRODUCT DECISION` |
| Dispute reviewer eligibility, publication, continuation, and status vocabulary | Reviewer assignment, resolution publication, continuation semantics, and status terms remain unresolved. `RESOLVED` was intentionally not added. | `REQUIRES PRODUCT DECISION` |
| `publishActionRequestExpired` actor gap | Expiration publication needs `createdById`, but `ActionRequest` has no actor field. A schema/product decision is required. | `REQUIRES PRODUCT DECISION` |
| Payments, escrow, funding, and ledger semantics | No authoritative product rules were available to enforce these flows securely. | `REQUIRES PRODUCT DECISION` |
| `ExecutionService.ensureProjectReady` TODOs | Milestone specifications, dependencies, and project asset readiness checks remain explicitly unresolved. | `REQUIRES PRODUCT DECISION` |
| Frontend `zod` advisory | One high advisory requires a major-version upgrade; backend production audit reports 0 vulnerabilities. Upgrade compatibility needs approval. | `REQUIRES PRODUCT DECISION` |
| Broad authenticated HTTP mutation rate limiting | `authenticate()` now applies a shared `120 requests / 60 seconds` user-scoped bucket to POST/PUT/PATCH/DELETE after the user is resolved. Endpoint-specific auth, conversation, and socket limits still apply in addition. Executable unit tests and an isolated HTTP test proved the 121st mutation returns `429` with `Retry-After`. | `FIXED AND VERIFIED` |
| Workspace create request validation | `WorkspaceController.create` now parses `createWorkspaceSchema` instead of casting `req.body`; `ZodError` uses the established `400 + VALIDATION_ERROR` structured response. Unit and Docker HTTP tests cover valid/trimmed input, missing fields, invalid values, and stripped unexpected fields. Zod validation errors are logged as structured data. | `FIXED AND VERIFIED` |
| Endpoint-specific rate-limit `Retry-After` | `rateLimit()` now sets `Retry-After` on `429`; thresholds and error codes are unchanged. Two unit tests exercise allowed and over-limit paths. | `FIXED AND VERIFIED` |
| Dedicated upload rate-limit threshold | `RATE_LIMITS.UPLOAD_ATTACHMENTS` exists but is not wired to upload routes. A cost-aware ceiling of 20–30/60s is justified by multi-hundred-MB uploads, but the threshold and workflow exceptions need owner approval. | `REQUIRES PRODUCT DECISION` |
| Trusted proxy, TLS/HSTS enforcement, and frontend/static-host CSP | Backend HSTS/CSP headers exist, but deployment trust, TLS termination, and static-host headers are owned by the hosting layer. | `REQUIRES INFRASTRUCTURE ACCESS` |
| Redis network hardening | Redis is loopback-bound in local Compose; production network ACLs, AUTH/TLS, and topology are outside this repository. | `REQUIRES INFRASTRUCTURE ACCESS` |
| Production migration rehearsal | Local migrations are current, but backup/copy rehearsal, existing-data upgrade, rollback, and `_prisma_migrations` reconciliation outside dev require production access. | `REQUIRES INFRASTRUCTURE ACCESS` |
| Live provider and authenticated browser/E2E verification | No live SMTP/Brevo, Cloudinary, Google OAuth, production-provider, or authenticated browser/E2E verification was performed. | `REQUIRES INFRASTRUCTURE ACCESS` |
| Git history secret remediation | Working-tree and rebuilt-bundle scans found no private secret. Credential revocation and history rewrite were not authorized. | `REQUIRES INFRASTRUCTURE ACCESS` |
| Tracked frontend `.env` hygiene | The tracked file contains only a public Google OAuth client ID. Removing it from the index/history affects workflow and was not authorized. | `REQUIRES PRODUCT DECISION` |

## IDOR and tampering test plan used

The local test plan followed a boundary-crossing model rather than relying on frontend visibility:

1. Create at least two isolated accounts with real PostgreSQL-backed users, devices, and sessions.
2. Sign short-lived access tokens from the backend JWT utility; do not trust request bodies or headers for identity.
3. Resource reads:
   - Positive: owner/client/assigned professional receives `200`.
   - Negative: authenticated non-party receives `404` or `403` depending on the endpoint contract.
   - Negative: anonymous receives `401`.
   - Tampering: change path IDs to another account's resource.
   - Tampering: add `x-user-id`/identity-style headers and confirm scope is unchanged.
   - Cache: authorize before cache lookup so a cached payload cannot cross party boundaries.
4. Mutation reads:
   - Confirm state transitions remain backend-owned and that duplicate responses do not apply domain work twice.
   - Confirm attachment URLs are issued only after PostgreSQL-backed authorization.
5. Cleanup removes all test-created rows; no unrelated application data was changed.

## Conclusion

The audited local changes remove the identified negotiation read IDOR, add a user-scoped authenticated mutation ceiling, and address several browser-delivered/request-boundary weaknesses. The executable evidence above is bounded to the local environment.

The remaining rows in the findings table are blockers to a production security conclusion. No claim of complete safety or production readiness is made from the passing gates alone.
