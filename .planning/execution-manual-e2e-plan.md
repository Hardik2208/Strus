# Execution Module — Manual E2E Handoff Plan

Date: 2026-11-28

Status: **NOT EXECUTED**. This plan is for the combined manual campaign after Part 5. Use an isolated staging/test environment only. Do not run it against production data.

## Test accounts and roles

| Account | Role in test project | Purpose |
|---|---|---|
| `client-owner@example.test` | Project creator and workspace OWNER | Plan creation, execution start, review/approve/revise, extensions, assets, audit timeline |
| `pro-a@example.test` | ACCEPTED PROFESSIONAL participant A | Own submissions, resubmissions, asset visibility, scoped reads |
| `pro-b@example.test` | ACCEPTED PROFESSIONAL participant B | Independent milestone sequence and visibility isolation |
| `pro-c@example.test` | ACCEPTED participant in another project / non-participant | Negative authorization tests |
| `pending-pro@example.test` | PENDING agreement invitation in the test project | Pending-participant authorization tests |
| `workspace-member@example.test` | Workspace MEMBER without project participation | Negative execution-access test |
| No session | Unauthenticated | Authentication middleware tests |

## Test data prerequisites

1. Workspace `WS-E2E` owned by `client-owner@example.test`.
2. Project `PRJ-E2E` in `DRAFT` with an agreement containing `pro-a` and `pro-b` as `ACCEPTED` participants.
3. Each professional has two milestones with distinct `order` values, allocated days, budget, requirements, deliverables, and acceptance criteria.
4. Test files:
   - `valid.pdf` (PDF, under 100 MB),
   - `valid.png` (PNG, under 100 MB),
   - `bad.exe` (unsupported MIME),
   - `duplicate.pdf` (same name/size as `valid.pdf`),
   - a file over 100 MB for server/client rejection if a fixture is available.
5. Test reasons:
   - valid extension reason: `Client requested an extra review round before final handoff.`
   - short reason: `too short`
6. Test revision feedback: `Please add the missing deployment checklist and retest the payment stub.`
7. Record baseline Redis keys and React Query state in two browsers if cache consistency is being checked.
8. Configure the isolated backend with `CLOUDINARY_AUTH_TOKEN_KEY`; confirm signed attachment URLs expire after 300 seconds.
9. Keep one agreement invitation in `PENDING` state using `pending-pro@example.test` for negative authorization checks.

## Manual test cases

| # | Scenario | Steps | Expected result |
|---|---|---|---|
| 1 | Project and Agreement prerequisites | Log in as client. Confirm project is `DRAFT`, agreement exists, both professionals are `ACCEPTED`. Try to open Execution before prerequisites are met on a second scratch project. | Execution entry is unavailable or returns a clear validation error; no plan is created for an invalid project. |
| 2 | Execution plan creation | As client, create the plan with two milestones per professional. Reload the page. | One plan exists; milestones are correctly grouped by participant and ordered; requirements/deliverables/acceptance criteria are complete and ordered. |
| 3 | Plan editing | Edit one milestone's title/order/details; save; reload; inspect history via audit timeline. | Edit succeeds without a unique-constraint error; deleted/replaced rows do not appear in normal reads; history/audit remains available if supported. |
| 4 | Execution start | Move project `DRAFT → ACTIVE`. | Execution starts; first `NOT_STARTED` milestone for **each** professional becomes `IN_PROGRESS`; `EXECUTION_STARTED` and `MILESTONE_STARTED` audits appear once each. |
| 5 | Independent progression | As pro A, open Execution. As pro B in another browser, open Execution. | Each sees only their own milestones. Completing/advancing A does not start or alter B's next milestone. |
| 6 | Submission with attachments | As pro A, submit content plus `valid.pdf` and `valid.png`. Try `bad.exe`, duplicate names, over-size, and empty submission. | Valid submission succeeds with number 1, `ON_TIME`/`LATE` persisted, and authorized file links. Invalid files/empty submission fail with clear client/server errors and no DB row. |
| 7 | Signed attachment access | Open an attachment link as client; copy the URL and open it after expiry; try as pro B/pro C/unauthenticated. | Authorized client can open a short-lived URL; expired URL fails; other professionals and unauthenticated users are denied. |
| 8 | Client approval | As client, approve pro A's submission. | Submission becomes `APPROVED`, milestone `COMPLETED`, pro A's next milestone `IN_PROGRESS`, pro B unchanged, audit/event recorded once, caches refresh for both users. |
| 9 | Revision request and resubmission | As pro B, submit. As client, request revision with feedback. As pro B, inspect feedback and resubmit with a new file. | Revision row is created, milestone returns to `IN_PROGRESS`, old submission remains, new submission number increments, feedback is visible, no duplicate active submission is possible. |
| 10 | Revision limit | Repeat revision requests until the configured limit is reached. | Backend returns the existing `409 REVISION_LIMIT_REACHED`; no new terminal status is invented; UI explains the block. |
| 11 | Extension grant and history | As client, grant pro A 3 days with a valid reason. Try 0, 2.5, short reason, and non-client account. Reload; open history. | `allocatedDays` unchanged, `extensionDays` cumulative, immutable extension row shown with reason/actor/time, invalid/non-client grants rejected. |
| 12 | Effective deadline and timing | Compare milestone deadline before/after two grants; submit before and after the effective deadline. | Effective deadline uses backend arithmetic from `startedAt + allocatedDays + extensionDays`; earlier `ON_TIME` timing is not rewritten by a later extension; late submission is labeled `LATE`. |
| 13 | Asset creation and visibility | As client, upload `valid.pdf` and `valid.png`, selecting only pro A. Reload as pro A and pro B. | Pro A sees/downloads both files; pro B sees none; client sees all; visibility has no edit control. |
| 14 | Asset file addition and authorized access | As client, add another file to the existing asset. As pro A, open all files; try a file ID from another asset/project. | Files append; visibility remains fixed; only authorized users get short-lived URLs; cross-asset/project IDs are denied. |
| 15 | Unauthorized access attempts | As pro C/workspace MEMBER/unauthenticated, call or navigate to plan, submissions, extension history, assets, audit history, and manual status change URLs. | Each request is denied according to backend scope; no cached data leaks another professional's private data. |
| 16 | Asset soft deletion | As client, delete an asset through the modal. Reload as client/pro A/pro B; inspect audit timeline. | Asset disappears from normal reads; confirmation modal was used; audit row remains; Cloudinary object is intentionally retained; no direct URL from the UI remains usable through the application. |
| 17 | Audit/activity timeline | Review all tabs as client and each professional. | Labels, actors, timestamps, and targets match successful transitions; no duplicate events; another professional's private data is absent; empty/error/retry states are sane. |
| 18 | Project completion constraint | While pro B still has incomplete milestones, try manual `ACTIVE → COMPLETED` as client. Then finish pro B and approve. | Manual completion is rejected while milestones remain incomplete; automatic completion occurs only after every required milestone is `COMPLETED`; completion audit/event is emitted once. |
| 19 | Cache and multi-user consistency | In two browsers, perform submit → approve → revision → extension → asset create/delete; refresh both after each step. | Both users see updated state after successful mutations; no stale private data; failed mutations do not clear caches or show success. |
| 20 | Error handling and rollback | Simulate a server error during plan save, upload, approval, and deletion; inspect DB/UI after failure. | UI reports error with retry; no partial plan/asset records; no success audit/event; caches remain unchanged after failed mutations. |
| 21 | Pending invitation isolation | As `pending-pro@example.test`, request project detail, execution plan, and dispute creation on a milestone assigned to another professional. Repeat with a pending participant omitted from the plan. | All reads/mutations are denied; the pending invitation is never accepted as a plan participant; cache hits do not grant access. |
| 22 | Atomic state claims | In two browsers or with two scripted requests, submit duplicate plan creates, duplicate submissions, and duplicate `DRAFT → ACTIVE` transitions. | Exactly one request succeeds per state; each loser receives `409 CONFLICT`; no duplicate milestone/submission rows or orphaned uploads remain. |
| 23 | Signed URL expiry/config | Open an authorized attachment URL, wait beyond 300 seconds, and retry. In an isolated backend instance without `CLOUDINARY_AUTH_TOKEN_KEY`, request an attachment URL. | The URL stops working after expiry; missing configuration fails closed with a server error instead of returning a permanent URL. |
| 24 | Execution root retry | Force a project-detail or plan query failure on the Execution tab, then use the root error state's Retry action. | Retry refetches project, plan, and current-participant data; successful retry restores the normal view without a full page reload. |

## Cleanup considerations

- Use only disposable test data in `WS-E2E`/`PRJ-E2E`.
- Do not delete Cloudinary objects manually unless the test environment is being retired and you own the resources.
- Do not run production migrations or bulk Cloudinary backfills as cleanup.
- Record observed defects with account, timestamp, request path, and response body; do not paste secrets or tokens.
- If a case cannot be executed because infrastructure is unavailable, mark it `BLOCKED` with the exact reason rather than `PASS`.
