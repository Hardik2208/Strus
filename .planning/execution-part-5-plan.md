# Execution Module — Part 5 Local Implementation Plan

Date: 2026-11-28

Status: Active. No GSD roadmap/phase artifacts exist or will be fabricated; this is a local working plan consumed through `.planning/STATE.md`.

## 1. Ground rules

- Parts 1–4 remain uncommitted and must be preserved verbatim except for confirmed Part 5 defects.
- Backend code and actual schema are authoritative; stale docs are evidence, not requirements.
- No commit, stage, push, deploy, migration, production DB write, or destructive command.
- No new product scope, architecture redesign, or schema change without explicit approval.
- Graphify must be queried before source exploration and refreshed after implementation.

## 2. State baseline

- Read `.planning/STATE.md`, Part 2/3/4 reports, Part 4 audit files, and remediation findings/readiness reports.
- Record exact starting `git status` inventory and counts.
- Classify every named prior finding as `FIXED`, `PARTIAL`, `OPEN`, `NOT REPRODUCIBLE`, or `REQUIRES PRODUCT DECISION`.

## 3. Parallel read-only audit streams

1. Routes/API contract integrity, duplicate registration, runtime DTO parsing, BigInt, pagination, docs.
2. Project/milestone lifecycle, manual status transitions, progression consistency, events, audits.
3. Execution plan edit soft-delete/unique-constraint risk and transactional integrity.
4. Submission/revision workflow, approval commentary, timing immutability, cache invalidation.
5. Project assets/Cloudinary security, authenticated vs legacy public resources, migration feasibility.
6. Frontend integration, API/type consistency, roles, states, and available test infrastructure.

## 4. Fix policy

- Apply only smallest changes that enforce an already-existing business rule or fix a confirmed runtime defect.
- Do not invent approval comments, pagination APIs, terminal statuses, or visibility-update endpoints.
- Backend remains authoritative; frontend checks remain UX only.
- Every mutation writes before invalidation/emission; Redis remains cache-aside.
- Add regression tests using existing frameworks; add integration tests only if safe isolated infrastructure exists.

## 5. Verification matrix

- Backend: typecheck, full tests, targeted ESLint, safe integration checks if available.
- Frontend: TypeScript, build, lint, full tests.
- Repository: `git diff --check`, final changed-file inventory, complete diff review, static route/API comparison, `graphify update .`.
- Record exact commands and counts; mark unavailable infrastructure as `UNVERIFIED`, not passed.

## 6. Deliverables

- `.planning/research/part5-findings-inventory.md`
- `.planning/execution-part-5-report.md`
- `.planning/execution-manual-e2e-plan.md`
- Updated `.planning/STATE.md`
- Refreshed `graphify-out/`

## 7. Stop condition

After the final report and manual E2E handoff, stop. Do not begin another implementation phase.
