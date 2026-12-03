# Testing Patterns

**Analysis Date:** 2026-11-27

> Navigation/context record only. Query Graphify first per `AGENTS.md`; authoritative context is `graphify-out/GRAPH_REPORT.md`, `README.md`, `strus-backend/README.md`, `strus-frontend/README.md`, the package manifests, and the per-module guides in `docs/API/*.md`. Do not recreate architecture, domain, API, or database docs here.

## Test Framework

**Runner:**
- No automated test runner is configured in `strus-backend/package.json` or `strus-frontend/package.json`: no `test` script and no Jest/Vitest/Mocha/Playwright dependency.
- No `*.test.*` or `*.spec.*` files were found under `strus-backend/src/` or `strus-frontend/src/`, and no Jest/Vitest/Playwright config was detected.
- Existing validation is compile-time (`tsc`), lint, two ad hoc frontend API scripts, one stateful backend verification script, and doc-driven manual acceptance checks.

**Assertion Library:**
- Not detected. Ad hoc scripts use `if (...) throw new Error(...)` and `console.log`, e.g. `strus-backend/verify-phase2-assets.ts`.

**Run Commands:**
```bash
# Backend (from strus-backend/)
npm run typecheck        # tsc --noEmit
npm run build            # tsc; writes dist/
npm run lint             # eslint .
npm run format:check     # prettier --check .

# Frontend (from strus-frontend/)
npm run build            # tsc -b && vite build; writes dist/
npm run lint             # oxlint
npm run preview          # serve built assets

# Local stack (from repository root)
docker compose up --build
```
These commands were read from the manifests; no build, lint, or test command was executed during this read-only mapping.

**Known config gaps (evidenced, not fixed here):**
- Backend declares `npm run lint` but no ESLint config file was detected in `strus-backend/` outside `node_modules`; verify lint setup before relying on it.
- Frontend has no `typecheck` script; type checking currently happens as part of `npm run build`.
- `strus-frontend/README.md` states that type-aware Oxlint rules are not enabled; `.oxlintrc.json` contains only the two React rules.

## Test File Organization

**Location:**
- Ad hoc scripts sit at package roots, not under `src/`: `strus-frontend/test-api.js`, `strus-frontend/test-api.mjs`, `strus-backend/verify-phase2-assets.ts`.
- GSD validation/UAT tooling is workflow infrastructure, not application tests: `.opencode/get-shit-done/templates/VALIDATION.md`, `.opencode/get-shit-done/bin/lib/uat.cjs`.

**Naming:**
- No `*.test.*` / `*.spec.*` convention is established. Repo-local scripts use `test-api.*` and `verify-phase2-assets.ts`.

**Structure:**
```text
strus-frontend/test-api.js              # raw http GET smoke check
strus-frontend/test-api.mjs             # axios login + authenticated GET
strus-backend/verify-phase2-assets.ts   # 572-line stateful E2E script
docs/API/communication.md               # manual Testing Guide + Acceptance Checklist
docs/API/agreement.md                   # manual Testing Guide + Acceptance Criteria
```

## Test Structure

**Suite Organization:**
```typescript
// strus-backend/verify-phase2-assets.ts pattern
const noAuthRes = await fetch(BASE_URL + '/projects/' + ctx.project.id + '/assets', {
  headers: { Authorization: 'Bearer ' + ctx.clientToken }
});
if (noAuthRes.status !== 403) throw new Error('Expected 403 ...');
```

**Patterns:**
- `test-api.mjs`: `async function run()` → login → use `accessToken` → GET workspaces → print JSON; `catch` prints response data or the raw error.
- `verify-phase2-assets.ts`: `setupTestData()` → numbered `Test N` blocks with `fetch` calls and explicit status/body/cache/DB checks → `finally` cleanup → `process.exit(1)` on failure.
- No `describe`/`it`, no shared assertion helpers, and no reusable test harness are present.

## Mocking

**Framework:** Not detected (no `sinon`, `nock`, `msw`, or equivalent in `strus-backend/package.json` / `strus-frontend/package.json`).

**Patterns:**
- Manual tests expect real services. `docs/API/communication.md` requires PostgreSQL, Redis, Cloudinary, Socket.IO, backend API, and auth service to be running before testing.
- JWTs are obtained through real login/session flows (`test-api.mjs`, `createTestSession()` in `verify-phase2-assets.ts`), not stubbed.

**What to Mock:**
- None in the current harness. If a phase introduces unit tests, add a framework first and keep external effects behind explicit fakes.

**What NOT to Mock:**
- Do not mock PostgreSQL/Redis/Cloudinary for acceptance checks derived from `docs/API/*.md`; those checks are about cache invalidation, transaction rollback, socket emission, and real status codes.

## Fixtures and Factories

**Test Data:**
```typescript
// strus-backend/verify-phase2-assets.ts
const clientUser = await prisma.user.create({
  data: {
    email: 'cl_' + timestamp + '@test.com',
    passwordHash: 'dummyhash',
    status: 'ACTIVE',
    profileCompleted: true
  }
});
// cleanupTestData() later deletes users, sessions, projects, workspaces, etc.
```

**Location:**
- Inline in `strus-backend/verify-phase2-assets.ts` (`TestContext`, `createTestSession()`, `setupTestData()`, `cleanupTestData()`).
- Role/entity prerequisites are documented in `docs/API/communication.md` (workspace owner/admin/member, client, professional, unauthorized user, one workspace, one project, auto-created conversations).
- **Safety:** `verify-phase2-assets.ts` creates real Prisma rows, calls Redis, uploads/deletes Cloudinary assets, and runs `deleteMany()` cleanup. Never run it against the live Strus database; use a disposable local database and explicit approval.

## Coverage

**Requirements:** None enforced; no coverage script or threshold exists in either package manifest.

**View Coverage:** Not applicable.

**Validation sign-off:** `.opencode/get-shit-done/templates/VALIDATION.md` defines per-phase test infrastructure, sampling, manual-only verifications, and sign-off fields. Use that workflow contract for GSD phases; it is not an app test framework.

## Test Types

**Unit Tests:**
- Not present. No unit-test framework or source test files detected.

**Integration Tests:**
- `strus-frontend/test-api.mjs` is a login-plus-authenticated-request smoke check against `http://localhost:3000/api/v1`.
- `strus-frontend/test-api.js` is an unauthenticated raw HTTP smoke check for `/api/v1/workspaces`.
- `strus-backend/verify-phase2-assets.ts` is the only broad end-to-end verification script, covering project-asset authorization, DB state, audit rows, Redis invalidation, and soft deletion.

**E2E Tests:**
- No Playwright/Cypress suite. Manual E2E procedures are in `docs/API/communication.md` and `docs/API/agreement.md`; completion criteria include permission checks, pagination under concurrent activity, cache/PostgreSQL consistency, socket broadcasts of committed changes, transaction integrity, and error handling.

**Compile-time checks:**
- Backend `npm run typecheck` / `npm run build`; frontend `npm run build` runs `tsc -b` before Vite. These are the only automated verification commands declared in package manifests.

## Common Patterns

**Async Testing:**
```typescript
// strus-backend/verify-phase2-assets.ts
const clientDelRes = await fetch(
  BASE_URL + '/projects/' + ctx.project.id + '/assets/' + createdAssetId,
  { method: 'DELETE', headers: { Authorization: 'Bearer ' + ctx.clientToken } }
);
if (clientDelRes.status !== 200) throw new Error('Failed to delete asset');
```

**Error Testing:**
- Assert HTTP status, `statusCode`-consistent codes from `strus-backend/src/core/errors/ErrorCodes.ts`, and the standard response envelope serialized by `strus-backend/src/core/middleware/error.middleware.ts`.
- `docs/API/communication.md` requires checking 401/403/404/422-style failures with standardized responses; `verify-phase2-assets.ts` additionally checks post-failure DB and Redis state.

## Verification Gates

1. Query Graphify first as required by `AGENTS.md`; do not rebuild the graph in a read-only mapping.
2. Run compile-time checks declared in the manifests before treating a phase as verified.
3. Keep local stack startup aligned with `README.md` (`docker compose up --build`); production/staging migrations follow `strus-backend/README.md` (`db:generate`, `db:migrate:status`, `db:migrate:deploy`), and `prisma db push` is development-only.
4. Use the relevant `docs/API/*.md` acceptance checklist as the UAT source of truth instead of inventing new criteria.
5. Record manual-only checks and sign-off in the GSD validation template if executing a phase.

---

*Testing analysis: 2026-11-27*
