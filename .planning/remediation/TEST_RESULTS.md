# Test Results

No results are recorded here unless a command was actually executed in this program.

## Commands Planned

- Backend: `npm run typecheck`, `npm run build`, targeted harness scripts where safe and disposable.
- Frontend: `npm run build`.
- Repository: `git diff --check`.
- Docker/config: syntax/read-only validation without deployment.
- Database: no live DB commands; disposable harness only if explicitly safe.

## Executed Results

### 2026-11-27 — Baseline verification (before code changes)

| Command | Result | Notes |
|---------|--------|-------|
| `git diff --check` | PASS | No whitespace errors in tracked diff. |
| `npm run typecheck --prefix strus-backend` | PASS | `tsc --noEmit` completed with no diagnostics. |
| `npm run build --prefix strus-frontend` | PASS with warning | `tsc -b && vite build` succeeded; Vite warned that the main JS chunk exceeded 500 kB. Warning is non-fatal. |
| `npm run lint --prefix strus-backend` | FAIL (tooling) | ESLint 10.6.0 exits 2 because no `eslint.config.js|mjs|cjs` exists. Existing tooling issue, not a runtime test failure. |

### 2026-11-27 — Post-fix verification (frontend + auth rate-limit/OTP fixes)

| Command | Result | Notes |
|---------|--------|-------|
| `npm run typecheck --prefix strus-backend` | PASS | No diagnostics after auth changes. |
| `npm run build --prefix strus-frontend` | PASS with warning | 829.37 kB / 220.04 kB gzip chunk warning remained. |
| `git diff --check` | PASS | No whitespace errors after fixes. |

### 2026-11-27 — Final verification (after workspace, execution, cache, and concurrency fixes)

| Command | Result | Notes |
|---------|--------|-------|
| `npm run typecheck --prefix strus-backend` | PASS | Final `tsc --noEmit` completed with no diagnostics after all code edits. |
| `npm run build --prefix strus-backend` | PASS | `tsc` completed successfully. |
| `npm run build --prefix strus-frontend` | PASS with warning | `tsc -b && vite build` succeeded; `dist/assets/index-C_d9DDvJ.js` is 829.37 kB / 220.04 kB gzip and exceeds Vite's 500 kB warning threshold. |
| `git diff --check` | PASS | No whitespace errors in the tracked diff after all code edits. |
| `npm run lint --prefix strus-backend` | FAIL (tooling, unchanged at that time) | ESLint 10.6.0 exited 2 because no flat config existed. Superseded by the continuation section below, where a flat config was added and lint exited 0 with warnings. |

### 2026-11-27 — Continuation final verification (after all continuation edits)

| Command | Result | Notes |
|---------|--------|-------|
| `npm run typecheck --prefix strus-backend` | PASS | `tsc --noEmit` completed with no diagnostics after the pagination `noUncheckedIndexedAccess` fix. |
| `npm run build --prefix strus-backend` | PASS | `tsc` completed with no diagnostics. |
| `npm run lint --prefix strus-backend` | PASS with warnings | With the new flat config, ESLint exits 0: 57 warnings, 0 errors. Warnings are unused imports/args/dead code and were not mass-edited. |
| `npm run build --prefix strus-frontend` | PASS with warning | `tsc -b && vite build` succeeded; `dist/assets/index-CXw1IJZG.js` is 829.48 kB / 220.07 kB gzip and exceeds Vite's 500 kB warning threshold. |
| `git diff --check` | PASS | No whitespace errors in the tracked diff. |
| `git check-ignore -v strus-backend/.env.example` | PASS | Resolves only to the `!.env.example` negation in `strus-backend/.gitignore`; the template is not ignored. |
| Schema/example key comparison | PASS | 28 keys in `src/core/config/schema.ts`; 28 keys in `strus-backend/.env.example`; `diff` reported no differences. |

### 2026-11-27 — Final continuation verification (after authorization, auth, event, workspace, and frontend fixes)

| Command | Result | Notes |
|---------|--------|-------|
| `npm run typecheck --prefix strus-backend` | PASS | `tsc --noEmit` completed with no diagnostics. |
| `npm run build --prefix strus-backend` | PASS | `tsc` completed with no diagnostics. |
| `npm run test --prefix strus-backend` | PASS | New `tsx --test tests/**/*.test.ts` suite: 10/10 tests pass, 0 fail. Covers cache parsing, execution access, pending-review scope, JWT algorithm pinning, login bcrypt timing, workspace invitation listing, agreement invitation claims, event job IDs/options, and conversation read access. |
| `npm run lint --prefix strus-backend` | PASS | 56 warnings, 0 errors, exit 0. Warnings are pre-existing unused-import/dead-code findings; not mass-edited. |
| `npm run lint --prefix strus-frontend` | PASS | 23 warnings, 0 errors, exit 0. Pre-existing React hook/style warnings; not mass-edited. |
| `npm run build --prefix strus-frontend` | PASS with warning | `tsc -b && vite build` succeeded; `dist/assets/index-Bo0ive6H.js` is 828.98 kB / 220.08 kB gzip and exceeds Vite's non-fatal 500 kB warning threshold. |
| `docker compose -f docker-compose.yml -f docker-compose.prod.yml config` | PASS | Config renders successfully; no published `5432` or `6379` ports remain. |
| `git diff --check` | PASS | No whitespace errors in the tracked diff. |

Working-tree observation after final verification: `git status --porcelain=v1` = 190 entries; tracked diff = 165 paths, 2,994 additions, 24,154 deletions. These figures are observations, not test results. All changes remain uncommitted.

## Not Executed

- A backend pure-function unit suite now exists and was executed (10/10 passing). There is still no integration test suite and no isolated test database.
- `strus-backend/verify-phase2-assets.ts` was not run: it creates/deletes real users, sessions, workspaces, projects, agreements, events, and devices and is unsafe without an isolated DB.
- No database query, migration, `prisma db push`, `migrate deploy`, destructive SQL, or live-data read was run.
- No Docker build, deployment, credential rotation, or live production configuration change was run. `docker compose config` is read-only rendering only.
- No DB-backed concurrency test was run; conditional transition guards are verified statically, by pure regression tests, and by typecheck/build only.

No tests were fabricated. No database, migration, deployment, destructive command, commit, stage, stash, reset, clean, or credential rotation was run.
