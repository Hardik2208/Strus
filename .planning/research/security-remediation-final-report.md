# Security & Bug Remediation Final Report

Date: 2026-11-28

Scope: Execution Module Parts 1–5 remediation pass across backend, frontend, contracts, deployment hygiene, and planning artifacts. Backend source/schema remained authoritative. All Parts 1–5 work was preserved; no commit, stage, push, merge, deploy, migration, schema change, production data write, credential rotation, bulk Cloudinary operation, or destructive command was performed.

Inventory: `.planning/research/security-remediation-inventory.md`. Manual handoff: `.planning/execution-manual-e2e-plan.md`.

## A. Executive summary

The audit and remediation pass is complete for the code-level fixes allowed within the task boundaries. The highest-impact confirmed issues were:

- Signed Cloudinary URLs were not actually expiring because `expires_at` is ignored by the SDK's URL builder. Delivery now uses a Cloudinary `auth_token`, with a fail-closed `CLOUDINARY_AUTH_TOKEN_KEY` requirement.
- Pending agreement invitees were treated as authorized project participants and valid plan participants. Project access, plan validation, execution readiness, and dispute creation now require `ACCEPTED` status.
- Concurrent plan creation, project status transitions, and submissions could race. These paths now claim their expected source state conditionally and return `409 CONFLICT` to losing requests.
- Submission timing and numbering were computed before upload and outside the write transaction. They are now recomputed inside the transaction from the claimed milestone state; `P2002` is mapped to the existing `409 SUBMISSION_UNDER_REVIEW` contract.
- New submission attachments are uploaded as authenticated Cloudinary resources, with server-generated public IDs, sanitized metadata, upload-loop cleanup, and authorized short-lived access URLs.
- Frontend execution errors now expose a working Retry action; deployment/secret hygiene was tightened without printing, rotating, staging, or untracking credentials.

Automated verification passed: backend typecheck, 78/78 backend tests, targeted backend ESLint with no errors (one pre-existing warning in the broader changed-file set), frontend typecheck, production build, lint with pre-existing warnings, 18/18 frontend tests, static API/route comparison, secret-literal checks, and `git diff --check`. A final changed-hunk review found four low-risk follow-ups (soft-delete guard, start-audit accuracy, narrowed `P2002` mapping, and PATCH response docs), all fixed and regression-tested. Integration, live-service, and manual E2E evidence remain unexecuted because no isolated PostgreSQL/Redis/Cloudinary harness was available. This report does **not** declare production readiness.

## B. Security findings

| ID | Finding | Status | Resolution / disposition |
|---|---|---|---|
| SR-FILE-01 | Signed URLs had no expiry | FIXED | Central auth-token helper; `CLOUDINARY_AUTH_TOKEN_KEY`; fail-closed URL generation; behavioral SDK test. |
| SR-AUTH-04 | Pending invitee had project access | FIXED | `invitationStatus` selected and required `ACCEPTED`; shared pure helper. |
| SR-AUTH-05 | Pending participants could enter plan; owner/admin mutation policy ambiguous | PARTIAL | Accepted-only validation, full accepted-participant coverage, atomic stage claim implemented. Owner/admin mutation policy remains product-gated. |
| SR-AUTH-06 | Pending participant could create dispute | FIXED | Dispute create context selects status; controller requires accepted assigned participant. |
| SR-FILE-02 | Submission attachments publicly fetchable | PARTIAL | New uploads are authenticated; legacy public objects require an approved migration/backfill and are not touched here. |
| SR-FILE-03 | MIME allowlist trusts multipart type and keeps `octet-stream` | BLOCKED | Stricter sniffing/text/SVG policy changes accepted file types; left for explicit product decision. |
| SR-FILE-04 | Upload parser could buffer more than service caps | PARTIAL | Multer count and total-byte guard now match backend caps; reverse-proxy/client body-limit alignment remains operational. |
| SR-FILE-05 | Failed upload loop leaked Cloudinary objects | FIXED | Already-uploaded objects are cleaned up; deletion uses `upload.resourceType` and authenticated type. |
| SR-FILE-06 | Raw filename/client extension persisted | FIXED | Filename sanitized; extension derived from server upload response and normalized at signing time. |
| SR-SEC-02 | Docker build context could bake secrets | PARTIAL | Broader `.dockerignore` exclusions added; file remains untracked and cannot be committed in this task. |
| SR-SEC-04 | Credentials embedded in `test-api.mjs` | FIXED | Script now reads `TEST_EMAIL`, `TEST_PASSWORD`, `TEST_DEVICE_ID`, and optional `TEST_API_URL` and fails fast. |
| SR-SEC-05 | DB/Redis published on all interfaces | PARTIAL | Dev compose bindings changed to loopback; production secret policy remains approval-gated. |
| SR-SEC-01 | Frontend `.env` tracked in history | BLOCKED | Ignore rules added, but untracking/staging/history cleanup is forbidden in this task. |
| Prior findings | Original/Part 1–5 statuses | Preserved | See inventory sections A/B; no status was silently upgraded without source evidence. |

No permissive fallback authorization was added. Redis remains cache-aside only, PostgreSQL remains authoritative, and every changed authorization decision is enforced in backend service/controller/repository code; frontend role checks remain UX-only.

## C. Correctness and reliability findings

| ID | Finding | Status | Resolution / disposition |
|---|---|---|---|
| SR-DATA-02 | Duplicate plan creation race | FIXED | Conditional setup-stage claim before milestone insert. |
| SR-DATA-03 | Submission race, stale timing/number, raw P2002 | FIXED | Transaction re-read, conditional milestone claim, recomputed timing/number, and `P2002` mapped only when the target is `[milestoneId, submissionNumber]`. |
| SR-DATA-05 | Activation status/first-milestone race | FIXED | Conditional project status update; readiness re-read; prior first-milestone conditional updates retained. |
| SR-DATA-06 | `order > current` could skip gaps | FIXED | Exact `currentOrder + 1` lookup with deterministic builder tests. |
| SR-DATA-07 | Accepted participants could be omitted from plans | FIXED | Coverage enforced in plan create/update and activation readiness. |
| SR-CON-01 | Root execution error had no retry | FIXED | `refetch` exposed from participant hook; root error renders Retry for project/plan/participant queries. |
| SR-REVIEW-01 | Conditional milestone claim omitted soft-delete guard | FIXED | Shared claim selector now requires `deletedAt: null`; pure selector test added. |
| SR-REVIEW-02 | Start audits derived from a pre-update read | FIXED | Claim first, re-read only rows scoped to actor/time, and emit no audits when zero rows were claimed. |
| SR-REVIEW-03 | Broad `P2002` remapping | FIXED | Conflict response limited to the submission-number unique target; pure constraint-target test added. |
| SR-REVIEW-04 | PATCH plan docs returned empty data | FIXED | Documentation now shows the mapped milestone array returned by the controller. |
| SR-DATA-01 | Soft-deleted milestones still occupy unique index | BLOCKED | Requires schema/index migration; not executed. |
| SR-DATA-04 | Completed milestones can be extended | BLOCKED | Requires approved terminal-state semantics/error contract. |
| SR-DATA-08 | Completion side effects bypass project helper | OPEN | Helper scope change remains gated by existing business semantics. |
| SR-DATA-09 | No durable outbox for post-commit events/cache | BLOCKED | Architecture decision required; no durable outbox added. |
| SR-CON-02 | `dependencies` accepted but not persisted/enforced | BLOCKED | Requires API/product decision; no phantom implementation added. |
| SR-FILE-07 | Inconsistent duplicate filename policy | BLOCKED | Requires canonical policy decision. |

## D. Changed files

Backend security/contracts:

- `strus-backend/src/core/config/schema.ts`
- `strus-backend/src/core/storage/cloudinary-access.ts` (new)
- `strus-backend/src/core/storage/cloudinary.service.ts`
- `strus-backend/.env.example`
- `strus-backend/.dockerignore` (untracked, modified)
- `strus-backend/src/modules/project/repositories/project.repository.ts`
- `strus-backend/src/modules/project/services/project-permission.service.ts`
- `strus-backend/src/modules/project/services/project.service.ts`
- `strus-backend/src/modules/project/utils/project-status.ts` (new)
- `strus-backend/src/modules/dispute/controllers/dispute.controller.ts`
- `strus-backend/src/modules/dispute/repositories/dispute.repository.ts`
- `strus-backend/src/modules/execution/utils/participant-access.ts` (new)
- `strus-backend/src/modules/execution/utils/execution-lifecycle.ts` (new)
- `strus-backend/src/modules/execution/utils/milestone-progression.ts`
- `strus-backend/src/modules/execution/utils/submission-workflow.ts`
- `strus-backend/src/modules/execution/repositories/execution.repository.ts`
- `strus-backend/src/modules/execution/repositories/submission.repository.ts`
- `strus-backend/src/modules/execution/services/execution-plan.service.ts`
- `strus-backend/src/modules/execution/services/execution.service.ts`
- `strus-backend/src/modules/execution/services/submission.service.ts`
- `strus-backend/src/modules/execution/middleware/submission-upload.middleware.ts`

Frontend/deployment:

- `strus-frontend/.gitignore`
- `strus-frontend/test-api.mjs`
- `strus-frontend/src/features/execution/hooks/useCurrentAgreementParticipant.ts`
- `strus-frontend/src/features/execution/pages/ProjectExecutionTab.tsx`
- `docker-compose.yml`

Tests:

- `strus-backend/tests/cloudinary-access.test.ts` (new)
- `strus-backend/tests/security-remediation.test.ts` (new)
- `strus-backend/tests/submission-workflow.test.ts`
- `strus-backend/tests/milestone-progression.test.ts`
- `strus-backend/tests/milestone-extension.test.ts`
- `strus-backend/tests/project-asset-workflow.test.ts`

Docs/planning:

- `docs/API/execution.md`
- `docs/API/project.md`
- `.planning/research/security-remediation-inventory.md`
- `.planning/execution-manual-e2e-plan.md`
- `.planning/research/security-remediation-final-report.md` (this report)

All current remediation hunks were reviewed for accidental scope, hardcoded data, `any` bypasses, `@ts-ignore`, empty catches, global cache clearing, and secret exposure. No source-string-only test was added; existing Part 5 static parity assertions were only adjusted where implementation order changed.

## E. Test evidence

Commands were run from their respective package directories.

### Unit and behavioral

- Backend: `npm test` — 78/78 pass, 0 fail. Includes the behavioral Cloudinary SDK test that parses a generated `__cld_token__` and asserts its expiry is approximately `now + 300s`, plus the three new pure tests for the Stage E hunk-review follow-ups.
- Frontend: `../strus-backend/node_modules/.bin/tsx --test tests/**/*.test.ts` — 18/18 pass, 0 fail. Includes the static 19/19 frontend-to-backend execution route contract check.

### Pure helper tests

- Only `ACCEPTED` invitations satisfy participant scopes; `null` and `PENDING` are denied.
- Every accepted participant must be covered by planned participant IDs.
- Setup-stage claim is limited to the expected `DRAFT` + stage selector.
- Project status transition is limited to the observed source status.
- Next milestone query is exactly `currentOrder + 1`.
- Upload extension normalization rejects path-like input; delivery mode distinguishes authenticated and legacy public IDs.
- Total upload guard rejects buffered payloads over 300 MB.
- Milestone state claim requires `deletedAt: null`.
- Started-first milestone re-read is scoped to the claiming actor and timestamp.
- Only the `[milestoneId, submissionNumber]` constraint target maps to the submission conflict response.

### Static verification

- Backend `npm run typecheck`: pass.
- Backend targeted ESLint on all changed backend source/test files: 0 errors; 1 pre-existing warning (`DisputeMapper` unused in `dispute.controller.ts`). A follow-up targeted pass over the Stage E helper/test files was clean.
- Frontend `npx tsc -p tsconfig.app.json --noEmit`: pass.
- Frontend `npm run build`: pass; pre-existing >500 kB chunk advisory only.
- Frontend `npm run lint`: 0 errors; 22 pre-existing warnings in unrelated files.
- Static API contract comparison: all 19 consumed frontend execution calls still match registered backend routes; docs were updated for authorization and conflict behavior without adding a new route or payload.
- Secret-literal scan of `test-api.mjs`: only `process.env.TEST_*` references remain.
- Compose static check: DB/Redis dev ports bound to `127.0.0.1`.
- `git diff --check`: pass.
- Graphify update: executed after source/doc edits using the installed Python module because the shell `graphify` binary is not on `PATH`.

### Integration

Not executed. No isolated PostgreSQL/Redis harness was available; configured `.env` targets live development services. DB-backed concurrency, cache-hit authorization, and transaction interleaving behavior remain `UNVERIFIED`.

### Live-service

Not executed. No live Cloudinary test credentials/configuration were available. Actual Cloudinary token acceptance, expiry enforcement, authenticated upload behavior, destroy behavior, and legacy URL reachability remain `UNVERIFIED`.

### Manual E2E

Not executed. Status remains `NOT EXECUTED`; handoff is below.

## F. Remaining risks

- Existing issued Cloudinary URLs and legacy public assets are not revoked by the new auth-token implementation. `CLOUDINARY_AUTH_TOKEN_KEY` must be configured in every environment or signed URL endpoints fail closed.
- Legacy public submission assets need an approved migration/backfill; no bulk Cloudinary operation or production data write was performed.
- DB-backed concurrency behavior is implemented but not integration-tested in this environment.
- Strict MIME sniffing and removal of the `octet-stream` wildcard are product-gated; disguised content remains a documented risk.
- Workspace OWNER/ADMIN plan mutation policy, active-milestone uniqueness, terminal revision state, dependencies, pagination, approval-comment persistence, asset-visibility updates, completion side-effect helper scope, and durable outbox remain gated by product/schema/architecture decisions.
- Frontend `.env` remains tracked; ignore rules do not remove existing index/history entries. Credential rotation and history cleanup require controlled operations and were not performed.
- `strus-backend/.dockerignore` and `docker-compose.prod.yml` changes remain untracked; committing them requires a separate approved staging step.
- Multer's 300 MB total guard runs after files are buffered into memory; up to 10×100 MB can be allocated before rejection. Reverse-proxy/client body limits were not aligned to reject earlier, so request-body exhaustion remains a `PARTIAL` risk.
- Pre-existing lint warnings and the Vite chunk-size advisory were not changed because they were outside remediation scope.
- Automated checks alone do not establish production readiness.

## G. Manual E2E handoff

Use the updated `.planning/execution-manual-e2e-plan.md` in an isolated staging/test environment only. Do not run against production data.

Priority handoff cases:

1. Configure `CLOUDINARY_AUTH_TOKEN_KEY`; open an authorized attachment/asset URL, wait past 300 seconds, and confirm expiry. In a nonproduction backend without the key, confirm fail-closed behavior instead of a permanent URL.
2. Verify a PENDING invitee cannot read project/execution data, create a dispute, or be accepted as a plan participant; verify the ACCEPTED participant can.
3. Script or browser-drive concurrent plan creates, submissions, and `DRAFT → ACTIVE` transitions; exactly one request should win per state and losers should receive `409 CONFLICT` with no orphaned rows/uploads.
4. Verify new submission attachments open only through the authorized access URL and are not reachable by direct permanent URL.
5. Force a project/plan query error on the Execution tab and use the new Retry action to restore the view.
6. Re-run cases 1–20 from the existing plan after any future schema migration, MIME-policy decision, or outbox/completion-helper change.

Stop after this handoff. No further implementation, deployment, migration, rotation, staging, or commit was performed.
