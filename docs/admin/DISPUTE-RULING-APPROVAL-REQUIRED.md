# Dispute Ruling and Continuation — Approval Required

Date: 2026-12-04
Status: **BLOCKED for the affected transitions. Do not implement the ruling
outcomes below until each decision is explicitly approved.**

This document exists because the requested dispute-ruling workflow depends on
business rules that are not approved in the repository. The task instruction
itself must not be treated as approval.

---

## 1. Evidence that approval does not exist

Searches performed against the working tree (excluding `node_modules`,
`dist` and `graphify-out`):

- `RESUME_EXECUTION`, `APPROVE_SUBMISSION`, `REQUIRE_REVISION`,
  `rulingType`, `RulingType` — **zero occurrences**.
- `docs/API/dispute.md` records the lifecycle as not implemented and states:
  - “The exact reviewer role and assignment rules must be defined before
    implementation. Do not assume that every administrator automatically has
    access to every dispute.” (line 5880)
  - “The exact milestone transition after closure must be established by the
    business rules before coding.” (line 5930)
  - “Use the existing `DisputeResult` model and `DisputeDecision` enum where
    they match the finalized business rules.” (line 5896)
- `.planning/remediation/followup/dispute-read-authorization.md` records the
  dispute read scope as `REQUIRES PRODUCT DECISION` and says no authorization
  change was made pending that decision.
- No December 2 dispute-planning document containing the three ruling types is
  present in the repository. The proposal is therefore not an approved artifact.

---

## 2. Structural conflict in the current schema

The proposed ruling contract is execution-oriented:

- `RESUME_EXECUTION`
- `APPROVE_SUBMISSION`
- `REQUIRE_REVISION`

The persisted result model is payment-oriented:

```prisma
enum DisputeDecision {
  FULL_PAYMENT
  PARTIAL_PAYMENT
  NO_PAYMENT
}
```

`DisputeResult` currently has only:

- `decision` (`DisputeDecision`)
- `explanation`
- `resultPublishedAt`

There is no field for a ruling type or structured directives. `DisputeDecision`
is not used anywhere in backend source outside the generated client.

**Consequence:** publishing a ruling cannot be implemented without choosing how
to reconcile execution rulings with the payment-oriented decision enum.

**Minimum approval:** choose one of:

1. Add a new `DisputeRulingType` enum plus a validated `directives` JSON column
   to `DisputeResult`, and leave `DisputeDecision` unused or nullable.
2. Replace `DisputeDecision` with execution ruling values (breaking, requires a
   migration and a decision about existing data).
3. Store the ruling type in `metadata`/`explanation` (not recommended: loses
   validation and queryability).

The preferred additive option is (1), but it is not approved.

---

## 3. Unresolved decisions

| ID | Decision required | Current code reality | Consequence if guessed | Minimum approval |
|---|---|---|---|---|
| R-01 | Ruling types and persistence model | No ruling type field; `DisputeDecision` is payment-only | Wrong domain model; migration rework; payment semantics invented | Approve schema shape and additive migration |
| R-02 | `RESUME_EXECUTION` state transition | None | Could resume a milestone that must remain disputed | Approve target milestone status, submission action, revision-count action, deadline action, and pre/post-submission handling |
| R-03 | `APPROVE_SUBMISSION` state transition | None | Could approve the wrong submission or mark a milestone complete incorrectly | Approve “latest non-deleted submission only”, target submission/milestone status, revision-count and deadline behavior |
| R-04 | `REQUIRE_REVISION` state transition | None | Could consume a revision count or extend a deadline without approval | Approve target submission/milestone status, revision-count and deadline behavior |
| R-05 | Which dispute origins each ruling may target | None | A pre-submission dispute could receive a submission ruling or vice versa | Approve per-origin eligibility matrix |
| R-06 | Termination behavior | `ProjectStatus.DISPUTE_TERMINATED` exists; no transition code | Project/milestone could be left inconsistent | Approve project status, PRE_SUBMISSION milestone restoration (`UNDER_DISPUTE → IN_PROGRESS`), POST_SUBMISSION milestone restoration (`NEGOTIATION → REVISION_LIMIT_REACHED`), and the “published ruling not applied if either participant terminates” rule |
| R-07 | Whether termination uses `DISPUTE_TERMINATED` or `MUTUALLY_TERMINATED` | Both enum values exist | Wrong business meaning | Confirm `DISPUTE_TERMINATED` and explicitly forbid `MUTUALLY_TERMINATED` |
| R-08 | Participant response matrix | Generic two-party decisions exist | Wrong outcome applied | Approve CONTINUE/CONTINUE, CONTINUE/TERMINATE, TERMINATE/CONTINUE, TERMINATE/TERMINATE handling |
| R-09 | Continuation Action Request deadline | Generic creation requires a future deadline; negotiation uses seven days | Inventing a dispute deadline | Approve deadline source/duration or confirm reuse of an existing rule |
| R-10 | Expiry behavior | Generic expiry marks request + participants `EXPIRED`; no dispute handling | Dispute could silently resume/terminate | Approve “no automatic outcome; remain `RESOLUTION_PROPOSED`; flag for manual intervention” and the flag representation |
| R-11 | Manual intervention actions | None | Admin could bypass domain rules | Approve permitted actions, authorization, audit and guarded transitions |
| R-12 | Dispute closure conditions | `CLOSED`/`closedAt` exist; no code | Milestone/project could be inconsistent | Approve closure triggers, actor, milestone transition and audit |
| R-13 | Dispute evidence association | No evidence model; attachments exist only on submissions, project assets and messages | Unsafe or arbitrary evidence access | Approve linking model (submission attachments vs. new `DisputeEvidence`), upload rules, retention and visibility |
| R-14 | Admin dispute read scope | Existing reads use project execution access; admin policy undefined | Cross-project or over-broad disclosure | Approve role matrix and field-level redaction for Reviewer/Admin/Super Admin |
| R-15 | Audit viewer read scope | No viewer API | Over-broad audit disclosure | Approve which platform roles may read audit logs and which metadata fields are safe |
| R-16 | Dashboard metric visibility | No metrics API | Reviewer could see governance data | Approve per-role metric matrix |
| R-17 | Primary-owner test/provisioning environment | Integration tests designate via runtime; trigger requires `strus_migrator` | False pass/fail; untested designation | Approve disposable DB role setup and `MIGRATION_DATABASE_URL` test wiring |

---

## 4. Proposed ruling contract (proposal only — NOT approved)

The following is reproduced from the task for decision-making. It is not
implemented.

**RESUME_EXECUTION**
- `targetMilestoneStatus: IN_PROGRESS`
- `submissionAction: NONE`
- `revisionCountAction: NONE`
- `deadlineAction: NONE`

**APPROVE_SUBMISSION**
- latest non-deleted submission only
- `targetSubmissionStatus: APPROVED`
- `targetMilestoneStatus: COMPLETED`
- `revisionCountAction: NONE`
- `deadlineAction: NONE`

**REQUIRE_REVISION**
- latest non-deleted submission only
- `targetSubmissionStatus: REVISION_REQUESTED`
- `targetMilestoneStatus: IN_PROGRESS`
- `revisionCountAction: NONE`
- `deadlineAction: NONE`

Proposed termination behavior:

- Project → `DISPUTE_TERMINATED`
- PRE_SUBMISSION milestone: `UNDER_DISPUTE → IN_PROGRESS`
- POST_SUBMISSION milestone: `NEGOTIATION → REVISION_LIMIT_REACHED`
- Published ruling is not applied if either participant chooses `TERMINATE`
- Milestone must not be falsely marked completed
- Do not use `MUTUALLY_TERMINATED` for dispute termination

All identifiers and preconditions must be validated against the database.
Client-supplied target statuses must never be trusted.

---

## 5. Work that can proceed without these approvals

- Dispute queue and safe detail projection.
- Guarded `OPEN → UNDER_REVIEW` transition.
- Audit viewer.
- Operational dashboard.
- Dispute-aware expiry flagging without applying an outcome.
- Signed-URL infrastructure reuse after R-13 is approved.

## 6. Work that must remain stopped

- Ruling publication and directive persistence.
- `DisputeContinuationService` outcome application.
- Termination transitions.
- Closure transitions.
- Manual intervention.
- Evidence endpoint and evidence model.
- Admin dispute read expansion beyond the existing project-scoped contract.

## 7. Minimum approval format

A decision is considered approved only when the repository contains a dated,
explicit record for each of R-01 through R-17 (or an explicit waiver), for
example:

```text
Approved by: <role/name>
Date: YYYY-MM-DD
Decisions: R-01 option 1; R-02 ...; R-06 ...; R-07 DISPUTE_TERMINATED; ...
```

Until then, the affected implementation remains blocked and this document must
not be marked complete.
