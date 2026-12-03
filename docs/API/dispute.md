# Dispute Module Documentation

# Phase 1 — Dispute Module Overview

## 1. Introduction

The Dispute Module manages formal disagreements between the Client and Professional during project execution.

A dispute is associated with a specific Milestone and records:

- The user who initiated the dispute.
- The milestone involved.
- The dispute classification.
- The reason for the disagreement.
- The requested resolution.
- The initial dispute status.
- The time at which the execution hold began.
- The associated execution audit history.

The module supports two dispute classifications:

1. `PRE_SUBMISSION`
2. `POST_SUBMISSION`

The backend determines the classification from the milestone's current execution state and submission history.

The Dispute Module is integrated with the existing Execution Domain, Redis caching, Execution Audit, and Event notification infrastructure.

## Authoritative implementation note

Later phase-design sections retain historical audits. The implemented
validation contract is: path parameters, create body, and milestone pagination
query values are parsed with Zod. `page` defaults to 1 (max 100000) and `limit`
defaults to 10 (max 100); the milestone endpoint still returns at most one
dispute and echoes those values for compatibility. Reviewer eligibility and
assignment, resolution publication, and continuation semantics are
business-decision blockers and are not described as implemented here.

---

## 2. Module Objectives

The primary objectives are:

- Allow the authorized Client to initiate a dispute.
- Prevent Professionals from independently initiating disputes.
- Determine dispute origin using milestone execution history.
- Maintain dispute records independently of Negotiation records.
- Update the associated milestone state during dispute creation.
- Preserve execution history through audit records.
- Provide authenticated dispute retrieval.
- Cache dispute retrieval responses using Redis.
- Publish dispute creation notifications through the existing event infrastructure.

---

## 3. Module Scope

### 3.1 Implemented Responsibilities

The current backend implementation provides:

| Responsibility | Implementation |
|---|---|
| Create dispute | Implemented |
| Client-only dispute creation | Implemented |
| Dispute classification | Implemented |
| Pre-submission dispute | Implemented |
| Post-submission dispute | Implemented |
| Initial dispute status | Implemented |
| Milestone status update | Implemented |
| Hold start timestamp | Implemented |
| Execution audit creation | Implemented |
| Retrieve dispute by ID | Implemented |
| Retrieve dispute by milestone | Implemented |
| Redis caching | Implemented |
| Cache invalidation after creation | Implemented |
| Dispute creation event publishing | Implemented |

### 3.2 Responsibilities Not Yet Implemented

The current Dispute source does not implement the complete administrative resolution workflow.

The following capabilities are not exposed through the current Dispute routes and controller:

- Admin dispute review operations.
- Admin resolution proposal.
- Publishing a final dispute result.
- Dispute closure workflow.
- Dispute-specific ActionRequest creation and response handling.
- Dispute resolution scheduler.
- Dispute-specific resolution event handling.

Some of these concepts already have supporting Prisma fields, enums, audit actions, or event publisher methods. Their presence does not mean the corresponding workflow is implemented.

---

## 4. Position Within Strus Architecture

The Dispute Module belongs to the Execution Domain.

```text
Strus Backend
    |
    ├── Authentication
    |
    ├── Workspace
    |
    ├── Project
    |
    ├── Agreement
    |
    ├── Execution
    |      |
    |      ├── Milestone
    |      |
    |      ├── Submission
    |      |
    |      ├── Revision
    |      |
    |      ├── Negotiation
    |      |
    |      └── Dispute
    |             |
    |             ├── Dispute Service
    |             ├── Dispute Repository
    |             ├── Classification Middleware
    |             ├── Dispute Cache
    |             └── Dispute Mapper
    |
    ├── ActionRequest
    |
    ├── Event
    |
    └── Communication
```

The Dispute Module is independent of Negotiation and ActionRequest.

Negotiation and Dispute represent separate stages of the project execution workflow.

A milestone can enter `UNDER_DISPUTE` as a result of Negotiation decline or expiry without a Dispute record being automatically created.

---

## 5. Dispute Classification

The module supports two dispute origins.

### 5.1 PRE_SUBMISSION

A pre-submission dispute occurs when the Client raises a disagreement while the milestone is in progress and no submission exists.

Eligibility conditions implemented in `DisputeClassificationMiddleware`:

- The milestone must exist.
- No existing dispute may be associated with the milestone.
- No non-deleted submission may exist.
- The milestone status must be `IN_PROGRESS`.

Initial state:

```text
Milestone: IN_PROGRESS
Submission: Not Available
Existing Dispute: None
        |
        ▼
Client Creates Dispute
        |
        ▼
Origin: PRE_SUBMISSION
        |
        ▼
Dispute Status: OPEN
        |
        ▼
Milestone: UNDER_DISPUTE
```

Execution audit action:

```typescript
ExecutionAuditAction.PRE_SUBMISSION_DISPUTE_CREATED
```

### 5.2 POST_SUBMISSION

A post-submission dispute occurs when the latest submission has been rejected and the milestone has exhausted its revision limit.

Eligibility conditions implemented in `DisputeClassificationMiddleware`:

- The milestone must exist.
- No existing dispute may be associated with the milestone.
- A latest non-deleted submission must exist.
- The latest submission status must be `REJECTED`.
- The milestone status must be `REVISION_LIMIT_REACHED`.

Initial state:

```text
Latest Submission: REJECTED
Milestone: REVISION_LIMIT_REACHED
Existing Dispute: None
        |
        ▼
Client Creates Dispute
        |
        ▼
Origin: POST_SUBMISSION
        |
        ▼
Dispute Status: OPEN
        |
        ▼
Milestone: NEGOTIATION
```

Execution audit action:

```typescript
ExecutionAuditAction.POST_SUBMISSION_DISPUTE_CREATED
```

---

## 6. High-Level Architecture

The current implementation follows this request architecture:

```text
Client Request
      |
      ▼
Dispute Route
      |
      ▼
Authentication Middleware
      |
      ▼
Dispute Controller
      |
      ├── Resolve Milestone Context
      |
      ├── Validate Execution Access
      |
      ├── Validate Client Ownership
      |
      ▼
Prisma Transaction
      |
      ▼
Dispute Service
      |
      ├── Dispute Classification Middleware
      |
      ├── Dispute Helper Repository
      |
      ├── Dispute Repository
      |
      └── Execution Audit Repository
      |
      ▼
Transaction Commit
      |
      ├── Publish Dispute Created Event
      |
      ├── Invalidate Dispute Cache
      |
      └── Return Response
```

For retrieval:

```text
Authenticated Request
      |
      ▼
Dispute Controller
      |
      ▼
Resolve Owning Project
      |
      ▼
Execution Permission Check
      |
      ▼
Redis Cache Lookup
      |
      ├── Cache Hit
      |      |
      |      ▼
      |   Return Cached Data
      |
      └── Cache Miss
             |
             ▼
        Dispute Service
             |
             ▼
        Dispute Repository
             |
             ▼
        Dispute Mapper
             |
             ▼
        Redis Cache Set
             |
             ▼
        Return Response
```

Authorization is performed before returning cached dispute data.

---

## 7. Core Components

### 7.1 DisputeController

Location:

`src/modules/dispute/controllers/dispute.controller.ts`

Responsibilities:

- Handle incoming HTTP requests.
- Read authenticated user identity.
- Resolve milestone and dispute ownership context.
- Enforce Client-only dispute creation.
- Enforce Execution access.
- Execute dispute creation within a Prisma transaction.
- Publish dispute creation events.
- Invalidate affected Redis cache entries.
- Return standardized HTTP responses.

Available controller operations:

- `create()`
- `getById()`
- `getByMilestone()`

### 7.2 DisputeService

Location:

`src/modules/dispute/services/dispute.service.ts`

Responsibilities:

- Determine dispute origin.
- Execute the appropriate creation workflow.
- Create dispute records.
- Update milestone status.
- Create Execution Audit records.
- Retrieve disputes.
- Transform database results through the Dispute Mapper.

### 7.3 DisputeRepository

Location:

`src/modules/dispute/repositories/dispute.repository.ts`

Responsibilities:

- Find project context by dispute.
- Find project context by milestone.
- Retrieve dispute creation context.
- Create disputes.
- Retrieve dispute details.
- Retrieve disputes by milestone.
- Retrieve paginated disputes.
- Update dispute records.

### 7.4 DisputeHelperRepository

Location:

`src/modules/dispute/repositories/dispute-helper.repository.ts`

Responsibilities:

- Retrieve milestone execution context.
- Retrieve existing dispute records.
- Retrieve latest Negotiation.
- Update milestone status with expected-state validation.
- Increment the dispute negotiation counter.

### 7.5 DisputeClassificationMiddleware

Location:

`src/modules/dispute/middleware/dispute-classification.middleware.ts`

Responsibilities:

- Retrieve milestone context.
- Check whether a dispute already exists.
- Inspect the latest non-deleted submission.
- Determine whether the dispute is pre-submission or post-submission.
- Reject ineligible milestone states.

### 7.6 DisputeCache

Location:

`src/modules/dispute/cache/dispute.cache.ts`

Responsibilities:

- Cache dispute retrieval by ID.
- Cache milestone dispute retrieval.
- Invalidate milestone dispute cache entries.
- Invalidate individual dispute cache entries.
- Invalidate all dispute cache entries.

### 7.7 DisputeMapper

Location:

`src/modules/dispute/mappers/dispute.mapper.ts`

Responsibilities:

- Convert Prisma Dispute records into `DisputeResponse`.
- Convert arrays of Dispute records into response arrays.

### 7.8 DisputePublisher

Location:

`src/modules/event/publishers/dispute.publisher.ts`

Responsibilities:

- Publish dispute lifecycle notification jobs through the existing event queue.

The publisher exposes methods for:

- Dispute creation.
- Resolution proposal.
- Dispute resolution.
- Dispute closure.

Only dispute creation publishing is invoked by the current Dispute controller.

---

## 8. Database Integration

The Dispute Module uses the existing Prisma models:

- `Dispute`
- `Milestone`
- `User`
- `DisputeResult`
- `ExecutionAudit`

The Dispute model has a unique `milestoneId`, enforcing at most one dispute per milestone.

The module does not maintain a separate project identifier inside the Dispute model. Project ownership is resolved through the milestone relationship.

---

## 9. Transaction Management

Dispute creation is executed inside a Prisma transaction.

The creation transaction includes:

1. Dispute creation.
2. Milestone status update.
3. Execution Audit creation.

If any of these database operations fail, the transaction rolls back.

The controller publishes the dispute-created event and invalidates Redis cache after the transaction returns successfully.

---

## 10. Authorization Overview

Authentication is mandatory for all three exposed routes.

The current authorization behavior is:

| Operation | Authorization |
|---|---|
| Create dispute | Project Client only |
| Retrieve dispute by ID | Authorized project execution participant |
| Retrieve dispute by milestone | Authorized project execution participant |

Dispute creation uses:

```typescript
context.project.createdById === userId
```

Professionals cannot independently create disputes through this endpoint.

The backend checks this restriction. It is not merely a frontend visibility rule.

Retrieval endpoints call `ExecutionPermissionService.ensureExecutionAccess()` before checking Redis.

---

## 11. Redis Integration

Redis is used as a cache layer.

The current cache TTL is:

```typescript
const DISPUTE_TTL = 60 * 5;
```

This represents five minutes.

Supported cached resources:

- Individual dispute responses.
- Milestone dispute-list responses.

Post-creation invalidation removes:

- Cached milestone dispute-list entries.
- Cached individual dispute entries.

PostgreSQL remains the source of truth.

---

## 12. Event Integration

The module uses:

`src/modules/event/publishers/dispute.publisher.ts`

After successful dispute creation, the controller publishes:

```typescript
DisputePublisher.publishDisputeCreated({
  disputeId,
  projectId,
  createdById,
});
```

The publisher delegates to the existing event queue infrastructure using the `DISPUTE_CREATED` notification job type.

The resolution-related publisher methods exist but are not called by the current Dispute controller or service.

---

## 13. Module Directory Structure

```text
src/modules/dispute/
│
├── cache/
│   └── dispute.cache.ts
│
├── controllers/
│   └── dispute.controller.ts
│
├── dtos/
│   ├── create-dispute.dto.ts
│   ├── dispute-id-param.dto.ts
│   └── milestone-id-param.dto.ts
│
├── helpers/
│   └── dispute-helper.repository.ts
│
├── interfaces/
│   ├── dispute-list-response.interface.ts
│   └── dispute-response.interface.ts
│
├── mappers/
│   └── dispute.mapper.ts
│
├── middleware/
│   └── dispute-classification.middleware.ts
│
├── repositories/
│   ├── dispute-helper.repository.ts
│   └── dispute.repository.ts
│
├── routes/
│   └── dispute.routes.ts
│
├── services/
│   └── dispute.service.ts
│
├── types/
│   └── create-dispute.types.ts
│
└── index.ts
```

The `helpers/dispute-helper.repository.ts` file is currently empty. The active helper repository is under `repositories/`.

---

## 14. Route Registration

The module is exported through:

`src/modules/dispute/index.ts`

The application registers it under:

```typescript
app.use(
  "/api/v1/disputes",
  disputeRoutes
);
```

Therefore, the module's API base path is:

`/api/v1/disputes`

---

## 15. Design Principles

The current implementation follows these principles:

1. Dispute classification is determined by backend execution state.
2. Dispute creation is restricted to the project Client.
3. Professionals use Negotiation response endpoints rather than dispute creation.
4. Dispute and Negotiation remain separate domain concepts.
5. Database writes are grouped in a Prisma transaction.
6. Execution Audit records preserve dispute creation history.
7. Redis is used for read optimization, not as the source of truth.
8. Authorization is checked before cached data is returned.
9. Event publishing uses the existing event infrastructure.
10. Prisma models and service functionality must be documented separately when a workflow is not implemented.

---

## 16. Documentation Structure

The remaining documentation is organized as follows:

| Phase | Documentation |
|---|---|
| Phase 1 | Dispute Module Overview |
| Phase 2 | Dispute Business Rules |
| Phase 3 | Database Design |
| Phase 4 | API Documentation |
| Phase 5 | Dispute Lifecycle and State Transitions |
| Phase 6 | Authorization and Permission Matrix |
| Phase 7 | Redis Caching Strategy |
| Phase 8 | Event and Notification Integration |
| Phase 9 | Execution Audit Logging |
| Phase 10 | Administrative Review and Resolution Workflow |
| Phase 11 | ActionRequest Integration |
| Phase 12 | Testing Guide |

Each phase must reflect the actual backend implementation. Planned functionality will be clearly marked as planned rather than documented as completed.

############################################################################################################

# Dispute Module — Business Rules

## 1. Dispute Creation Authority

### 1.1 Client-Only Dispute Creation

Only the project client can create a dispute for a milestone.

The controller identifies the client using:

- `context.project.createdById`
- Authenticated user ID: `req.user.id`

If the authenticated user is not the project creator, the request is rejected with:

- HTTP Status: `403 Forbidden`
- Error Code: `INSUFFICIENT_PERMISSIONS`
- Message: `Only the project client can create a dispute for this milestone.`

Assigned professionals cannot create disputes through this endpoint. They must use the Negotiation response endpoints instead.

### 1.2 Execution Access

Before creating a dispute, the controller calls:

`ExecutionPermissionService.ensureExecutionAccess(context.projectId, userId)`

Therefore, the user must first pass the existing execution-access authorization checks. Being authenticated alone is insufficient.

---

## 2. Dispute Eligibility Rules

A dispute can be created only when the milestone satisfies one of the two supported conditions.

The backend determines the dispute origin automatically. The client does not select `PRE_SUBMISSION` or `POST_SUBMISSION` in the request.

### 2.1 Pre-Submission Dispute

A pre-submission dispute is eligible when:

- No non-deleted submission exists for the milestone.
- The milestone status is `IN_PROGRESS`.
- No dispute already exists for the milestone.

**Classification:**

`DisputeOrigin.PRE_SUBMISSION`

**Milestone transition:**

`IN_PROGRESS → UNDER_DISPUTE`

The milestone update is conditional on its current status still being `IN_PROGRESS`.

Audit action:

`PRE_SUBMISSION_DISPUTE_CREATED`

### 2.2 Post-Submission Dispute

A post-submission dispute is eligible when:

- A latest non-deleted submission exists.
- The latest submission status is `REJECTED`.
- The milestone status is `REVISION_LIMIT_REACHED`.
- No dispute already exists for the milestone.

**Classification:**

`DisputeOrigin.POST_SUBMISSION`

**Milestone transition:**

`REVISION_LIMIT_REACHED → NEGOTIATION`

The milestone update is conditional on its current status still being `REVISION_LIMIT_REACHED`.

Audit action:

`POST_SUBMISSION_DISPUTE_CREATED`

### 2.3 Latest Submission Selection

The classification logic considers the latest non-deleted submission:

- Filters submissions using `deletedAt: null`.
- Orders by `submissionNumber` descending.
- Selects only one record.

Older submissions do not determine the dispute classification when a newer non-deleted submission exists.

### 2.4 Ineligible Milestones

Dispute creation is rejected when neither classification condition is satisfied.

Examples include:

- A milestone that is not `IN_PROGRESS` and has no submission.
- A milestone whose latest submission is not `REJECTED`.
- A milestone whose latest submission is rejected but whose milestone status is not `REVISION_LIMIT_REACHED`.
- A milestone that already has a dispute.

The classification component throws errors for these conditions. The exact HTTP error mapping depends on the application's global error handling.

---

## 3. One Dispute Per Milestone

A milestone can have only one dispute.

This is enforced at the database level through the unique constraint:

`Dispute.milestoneId @unique`

The classification logic also checks whether a dispute already exists before proceeding.

The controller additionally handles Prisma error `P2002` and converts it into:

- HTTP Status: `409 Conflict`
- Error Code: `CONFLICT`
- Message: `A dispute already exists for this milestone.`

The database constraint is the final protection against duplicate dispute creation.

---

## 4. Dispute Initial State

Every newly created dispute receives the following initial values:

| Field | Initial value |
|---|---|
| `origin` | Automatically classified origin |
| `status` | `OPEN` |
| `reason` | Request-provided reason |
| `requestedResolution` | Request value, if provided |
| `holdStartedAt` | Current date and time |
| `negotiationCount` | Database default: `0` |
| `resolvedAt` | `null` |
| `closedAt` | `null` |

The backend does not initialize a dispute directly in `UNDER_REVIEW`, `RESOLUTION_PROPOSED`, or `CLOSED`.

---

## 5. Transactional Creation Rules

Dispute creation runs inside a Prisma database transaction.

The following write operations belong to the same transaction:

1. Create the dispute record.
2. Update the milestone status.
3. Create the execution audit record.

If one of these transactional operations fails, the database transaction is rolled back.

### 5.1 Pre-Submission Transaction

The transaction creates:

- A dispute with origin `PRE_SUBMISSION`.
- Initial dispute status `OPEN`.
- Milestone status update to `UNDER_DISPUTE`.
- Execution audit action `PRE_SUBMISSION_DISPUTE_CREATED`.

### 5.2 Post-Submission Transaction

The transaction creates:

- A dispute with origin `POST_SUBMISSION`.
- Initial dispute status `OPEN`.
- Milestone status update to `NEGOTIATION`.
- Execution audit action `POST_SUBMISSION_DISPUTE_CREATED`.

### 5.3 Conditional Milestone Updates

Milestone updates use `updateMany` with an expected current status.

The repository checks that exactly one milestone was updated.

If the expected status no longer matches, the transaction fails with:

- HTTP Status: `409 Conflict`
- Error Code: `CONFLICT`
- Message: `Milestone is no longer in the expected state.`

This prevents the dispute workflow from blindly overwriting a milestone that has changed state.

### 5.4 Transaction Boundary Limitation

The classification and milestone-loading queries use the global Prisma client rather than the transaction client.

The dispute creation, milestone update, and audit writes use the transaction client.

Consequently, the eligibility reads are not part of the same transaction snapshot as the writes. The conditional milestone update and unique dispute constraint provide additional protection, but the classification and creation process is not one fully transaction-scoped read/write operation.

---

## 6. Execution Audit Rules

Every successful dispute creation produces an execution audit record.

The audit record contains:

- Project relation.
- Milestone relation.
- Actor relation.
- Dispute ID.
- Milestone ID.
- Project ID.
- Dispute origin.

The audit action depends on the dispute origin:

| Dispute origin | Audit action |
|---|---|
| `PRE_SUBMISSION` | `PRE_SUBMISSION_DISPUTE_CREATED` |
| `POST_SUBMISSION` | `POST_SUBMISSION_DISPUTE_CREATED` |

The audit record is created inside the same transaction as the dispute and milestone update.

Therefore, a successful dispute creation cannot commit without its corresponding creation audit record.

---

## 7. Event Publishing Rules

After the database transaction succeeds, the controller publishes the dispute-created event using:

`DisputePublisher.publishDisputeCreated()`

The event payload contains:

- `disputeId`
- `projectId`
- `createdById`

The publisher submits the event using:

`NotificationJobType.DISPUTE_CREATED`

Event publishing occurs after the database transaction commits. It is not part of the database transaction.

The controller then invalidates the relevant Redis cache entries.

**Important implementation consequence:** if event publishing fails after the database transaction commits, the dispute may already exist even though the API request returns an error. Cache invalidation may also not execute in that failure path.

---

## 8. Dispute Retrieval Authorization

Both dispute retrieval endpoints require execution access.

### 8.1 Retrieve by Dispute ID

Before reading the cache or retrieving the dispute:

1. Resolve the project ID associated with the dispute.
2. Return `404` if the dispute does not exist.
3. Call `ensureExecutionAccess(projectId, userId)`.
4. Read the Redis cache.
5. If the cache misses, retrieve the dispute from the database.

### 8.2 Retrieve by Milestone ID

Before reading the cache or retrieving the dispute:

1. Resolve the project ID associated with the milestone.
2. Return `404` if the milestone does not exist.
3. Call `ensureExecutionAccess(projectId, userId)`.
4. Read the Redis cache.
5. If the cache misses, retrieve the dispute from the database.

Authorization is performed before cache access. A cached response does not bypass execution-access checks.

---

## 9. Request Validation Contract and Current Gap

The `create-dispute.dto.ts` file defines the following Zod contract:

| Field | Defined validation |
|---|---|
| `milestoneId` | UUID string |
| `reason` | Trimmed string, minimum 10 characters, maximum 2,000 characters |
| `requestedResolution` | Optional trimmed string, maximum 2,000 characters |

However, the current controller:

- Reads `milestoneId` from the URL parameter.
- Casts `req.body` to `CreateDisputeDto`.
- Does not call `createDisputeSchema.parse()` or `safeParse()` in the shown implementation.

There is also a contract mismatch: the Zod schema requires `milestoneId` in the body, while the controller obtains it from the route parameter.

Therefore, the validation rules are defined in the DTO file, but this controller does not itself enforce them. Do not treat these constraints as guaranteed runtime validation until the schema is wired into the request-validation pipeline.

---

## 10. Current Business-Rule Boundaries

The following capabilities are not implemented by the current Dispute service/controller flow:

- Admin review and assignment of disputes.
- Transitioning a dispute to `UNDER_REVIEW`.
- Publishing a formal dispute result.
- Proposing or accepting a dispute resolution.
- Closing or terminating a dispute.
- Updating `resolvedAt` or `closedAt`.
- Updating dispute status through a dedicated workflow.
- Integrating dispute resolution with `ActionRequest`.
- Incrementing `negotiationCount` through the current dispute workflow.

Supporting elements exist in the codebase, including repository methods, schema relations, audit enum values, and publisher methods. Their existence does not mean the corresponding business workflows are implemented.

---

## 11. Business-Rule Summary

| Rule | Current implementation |
|---|---|
| Only project client can create a dispute | Implemented |
| User must pass execution-access authorization | Implemented |
| Dispute origin determined automatically | Implemented |
| Pre-submission eligibility | Implemented |
| Post-submission eligibility | Implemented |
| Latest non-deleted submission used | Implemented |
| One dispute per milestone | Implemented |
| Initial dispute status is `OPEN` | Implemented |
| Milestone transition depends on dispute origin | Implemented |
| Conditional milestone status update | Implemented |
| Creation audit in the same transaction | Implemented |
| Dispute-created event publication | Implemented |
| Authorization before cache retrieval | Implemented |
| Zod request validation in this controller | Not wired |
| Admin review and resolution workflow | Not implemented |
| Dispute closure workflow | Not implemented |
| ActionRequest integration | Not implemented in the current dispute flow |

**Phase 2 conclusion:** The current backend implements client-side dispute initiation, eligibility classification, initial dispute creation, milestone state transition, execution auditing, event publication, and authorized retrieval. It does not yet implement the complete dispute lifecycle after creation.

###########################################################################################################

# Dispute Module — Database Design

## 1. Database Overview

The Dispute domain is built around two primary models:

1. `Dispute` — stores the dispute raised against a milestone.
2. `DisputeResult` — stores the formal decision and explanation associated with a dispute.

It also integrates with existing models:

- `Milestone`
- `User`
- `ExecutionAudit`
- `ActionRequest`

The database enforces one dispute per milestone and one result per dispute.

---

## 2. Dispute Model

**Model:** `Dispute`

**Database table:** Prisma model does not explicitly declare an `@@map`, so the table uses Prisma's default model-to-table naming.

### 2.1 Fields

| Field | Type | Constraint / Default | Purpose |
|---|---|---|---|
| `id` | String (UUID) | Primary key, generated UUID | Unique dispute identifier |
| `milestoneId` | String (UUID) | Unique | Associated milestone |
| `createdById` | String (UUID) | Required | User who created the dispute |
| `status` | `DisputeStatus` | Required | Current dispute state |
| `origin` | `DisputeOrigin` | Required | Dispute classification |
| `reason` | String | PostgreSQL Text | Reason for raising the dispute |
| `requestedResolution` | String? | Nullable, PostgreSQL Text | Requested outcome |
| `holdStartedAt` | DateTime | Required | Time at which the hold began |
| `resolvedAt` | DateTime? | Nullable | Resolution timestamp |
| `closedAt` | DateTime? | Nullable | Closure timestamp |
| `negotiationCount` | Int | Default `0` | Negotiation count |
| `createdAt` | DateTime | Default `now()` | Creation timestamp |
| `updatedAt` | DateTime | Auto-updated | Last update timestamp |
| `holdDurationSeconds` | Int | Default `0` | Stored hold duration |

### 2.2 Relationships

```prisma
milestone Milestone @relation(
  fields: [milestoneId],
  references: [id],
  onDelete: Cascade
)

createdBy User @relation(
  fields: [createdById],
  references: [id],
  onDelete: Restrict
)

result DisputeResult?
```

Relationship behavior:

- Every dispute belongs to exactly one milestone.
- A milestone can have zero or one dispute.
- Every dispute has one creator.
- A dispute can have zero or one result.
- Deleting a milestone cascades to its dispute.
- Deleting the creator is restricted while the dispute references that user.

### 2.3 Important Constraints

**One dispute per milestone**

```prisma
milestoneId String @unique @db.Uuid
```

This is the database-level guarantee that a milestone cannot have multiple disputes.

**Creator deletion restriction**

```prisma
onDelete: Restrict
```

A referenced dispute creator cannot be deleted through a cascading deletion.

---

## 3. DisputeStatus Enum

```prisma
enum DisputeStatus {
  OPEN
  UNDER_REVIEW
  RESOLUTION_PROPOSED
  CLOSED
}
```

| Status | Meaning |
|---|---|
| `OPEN` | Dispute has been created |
| `UNDER_REVIEW` | Dispute is in review |
| `RESOLUTION_PROPOSED` | A resolution has been proposed |
| `CLOSED` | Dispute is closed |

**Current implementation:** The creation service initializes disputes with `OPEN`.

The other statuses are present in the database enum, but the current Dispute service/controller does not implement their lifecycle transitions.

There is no `RESOLVED` value in this enum.

---

## 4. DisputeOrigin Enum

```prisma
enum DisputeOrigin {
  PRE_SUBMISSION
  POST_SUBMISSION
}
```

| Origin | Classification condition |
|---|---|
| `PRE_SUBMISSION` | No non-deleted submission exists and milestone is `IN_PROGRESS` |
| `POST_SUBMISSION` | Latest non-deleted submission is `REJECTED` and milestone is `REVISION_LIMIT_REACHED` |

The origin is determined by backend classification logic. It is not selected directly by the client.

---

## 5. DisputeResult Model

**Model:** `DisputeResult`

**Database table:** `dispute_results`

This model stores the formal result associated with a dispute.

### 5.1 Fields

| Field | Type | Constraint / Default | Purpose |
|---|---|---|---|
| `id` | String (UUID) | Primary key, generated UUID | Unique result identifier |
| `disputeId` | String (UUID) | Unique | Associated dispute |
| `decision` | `DisputeDecision` | Required | Formal decision |
| `explanation` | String | PostgreSQL Text | Explanation of the decision |
| `resultPublishedAt` | DateTime | Required | Publication timestamp |
| `createdAt` | DateTime | Default `now()` | Creation timestamp |
| `updatedAt` | DateTime | Auto-updated | Last update timestamp |

### 5.2 Relationship

```prisma
dispute Dispute @relation(
  fields: [disputeId],
  references: [id],
  onDelete: Cascade
)

actionRequest ActionRequest?
```

The relationship is one-to-one because `disputeId` is unique.

A dispute can have at most one result.

Deleting a dispute cascades to its associated result.

### 5.3 DisputeDecision Enum

```prisma
enum DisputeDecision {
  FULL_PAYMENT
  PARTIAL_PAYMENT
  NO_PAYMENT
}
```

| Decision | Meaning |
|---|---|
| `FULL_PAYMENT` | Full payment decision |
| `PARTIAL_PAYMENT` | Partial payment decision |
| `NO_PAYMENT` | No payment decision |

These are the decision values defined by the current schema.

**Implementation boundary:** The current Dispute service/controller does not create or publish `DisputeResult` records. The model and enum establish the database structure, not a completed result-publication workflow.

---

## 6. Milestone Model Integration

The `Milestone` model contains:

```prisma
dispute Dispute?
```

This establishes the optional one-to-one relationship from the milestone side.

Relevant milestone fields include:

| Field | Type | Purpose |
|---|---|---|
| `id` | UUID | Milestone identifier |
| `projectId` | UUID | Parent project |
| `agreementParticipantId` | UUID | Assigned agreement participant |
| `status` | `MilestoneStatus` | Current milestone state |
| `deletedAt` | DateTime? | Soft-deletion timestamp |

Relevant milestone statuses:

```prisma
enum MilestoneStatus {
  NOT_STARTED
  IN_PROGRESS
  SUBMITTED
  REVISION_REQUESTED
  REVISION_LIMIT_REACHED
  NEGOTIATION
  UNDER_DISPUTE
  COMPLETED
}
```

### 6.1 Dispute-Related Transitions

| Dispute origin | Expected current status | New milestone status |
|---|---|---|
| `PRE_SUBMISSION` | `IN_PROGRESS` | `UNDER_DISPUTE` |
| `POST_SUBMISSION` | `REVISION_LIMIT_REACHED` | `NEGOTIATION` |

The service performs these updates conditionally through the repository.

The database schema permits these statuses, while the service implements the two transitions above.

---

## 7. User Relationship

The `Dispute` model contains:

```prisma
createdBy User @relation(
  fields: [createdById],
  references: [id],
  onDelete: Restrict
)
```

This records the user who initiated the dispute.

The dispute response mapper also retrieves the creator's profile information through the related user record.

The current creation controller restricts dispute creation to the project client.

The database itself does not encode that client-only authorization rule. That rule is enforced by application logic.

---

## 8. ExecutionAudit Integration

The `ExecutionAudit` model stores execution-related audit records.

Relevant fields:

| Field | Type | Purpose |
|---|---|---|
| `projectId` | UUID | Associated project |
| `actorId` | UUID? | User performing the action |
| `milestoneId` | UUID? | Associated milestone |
| `action` | `ExecutionAuditAction` | Recorded action |
| `metadata` | JSON? | Additional event information |
| `createdAt` | DateTime | Audit timestamp |

Dispute-related audit actions present in the schema include:

- `PRE_SUBMISSION_DISPUTE_CREATED`
- `POST_SUBMISSION_DISPUTE_CREATED`
- `DISPUTE_UNDER_REVIEW`
- `DISPUTE_RESULT_PUBLISHED`
- `DISPUTE_CONTINUATION_REQUESTED`
- `DISPUTE_CONTINUED`
- `DISPUTE_TERMINATED`
- `DISPUTE_CLOSED`

**Current implementation:** The creation service writes the first two actions. The remaining enum values are available in the schema but are not evidence that their corresponding workflows are implemented.

---

## 9. ActionRequest Integration

The `ActionRequest` model contains:

```prisma
disputeResultId String? @unique @db.Uuid

disputeResult DisputeResult? @relation(
  fields: [disputeResultId],
  references: [id],
  onDelete: Cascade
)
```

This establishes an optional one-to-one relationship between an action request and a dispute result.

Relevant fields include:

| Field | Type | Purpose |
|---|---|---|
| `id` | UUID | Action request identifier |
| `type` | `ActionRequestType` | Requested action type |
| `status` | `ActionRequestStatus` | Current request status |
| `deadline` | DateTime | Response deadline |
| `completedAt` | DateTime? | Completion timestamp |
| `disputeResultId` | UUID? | Associated dispute result |

The schema also connects `ActionRequest` to `Negotiation` through an optional unique `negotiationId`.

**Current implementation boundary:** The Dispute module does not currently create or process ActionRequests as part of its dispute flow. The relation exists at the schema level.

---

## 10. Database Integrity Summary

| Integrity rule | Database enforcement |
|---|---|
| Unique dispute identifier | Primary key on `id` |
| One dispute per milestone | Unique `milestoneId` |
| Dispute must reference a milestone | Foreign key |
| Dispute must reference a creator | Foreign key |
| Creator deletion restricted | `onDelete: Restrict` |
| One result per dispute | Unique `disputeId` |
| Result must reference a dispute | Foreign key |
| Dispute deletion cascades to result | `onDelete: Cascade` |
| Milestone deletion cascades to dispute | `onDelete: Cascade` |
| One ActionRequest per dispute result | Unique `disputeResultId` |

---

## 11. Database Design Boundaries

The schema provides the persistence foundation for a broader dispute lifecycle:

- Dispute initiation.
- Review.
- Resolution proposal.
- Formal result publication.
- Follow-up action request.
- Dispute closure.

However, only dispute initiation and its associated milestone/audit writes are implemented in the current Dispute service/controller.

Do not treat the presence of enums, relationships, or audit actions as proof that the corresponding application workflows exist.

---

## 12. Phase 3 Conclusion

The database design establishes:

1. One dispute per milestone.
2. Two supported dispute origins.
3. Four dispute statuses.
4. Three formal decision types.
5. One optional result per dispute.
6. Audit integration with project and milestone execution.
7. An optional ActionRequest relationship for dispute results.

The schema is structurally prepared for a larger dispute lifecycle, but the application layer currently implements only its initial creation and retrieval functionality.

###########################################################################################################

# Dispute Module — API Documentation

## 1. API Overview

**Base URL:**

```http
/api/v1/disputes
```

All three routes use the `authenticate` middleware.

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/milestones/:milestoneId` | Create a dispute for a milestone |
| GET | `/:disputeId` | Retrieve a dispute by its ID |
| GET | `/milestones/:milestoneId` | Retrieve the dispute associated with a milestone |

---

## 2. Create Dispute

### Endpoint

```http
POST /api/v1/disputes/milestones/:milestoneId
```

### Purpose

Creates a dispute against a milestone.

The backend automatically determines whether the dispute is `PRE_SUBMISSION` or `POST_SUBMISSION` based on the milestone and its latest submission.

Only the project client can create a dispute.

### Authentication

Required.

```http
Authorization: Bearer <access_token>
```

### Path Parameters

| Parameter | Type | Required | Description |
|---|---|---|---|
| `milestoneId` | UUID string | Yes | ID of the milestone for which the dispute is being created |

### Request Body

```json
{
  "reason": "The agreed milestone requirements have not been fulfilled.",
  "requestedResolution": "I request that the milestone requirements be reviewed before proceeding."
}
```

| Field | Type | Required | Description |
|---|---|---|---|
| `reason` | String | Yes | Explanation of why the client is raising the dispute |
| `requestedResolution` | String | No | Resolution requested by the client |

### DTO Validation Definition

The current `create-dispute.dto.ts` defines:

| Field | Defined Zod constraint |
|---|---|
| `milestoneId` | UUID string |
| `reason` | Trimmed string, 10–2,000 characters |
| `requestedResolution` | Optional trimmed string, maximum 2,000 characters |

**Important implementation discrepancy:**

The route obtains `milestoneId` from the URL, but the Zod schema also requires it in the request body.

Furthermore, the controller only casts `req.body` to `CreateDisputeDto`; it does not invoke `createDisputeSchema.parse()` or `safeParse()`.

The example body above reflects the fields actually consumed by the controller. Do not assume the defined Zod constraints are enforced by this endpoint until validation is wired into the request pipeline.

### Backend Processing Flow

1. Read authenticated user ID from `req.user.id`.
2. Read `milestoneId` from route parameters.
3. Retrieve milestone and project context.
4. Verify execution access.
5. Verify that the authenticated user is the project client.
6. Start a Prisma transaction.
7. Determine dispute origin.
8. Create the dispute.
9. Update milestone status.
10. Create execution audit record.
11. Commit the transaction.
12. Publish `DISPUTE_CREATED`.
13. Invalidate milestone and dispute Redis cache entries.
14. Return the created dispute.

### Success Response

**HTTP Status:** `201 Created`

```json
{
  "success": true,
  "message": "Dispute created successfully.",
  "data": {
    "id": "dispute-uuid",
    "milestoneId": "milestone-uuid",
    "createdById": "user-uuid",
    "origin": "PRE_SUBMISSION",
    "status": "OPEN",
    "reason": "The agreed milestone requirements have not been fulfilled.",
    "requestedResolution": "I request that the milestone requirements be reviewed before proceeding.",
    "holdStartedAt": "2026-11-28T10:30:00.000Z",
    "holdDurationSeconds": 0,
    "negotiationCount": 0,
    "resolvedAt": null,
    "closedAt": null,
    "createdAt": "2026-11-28T10:30:00.000Z",
    "updatedAt": "2026-11-28T10:30:00.000Z"
  }
}
```

The values above are illustrative. The actual `origin`, timestamps, and IDs depend on the database and milestone state.

### Possible Errors

| HTTP Status | Error | Condition |
|---|---|---|
| 401 | Authentication error | User is not authenticated; handled by authentication middleware |
| 403 | `INSUFFICIENT_PERMISSIONS` | User is not the project client |
| 404 | `MILESTONE_NOT_FOUND` | Milestone does not exist |
| 409 | `CONFLICT` | A dispute already exists for the milestone |
| 409 | `CONFLICT` | Milestone is no longer in the expected state |

Other execution-access and internal errors are passed to the global error handler.

---

## 3. Get Dispute by ID

### Endpoint

```http
GET /api/v1/disputes/:disputeId
```

### Purpose

Retrieves the details of a particular dispute using its unique dispute ID.

### Authentication

Required.

```http
Authorization: Bearer <access_token>
```

### Path Parameters

| Parameter | Type | Required | Description |
|---|---|---|---|
| `disputeId` | UUID string | Yes | Unique dispute identifier |

The current `DisputeIdParamDto` defines `disputeId` as a string. It does not itself perform UUID validation.

### Request Body

None.

### Backend Processing Flow

1. Read `disputeId` from route parameters.
2. Resolve the project ID associated with the dispute.
3. Return `404` if the dispute does not exist.
4. Verify execution access for the resolved project.
5. Check Redis for the dispute detail cache.
6. If a cache hit occurs, return the cached response.
7. If a cache miss occurs, retrieve dispute details from PostgreSQL.
8. Map the database record into `DisputeResponse`.
9. Store the response in Redis.
10. Return the dispute.

Authorization is performed before reading cached data.

### Success Response

**HTTP Status:** `200 OK`

```json
{
  "success": true,
  "data": {
    "id": "dispute-uuid",
    "milestoneId": "milestone-uuid",
    "createdById": "user-uuid",
    "origin": "POST_SUBMISSION",
    "status": "OPEN",
    "reason": "The submitted milestone does not satisfy the agreed requirements.",
    "requestedResolution": "Review the rejected submission.",
    "holdStartedAt": "2026-11-28T10:30:00.000Z",
    "holdDurationSeconds": 0,
    "negotiationCount": 0,
    "resolvedAt": null,
    "closedAt": null,
    "createdAt": "2026-11-28T10:30:00.000Z",
    "updatedAt": "2026-11-28T10:30:00.000Z"
  }
}
```

### Possible Errors

| HTTP Status | Error | Condition |
|---|---|---|
| 401 | Authentication error | User is not authenticated |
| 403 | Execution-access error | User does not have access to the project |
| 404 | `NOT_FOUND` | Dispute does not exist |
| 500 | Internal error | Unexpected database or application failure |

---

## 4. Get Dispute by Milestone ID

### Endpoint

```http
GET /api/v1/disputes/milestones/:milestoneId
```

### Purpose

Retrieves the dispute associated with a particular milestone.

Since `Dispute.milestoneId` is unique, a milestone can have at most one dispute.

### Authentication

Required.

```http
Authorization: Bearer <access_token>
```

### Path Parameters

| Parameter | Type | Required | Description |
|---|---|---|---|
| `milestoneId` | UUID string | Yes | Milestone identifier |

### Query Parameters

| Parameter | Type | Default | Description |
|---|---|---|---|
| `page` | Number | `1` | Requested page |
| `limit` | Number | `10` | Requested page size |

### Example Request

```http
GET /api/v1/disputes/milestones/550e8400-e29b-41d4-a716-446655440000?page=1&limit=10
```

### Request Body

None.

### Backend Processing Flow

1. Read `milestoneId` from route parameters.
2. Convert `page` and `limit` query values to numbers.
3. Resolve the project ID associated with the milestone.
4. Return `404` if the milestone does not exist.
5. Verify execution access for the project.
6. Check Redis using the milestone ID, page, and limit.
7. If a cache hit occurs, return the cached list response.
8. If a cache miss occurs, retrieve the dispute using `findByMilestone`.
9. Map the dispute into the list response.
10. Store the response in Redis.
11. Return the result.

### Success Response — Dispute Exists

**HTTP Status:** `200 OK`

```json
{
  "success": true,
  "data": {
    "disputes": [
      {
        "id": "dispute-uuid",
        "milestoneId": "milestone-uuid",
        "createdById": "user-uuid",
        "origin": "PRE_SUBMISSION",
        "status": "OPEN",
        "reason": "The agreed milestone requirements have not been fulfilled.",
        "requestedResolution": null,
        "holdStartedAt": "2026-11-28T10:30:00.000Z",
        "holdDurationSeconds": 0,
        "negotiationCount": 0,
        "resolvedAt": null,
        "closedAt": null,
        "createdAt": "2026-11-28T10:30:00.000Z",
        "updatedAt": "2026-11-28T10:30:00.000Z"
      }
    ],
    "total": 1,
    "page": 1,
    "limit": 10,
    "totalPages": 1
  }
}
```

### Success Response — No Dispute Exists

**HTTP Status:** `200 OK`

```json
{
  "success": true,
  "data": {
    "disputes": [],
    "total": 0,
    "page": 1,
    "limit": 10,
    "totalPages": 0
  }
}
```

### Possible Errors

| HTTP Status | Error | Condition |
|---|---|---|
| 401 | Authentication error | User is not authenticated |
| 403 | Execution-access error | User does not have access to the project |
| 404 | `NOT_FOUND` | Milestone does not exist |
| 500 | Internal error | Unexpected database or application failure |

---

## 5. Response Interfaces

### 5.1 DisputeResponse

Source:

`src/modules/dispute/interfaces/dispute-response.interface.ts`

```ts
export interface DisputeResponse {
  id: string;
  milestoneId: string;
  createdById: string;
  origin: DisputeOrigin;
  status: DisputeStatus;
  reason: string;
  requestedResolution: string | null;
  holdStartedAt: Date | null;
  holdDurationSeconds: number;
  negotiationCount: number;
  resolvedAt: Date | null;
  closedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
```

### 5.2 DisputeListResponse

Source:

`src/modules/dispute/interfaces/dispute-list-response.interface.ts`

```ts
export interface DisputeListResponse {
  disputes: DisputeResponse[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
```

---

## 6. API Pagination Behavior

The milestone dispute endpoint accepts `page` and `limit`.

However, the database enforces:

```prisma
milestoneId String @unique @db.Uuid
```

Therefore, a milestone can have zero or one dispute.

The current service does not perform actual pagination for this endpoint. It returns:

| Condition | `total` | `totalPages` |
|---|---:|---:|
| No dispute | 0 | 0 |
| One dispute | 1 | 1 |

The page and limit values are echoed in the response.

The controller currently converts query values using `Number()` without explicit validation for negative values, zero, non-numeric input, or excessively large limits.

---

## 7. Redis Cache Behavior

The current Dispute module uses Redis for retrieval caching.

### 7.1 Detail Cache

Key:

```text
dispute:{disputeId}
```

Used by:

```http
GET /api/v1/disputes/:disputeId
```

### 7.2 Milestone Dispute Cache

Key:

```text
disputes:{milestoneId}:{page}:{limit}
```

Used by:

```http
GET /api/v1/disputes/milestones/:milestoneId
```

### 7.3 Cache TTL

```ts
const DISPUTE_TTL = 60 * 5;
```

Cache entries expire after 300 seconds (5 minutes).

### 7.4 Cache Invalidation

After successful dispute creation, the controller calls:

```ts
await Promise.all([
  DisputeCache.invalidateMilestone(milestoneId),
  DisputeCache.invalidateDispute(dispute.id),
]);
```

The milestone invalidation removes matching paginated list keys. The detail invalidation deletes the dispute detail key.

---

## 8. Current API Coverage

| Capability | API available |
|---|---|
| Create dispute | Yes |
| Retrieve dispute by ID | Yes |
| Retrieve dispute by milestone | Yes |
| List all disputes across projects | No route exposed |
| Admin review | No |
| Publish dispute result | No |
| Propose resolution | No |
| Accept/reject resolution | No |
| Close dispute | No |
| Retrieve dispute result | No |

The repository contains a `findAll(page, limit)` method, but the current Dispute router and controller do not expose it.

The existence of publisher methods for resolution proposals, resolution, and closure also does not mean those API workflows are implemented.

---

## 9. API Implementation Notes and Known Gaps

The following points should be addressed before treating the API contract as production-ready:

1. **Zod validation is wired:** Path parameters, create body, and pagination query values are parsed with runtime schemas.
2. **DTO mismatch is resolved:** `milestoneId` comes from the route parameter and is not required in the body.
3. **Path parameters are validated:** Route parameter schemas are parsed at runtime.
4. **Pagination is validated:** `page`/`limit` are bounded (defaults 1/10; maxima 100000/100).
5. **Handle post-commit event failures:** The database transaction can commit before event publication fails. Consider a transactional outbox or equivalent reliable publishing mechanism.
6. **Define lifecycle APIs:** Review, result publication, resolution, and closure are not exposed by the current router; those remain business-decision blockers.

---

## 10. Phase 4 Conclusion

The current Dispute API supports three operations:

- Creating a dispute for a milestone.
- Retrieving a dispute by its ID.
- Retrieving the dispute associated with a milestone.

All routes require authentication and apply execution-access authorization.

The API currently covers dispute initiation and retrieval only. The rest of the dispute lifecycle is not exposed through the current Dispute routes.

###########################################################################################################

# Dispute Module — Internal Implementation Architecture

## 1. Architecture Overview

The Dispute module follows a layered architecture.

```text
HTTP Request
     |
     v
Dispute Routes
     |
     v
Authentication Middleware
     |
     v
Dispute Controller
     |
     +----------------------------+
     |                            |
     v                            v
Dispute Repository       Execution Permission Service
     |                            |
     +-------------+--------------+
                   |
                   v
             Dispute Service
                   |
                   v
      Dispute Classification Middleware
                   |
                   v
       Dispute Helper Repository
                   |
                   v
          Dispute Classification
                   |
          +--------+--------+
          |                 |
          v                 v
   PRE_SUBMISSION    POST_SUBMISSION
          |                 |
          v                 v
   Create Dispute     Create Dispute
          |                 |
          v                 v
   Update Milestone   Update Milestone
          |                 |
          v                 v
   Create Audit       Create Audit
          |                 |
          +--------+--------+
                   |
                   v
          Database Transaction
                   |
                   v
          Dispute Controller
                   |
          +--------+--------+
          |                 |
          v                 v
    Event Publisher    Cache Invalidation
          |                 |
          +--------+--------+
                   |
                   v
             HTTP Response
```

The diagram represents the intended execution order of the current implementation. Event publishing and cache invalidation occur after the database transaction commits.

---

## 2. Routes Layer

**File:**

`src/modules/dispute/routes/dispute.routes.ts`

The routes layer defines the public HTTP endpoints and applies authentication.

Current routes:

```ts
router.post(
  "/milestones/:milestoneId",
  authenticate,
  DisputeController.create
);

router.get(
  "/:disputeId",
  authenticate,
  DisputeController.getById
);

router.get(
  "/milestones/:milestoneId",
  authenticate,
  DisputeController.getByMilestone
);
```

The router is registered in:

`src/app.ts`

```ts
app.use("/api/v1/disputes", disputeRoutes);
```

### Responsibilities

- Define HTTP methods and paths.
- Apply authentication middleware.
- Delegate requests to the appropriate controller method.

The routes do not directly implement dispute eligibility or business rules.

---

## 3. Controller Layer

**File:**

`src/modules/dispute/controllers/dispute.controller.ts`

The controller handles HTTP-level responsibilities and coordinates the other layers.

It currently contains three methods:

- `create()`
- `getById()`
- `getByMilestone()`

### 3.1 Create Controller

Method:

`DisputeController.create()`

#### Step 1 — Identify the authenticated user

```ts
const userId = req.user.id;
```

The authenticated user is obtained from the request authentication context.

#### Step 2 — Read the milestone ID

```ts
const { milestoneId } = req.params;
```

The milestone ID comes from the URL.

#### Step 3 — Read the request body

```ts
const dto = req.body as CreateDisputeDto;
```

The controller reads the reason and optional requested resolution.

It currently uses a TypeScript cast rather than invoking the Zod schema.

#### Step 4 — Retrieve creation context

```ts
const context =
  await DisputeRepository.findCreateContext(milestoneId);
```

The repository retrieves:

- Milestone ID.
- Project ID.
- Project creator ID.
- Agreement participant user ID.
- Invitation status.
- Associated agreement project ID.

If the milestone does not exist, the controller throws a `404 MILESTONE_NOT_FOUND` error.

#### Step 5 — Verify execution access

```ts
await ExecutionPermissionService.ensureExecutionAccess(
  context.projectId,
  userId
);
```

This verifies the user's access to the execution project.

#### Step 6 — Enforce client-only creation

```ts
const isClient =
  context.project.createdById === userId;
```

If the user is not the project creator, the controller throws:

```text
403 INSUFFICIENT_PERMISSIONS
```

The controller explicitly prevents assigned professionals from initiating disputes through this endpoint.

#### Step 7 — Execute the database transaction

```ts
result = await prisma.$transaction(
  (tx) =>
    DisputeService.createDispute(tx, {
      milestoneId,
      userId,
      reason: dto.reason,
      requestedResolution: dto.requestedResolution,
    })
);
```

The controller delegates dispute creation to the service.

#### Step 8 — Handle duplicate creation

The controller catches Prisma error `P2002` and maps it to:

```text
409 CONFLICT
A dispute already exists for this milestone.
```

#### Step 9 — Publish the event

After the transaction succeeds:

```ts
await DisputePublisher.publishDisputeCreated({
  disputeId: result.event.disputeId,
  projectId: result.event.projectId,
  createdById: result.event.createdById,
});
```

#### Step 10 — Invalidate Redis cache

```ts
await Promise.all([
  DisputeCache.invalidateMilestone(milestoneId),
  DisputeCache.invalidateDispute(dispute.id),
]);
```

#### Step 11 — Return the response

The controller returns HTTP `201 Created` with the created dispute.

---

### 3.2 Get Dispute Controller

Method:

`DisputeController.getById()`

Execution sequence:

1. Read `disputeId` from route parameters.
2. Resolve the owning project through `findProjectIdByDispute()`.
3. Return `404` if no project is found.
4. Verify execution access.
5. Check Redis using `DisputeCache.getDispute()`.
6. Return cached data if available.
7. Otherwise call `DisputeService.getDispute()`.
8. Cache the response.
9. Return HTTP `200`.

**Important:** Authorization happens before cache retrieval. A Redis cache hit cannot bypass the execution permission check.

---

### 3.3 Get Milestone Dispute Controller

Method:

`DisputeController.getByMilestone()`

Execution sequence:

1. Read `milestoneId` from route parameters.
2. Read `page` and `limit` from query parameters.
3. Apply defaults of page `1` and limit `10`.
4. Resolve the owning project.
5. Verify execution access.
6. Check the milestone-specific Redis cache.
7. Return cached data if available.
8. Otherwise call `DisputeService.getDisputes()`.
9. Cache the response.
10. Return HTTP `200`.

---

## 4. Service Layer

**File:**

`src/modules/dispute/services/dispute.service.ts`

The service contains the dispute business logic.

Current methods:

| Method | Visibility | Responsibility |
|---|---|---|
| `getDispute()` | Public static | Retrieve and map dispute details |
| `getDisputes()` | Public static | Retrieve the dispute associated with a milestone |
| `createDispute()` | Public static | Classify and delegate dispute creation |
| `createPreSubmissionDispute()` | Private static | Create a pre-submission dispute |
| `createPostSubmissionDispute()` | Private static | Create a post-submission dispute |

### 4.1 createDispute()

This is the main creation entry point.

It receives:

- Prisma transaction client.
- Milestone ID.
- Authenticated user ID.
- Reason.
- Optional requested resolution.

It calls:

```ts
DisputeClassificationMiddleware.determineDisputeType(
  request.milestoneId
);
```

The returned origin determines which creation method executes.

```text
createDispute()
      |
      v
determineDisputeType()
      |
      +-----------------------+
      |                       |
      v                       v
PRE_SUBMISSION          POST_SUBMISSION
      |                       |
      v                       v
createPreSubmission     createPostSubmission
```

Unsupported dispute types produce an error.

### 4.2 createPreSubmissionDispute()

This method performs three primary database operations.

**Operation 1 — Create the dispute**

Creates a dispute with:

```ts
origin: DisputeOrigin.PRE_SUBMISSION,
status: DisputeStatus.OPEN,
```

It also sets:

- Milestone ID.
- Creator ID.
- Reason.
- Requested resolution.
- `holdStartedAt` to the current time.

**Operation 2 — Update milestone status**

```ts
await DisputeHelperRepository.updateMilestoneStatus(
  tx,
  milestone.id,
  MilestoneStatus.UNDER_DISPUTE,
  [MilestoneStatus.IN_PROGRESS]
);
```

The milestone must still be `IN_PROGRESS`.

**Operation 3 — Create execution audit**

Creates an audit record with:

```ts
action: ExecutionAuditAction.PRE_SUBMISSION_DISPUTE_CREATED
```

The audit includes the project, milestone, actor, and dispute metadata.

Finally, the method returns:

- Mapped dispute response.
- Event context containing dispute ID, project ID, and creator ID.

### 4.3 createPostSubmissionDispute()

This method follows the same overall structure but uses the post-submission classification.

**Operation 1 — Create the dispute**

```ts
origin: DisputeOrigin.POST_SUBMISSION,
status: DisputeStatus.OPEN,
```

**Operation 2 — Update milestone status**

```ts
await DisputeHelperRepository.updateMilestoneStatus(
  tx,
  milestone.id,
  MilestoneStatus.NEGOTIATION,
  [MilestoneStatus.REVISION_LIMIT_REACHED]
);
```

The milestone must still be `REVISION_LIMIT_REACHED`.

**Operation 3 — Create execution audit**

Creates:

```ts
action: ExecutionAuditAction.POST_SUBMISSION_DISPUTE_CREATED
```

The method then returns the mapped dispute and event context.

---

## 5. Classification Layer

**File:**

`src/modules/dispute/middleware/dispute-classification.middleware.ts`

Class:

`DisputeClassificationMiddleware`

Method:

`determineDisputeType(milestoneId)`

Despite its name, this is not registered as Express middleware. It is a class method called directly by `DisputeService`.

### 5.1 Load the milestone

The method calls:

```ts
DisputeHelperRepository.findMilestoneForDispute(
  milestoneId
);
```

The query retrieves:

- Project.
- Agreement participant and user profile.
- Latest non-deleted submission.
- Existing dispute.

### 5.2 Check milestone existence

If no milestone is returned:

```text
Milestone not found.
```

### 5.3 Check existing dispute

If the milestone already has a dispute:

```text
A dispute already exists for this milestone.
```

### 5.4 Retrieve latest submission

The helper repository selects submissions using:

```ts
submissions: {
  where: {
    deletedAt: null,
  },
  orderBy: {
    submissionNumber: "desc",
  },
  take: 1,
}
```

Only the latest non-deleted submission is considered.

### 5.5 Determine PRE_SUBMISSION

Condition:

```ts
!latestSubmission &&
milestone.status === MilestoneStatus.IN_PROGRESS
```

Returns:

```ts
DisputeOrigin.PRE_SUBMISSION
```

If there is no submission but the milestone is not `IN_PROGRESS`, classification fails with:

```text
Pre-submission disputes can only be created for milestones in progress.
```

### 5.6 Determine POST_SUBMISSION

Condition:

```ts
latestSubmission.status === SubmissionStatus.REJECTED &&
milestone.status === MilestoneStatus.REVISION_LIMIT_REACHED
```

Returns:

```ts
DisputeOrigin.POST_SUBMISSION
```

If neither condition matches, classification fails with:

```text
This milestone is not eligible for dispute creation.
```

---

## 6. Repository Layer

The Dispute module has two active repositories.

### 6.1 DisputeRepository

**File:**

`src/modules/dispute/repositories/dispute.repository.ts`

This repository handles direct persistence operations for disputes and project-context lookups.

| Method | Purpose |
|---|---|
| `findProjectIdByDispute()` | Resolve project ID through dispute and milestone |
| `findProjectIdByMilestone()` | Resolve project ID through milestone |
| `findCreateContext()` | Retrieve project creator and agreement participant context |
| `create()` | Create a dispute using transaction client |
| `findById()` | Retrieve a dispute by ID |
| `findDetails()` | Retrieve dispute with creator profile and milestone context |
| `findByMilestone()` | Retrieve the dispute associated with a milestone |
| `findAll()` | Retrieve paginated disputes across all milestones |
| `update()` | Update a dispute using transaction client |

**Important:** `findAll()` and `update()` exist in the repository but are not currently used by the Dispute controller/service flow.

### 6.2 DisputeHelperRepository

**File:**

`src/modules/dispute/repositories/dispute-helper.repository.ts`

This repository handles supporting queries and milestone operations.

| Method | Purpose |
|---|---|
| `findMilestoneForDispute()` | Load milestone, project, participant, latest submission, and dispute |
| `findExistingDispute()` | Check whether a dispute exists for a milestone |
| `findLatestNegotiation()` | Retrieve the latest negotiation for a milestone |
| `updateMilestoneStatus()` | Update milestone status, optionally enforcing expected current status |
| `incrementNegotiationCount()` | Increment the dispute negotiation count |

**Important:** `findLatestNegotiation()` and `incrementNegotiationCount()` are present but are not called by the current Dispute service/controller.

---

## 7. Mapper Layer

**File:**

`src/modules/dispute/mappers/dispute.mapper.ts`

Class:

`DisputeMapper`

Methods:

- `toDisputeResponse()`
- `toDisputeResponseList()`

The mapper converts Prisma dispute records into the public `DisputeResponse` interface.

It maps:

- IDs.
- Origin.
- Status.
- Reason.
- Requested resolution.
- Hold timestamps and duration.
- Negotiation count.
- Resolution and closure timestamps.
- Creation and update timestamps.

The mapper does not expose the full Prisma relation graph returned by `findDetails()`.

This separates the database representation from the API response representation.

---

## 8. Transaction and Data Consistency

The controller starts the transaction:

```ts
prisma.$transaction(async (tx) => {
  return DisputeService.createDispute(tx, request);
});
```

The service passes the same transaction client to:

- `DisputeRepository.create()`
- `DisputeHelperRepository.updateMilestoneStatus()`
- `ExecutionAuditRepository.create()`

### Transactional operations

| Operation | Uses transaction client? |
|---|---|
| Create dispute | Yes |
| Update milestone status | Yes |
| Create execution audit | Yes |
| Classification milestone query | No |
| Load milestone in creation methods | No |
| Publish event | No |
| Redis invalidation | No |

The classification and milestone-loading methods use the global Prisma client. They are therefore outside the transaction client supplied by the controller.

The database writes are grouped transactionally, but the entire read-classify-write process is not fully transaction-scoped.

### Duplicate Protection

Two protections exist:

1. Classification checks for an existing dispute.
2. The unique constraint on `Dispute.milestoneId` prevents duplicate records at the database level.

The controller translates Prisma `P2002` into a conflict response.

---

## 9. Event Publishing Layer

**File:**

`src/modules/event/publishers/dispute.publisher.ts`

The publisher provides these methods:

| Method | Event type |
|---|---|
| `publishDisputeCreated()` | `DISPUTE_CREATED` |
| `publishResolutionProposed()` | `DISPUTE_RESOLUTION_PROPOSED` |
| `publishDisputeResolved()` | `DISPUTE_RESOLVED` |
| `publishDisputeClosed()` | `DISPUTE_CLOSED` |

The current Dispute controller calls only:

```ts
DisputePublisher.publishDisputeCreated()
```

The other publisher methods are available but are not called by the current Dispute service/controller.

---

## 10. Cache Layer

**File:**

`src/modules/dispute/cache/dispute.cache.ts`

The cache layer stores retrieval responses in Redis.

Current operations include:

- Get dispute detail.
- Set dispute detail.
- Get milestone dispute list.
- Set milestone dispute list.
- Invalidate milestone dispute list keys.
- Invalidate a dispute detail key.
- Invalidate all dispute keys.

The cache is used by the two retrieval controller methods.

The cache is not used to make authorization decisions. The controller resolves the project and verifies access before reading cached data.

---

## 11. Complete Creation Sequence

The complete current creation flow is:

```text
1. POST /api/v1/disputes/milestones/:milestoneId
                     |
                     v
2. Authenticate user
                     |
                     v
3. Retrieve milestone creation context
                     |
                     v
4. Verify execution access
                     |
                     v
5. Verify project-client ownership
                     |
                     v
6. Begin Prisma transaction
                     |
                     v
7. Determine dispute origin
                     |
             +-------+-------+
             |               |
             v               v
       PRE_SUBMISSION   POST_SUBMISSION
             |               |
             v               v
       Create OPEN      Create OPEN
        dispute          dispute
             |               |
             v               v
       IN_PROGRESS   REVISION_LIMIT_REACHED
             |               |
             v               v
       UNDER_DISPUTE   NEGOTIATION
             |               |
             v               v
       Create audit    Create audit
             |               |
             +-------+-------+
                     |
                     v
8. Commit transaction
                     |
                     v
9. Publish DISPUTE_CREATED
                     |
                     v
10. Invalidate Redis cache
                     |
                     v
11. Return HTTP 201
```

---

## 12. Architectural Gaps and Risks

The following are observations from the current implementation, not claims that the entire platform is broken.

### 12.1 Classification Reads Outside the Transaction

The classification query and subsequent milestone load use the global Prisma client.

This means the reads are not executed through the transaction client.

**Risk:** The milestone or submission state could change between classification and the transactional write.

The conditional milestone update and unique constraint provide protection against some concurrent changes, but the classification process should ideally use the transaction client consistently.

### 12.2 Event Publishing After Commit

The event is published after the transaction commits.

**Risk:** If publishing fails:

- The dispute remains committed.
- The controller can return an error.
- Cache invalidation may not execute.

A transactional outbox would provide a more reliable way to coordinate database commits and event delivery.

### 12.3 Error Normalization

Some service and classification errors are plain JavaScript `Error` instances rather than structured `AppError` instances.

Examples:

- `Milestone not found.`
- `A dispute already exists for this milestone.`
- `This milestone is not eligible for dispute creation.`

Their final HTTP status and error format depend on global error-handler behavior.

### 12.4 Unused Repository Foundations

The following methods exist but are not part of the active workflow:

- `DisputeRepository.findAll()`
- `DisputeRepository.update()`
- `DisputeHelperRepository.findLatestNegotiation()`
- `DisputeHelperRepository.incrementNegotiationCount()`

They should not be documented as active dispute lifecycle functionality.

### 12.5 Empty Helper Directory

The ZIP also contains:

`src/modules/dispute/helpers/dispute-helper.repository.ts`

This file is empty. The active helper implementation is under:

`src/modules/dispute/repositories/dispute-helper.repository.ts`

The empty file should not be treated as an active dependency.

---

## 13. Phase 5 Conclusion

The current Dispute module has a clear separation of responsibilities:

- Routes expose authenticated endpoints.
- Controllers handle request coordination and authorization.
- Services implement dispute creation and retrieval logic.
- Classification determines dispute origin.
- Repositories perform database operations.
- Helpers manage milestone-related queries and transitions.
- Mappers shape API responses.
- Redis caches retrieval results.
- The publisher submits dispute-created notifications.
- ExecutionAudit records dispute creation.

The creation workflow is transactionally protected for its database writes. However, classification reads are outside the transaction, event publishing is post-commit, and the remaining dispute lifecycle methods are not implemented in the active service/controller flow.

###########################################################################################################

# Dispute Module — Caching, Events, Audit, and Integration

## 1. Integration Overview

The Dispute module integrates with four supporting systems:

| System | Responsibility | Current integration |
|---|---|---|
| Redis | Cache dispute retrieval responses | Implemented |
| Event Queue (BullMQ) | Process dispute-related notification jobs asynchronously | Implemented |
| Event / Notification Module | Create recipient-specific dispute events | Implemented |
| Execution Audit | Maintain an execution history of dispute creation | Implemented |

The current dispute creation flow connects these systems as follows:

```text
Dispute Created
      |
      v
Prisma Transaction
      |
      +---- Create Dispute
      |
      +---- Update Milestone
      |
      +---- Create Execution Audit
      |
      v
Transaction Commit
      |
      v
DisputePublisher
      |
      v
BullMQ Event Queue
      |
      v
Event Processor
      |
      v
DisputeNotificationFactory
      |
      v
DisputeRecipientResolver
      |
      v
EventService
      |
      v
Recipient-Specific Event Records

Separately:
      |
      v
Redis Cache Invalidation
```

---

## 2. Redis Integration

**File:**

`src/modules/dispute/cache/dispute.cache.ts`

The Dispute module uses Redis as a cache for retrieval operations.

It does not use Redis as the source of truth for dispute records. PostgreSQL remains the authoritative database.

### 2.1 Cache TTL

```ts
const DISPUTE_TTL = 60 * 5;
```

All dispute cache entries use a TTL of:

**300 seconds = 5 minutes**

### 2.2 Milestone Dispute List Cache

The milestone dispute cache stores the response for retrieving a dispute by milestone.

Key generation:

```ts
private static key(
  milestoneId: string,
  page: number,
  limit: number
): string {
  return [
    "disputes",
    milestoneId,
    page,
    limit,
  ].join(":");
}
```

Key format:

```text
disputes:{milestoneId}:{page}:{limit}
```

Example:

```text
disputes:milestone-uuid:1:10
```

The key includes pagination parameters so different page/limit combinations do not share the same cached response.

Methods:

- `get(milestoneId, page, limit)`
- `set(milestoneId, page, limit, response)`
- `invalidateMilestone(milestoneId)`
- `invalidateAll()`

### 2.3 Individual Dispute Cache

Key generation:

```ts
private static disputeKey(
  disputeId: string
): string {
  return [
    "dispute",
    disputeId,
  ].join(":");
}
```

Key format:

```text
dispute:{disputeId}
```

Example:

```text
dispute:dispute-uuid
```

Methods:

- `getDispute(disputeId)`
- `setDispute(disputeId, response)`
- `invalidateDispute(disputeId)`

### 2.4 Safe JSON Retrieval

The cache uses:

```ts
safeJsonGet<T>(key)
```

Source:

`src/core/cache/safe-json-get.ts`

Its behavior is:

1. Retrieve the value from Redis.
2. Return `null` if no value exists.
3. Parse the cached JSON.
4. If parsing fails, delete the corrupted cache entry.
5. Return `null` instead of allowing corrupted cached data to fail the read request.

This prevents malformed cached JSON from turning a cache read into an application error.

### 2.5 Cache Invalidation After Dispute Creation

After the database transaction and event publishing succeed, the controller executes:

```ts
await Promise.all([
  DisputeCache.invalidateMilestone(milestoneId),
  DisputeCache.invalidateDispute(dispute.id),
]);
```

The two operations have different purposes:

| Operation | Purpose |
|---|---|
| `invalidateMilestone()` | Remove cached milestone dispute-list responses |
| `invalidateDispute()` | Remove the individual dispute detail cache |

The milestone invalidation uses:

```ts
const pattern = `disputes:${milestoneId}:*`;
```

It retrieves matching Redis keys and deletes them.

The individual dispute invalidation deletes:

```text
dispute:{disputeId}
```

### 2.6 Cache Authorization

The controller verifies execution access before reading Redis.

For example, `getById()` follows this order:

```text
Resolve project ID
      |
      v
Verify execution access
      |
      v
Read Redis cache
      |
      +---- Cache hit → Return response
      |
      +---- Cache miss → Query PostgreSQL
```

The same authorization-before-cache principle applies to milestone dispute retrieval.

**Security rule:** A Redis cache hit must never bypass project execution authorization.

### 2.7 Cache Limitations and Risks

The current implementation uses:

```ts
redis.keys(pattern)
```

for cache invalidation.

This is simple, but Redis `KEYS` can block Redis while scanning a large keyspace.

For a production environment with a large shared Redis instance, consider replacing broad key scans with:

- `SCAN` iteration.
- Explicit cache-key tracking.
- A versioned cache-key strategy.

Also, the current invalidation logic runs after event publication. If event publication fails, cache invalidation is skipped.

---

## 3. Event Publishing Architecture

The Dispute module uses the shared event queue infrastructure.

### 3.1 Publisher

**File:**

`src/modules/event/publishers/dispute.publisher.ts`

Class:

`DisputePublisher`

The publisher exposes four methods:

| Method | Notification job type |
|---|---|
| `publishDisputeCreated()` | `DISPUTE_CREATED` |
| `publishResolutionProposed()` | `DISPUTE_RESOLUTION_PROPOSED` |
| `publishDisputeResolved()` | `DISPUTE_RESOLVED` |
| `publishDisputeClosed()` | `DISPUTE_CLOSED` |

Each method constructs a `NotificationJob` and sends it through:

```ts
addEventJob(job, options);
```

### 3.2 Current Active Publisher Usage

The current Dispute controller calls:

```ts
DisputePublisher.publishDisputeCreated({
  disputeId,
  projectId,
  createdById,
});
```

Only `publishDisputeCreated()` is called by the active Dispute creation flow.

The other three methods are available but are not currently connected to dispute lifecycle endpoints in this module.

### 3.3 Notification Job Payloads

The dispute-related payload interfaces are defined in:

`src/modules/event/types/notification.types.ts`

#### DisputeCreatedJobData

```ts
export interface DisputeCreatedJobData {
  createdById: string;
  projectId: string;
  disputeId: string;
}
```

#### DisputeResolutionProposedJobData

```ts
export interface DisputeResolutionProposedJobData {
  createdById: string;
  projectId: string;
  disputeId: string;
}
```

#### DisputeResolvedJobData

```ts
export interface DisputeResolvedJobData {
  createdById: string;
  projectId: string;
  disputeId: string;
}
```

#### DisputeClosedJobData

```ts
export interface DisputeClosedJobData {
  createdById: string;
  projectId: string;
  disputeId: string;
}
```

The payloads contain identifiers and actor information. Recipient resolution happens asynchronously.

---

## 4. Event Queue Integration

**File:**

`src/modules/event/utils/add-event-job.ts`

The shared queue publishing function is:

```ts
export async function addEventJob(
  job: NotificationJob,
  options?: JobsOptions
): Promise<void> {
  await eventQueue.add(
    JOB_NAMES.CREATE_EVENT,
    job,
    buildEventJobOptions(job, options)
  );
}
```

The Dispute publisher does not directly create database event records.

Instead, it submits a job to the shared BullMQ event queue.

### Queue Execution

```text
DisputePublisher
      |
      v
addEventJob()
      |
      v
eventQueue.add()
      |
      v
BullMQ Queue
      |
      v
Event Processor
```

Job options are built through:

`buildEventJobOptions(job, options)`

Source:

`src/modules/event/utils/event-job-dedupe.ts`

This is the shared job-options and deduplication integration used by event publishing.

---

## 5. Event Processor Integration

**File:**

`src/modules/event/processor/event.processor.ts`

The event processor handles notification jobs based on their `NotificationJobType`.

The Dispute-related switch cases are:

```ts
case NotificationJobType.DISPUTE_CREATED: {
  await DisputeNotificationFactory.disputeCreated(
    job.payload
  );
  break;
}

case NotificationJobType.DISPUTE_RESOLUTION_PROPOSED: {
  await DisputeNotificationFactory.disputeResolutionProposed(
    job.payload
  );
  break;
}

case NotificationJobType.DISPUTE_RESOLVED: {
  await DisputeNotificationFactory.disputeResolved(
    job.payload
  );
  break;
}

case NotificationJobType.DISPUTE_CLOSED: {
  await DisputeNotificationFactory.disputeClosed(
    job.payload
  );
  break;
}
```

This means the event processor already recognizes all four dispute notification job types.

However, only the dispute-created event is currently published by the active Dispute controller.

---

## 6. Dispute Notification Factory

**File:**

`src/modules/event/factories/dispute.notification.factory.ts`

Class:

`DisputeNotificationFactory`

This factory converts dispute notification jobs into platform event records.

### 6.1 Supported Methods

| Method | Event type | Title |
|---|---|---|
| `disputeCreated()` | `DISPUTE_CREATED` | Dispute Created |
| `disputeResolutionProposed()` | `DISPUTE_RESOLUTION_PROPOSED` | Resolution Proposed |
| `disputeResolved()` | `DISPUTE_RESOLVED` | Dispute Resolved |
| `disputeClosed()` | `DISPUTE_CLOSED` | Dispute Closed |

Each method calls the shared private method:

```ts
disputeEvent()
```

### 6.2 Shared Event Processing

The factory performs the following operations:

1. Resolve dispute context through `DisputeRecipientResolver`.
2. Return without creating events if the context cannot be resolved.
3. Construct an event description based on the event type.
4. Create a client-audience event when client recipients exist.
5. Create a professional-audience event when professional recipients exist.

### 6.3 Event Descriptions

The factory generates descriptions using the associated project title.

| Event type | Description |
|---|---|
| `DISPUTE_CREATED` | A dispute has been created for {projectTitle}. |
| `DISPUTE_RESOLUTION_PROPOSED` | A resolution has been proposed for the dispute in {projectTitle}. |
| `DISPUTE_RESOLVED` | The dispute for {projectTitle} has been resolved. |
| `DISPUTE_CLOSED` | The dispute for {projectTitle} has been closed. |

### 6.4 Event Metadata

The factory includes:

```ts
metadata: {
  disputeId,
  projectId,
  projectTitle,
  milestoneId,
  milestoneOrder,
  agreementParticipantId,
}
```

The event is associated with:

```ts
resourceType: EventResourceType.DISPUTE
resourceId: disputeId
```

The factory uses:

```ts
EventService.createWithoutTransaction()
```

This creates event records without an existing database transaction supplied by the caller.

---

## 7. Dispute Recipient Resolution

**File:**

`src/modules/event/resolvers/dispute-recipient.resolver.ts`

Class:

`DisputeRecipientResolver`

Recipient resolution is performed asynchronously using the dispute ID.

### 7.1 Shared Context

The resolver calls:

```ts
DisputeRepository.getNotificationContext(disputeId);
```

It requires the dispute's milestone project to have an associated agreement.

If the dispute or required agreement context is missing, the resolver returns `null`.

### 7.2 Dispute Created Recipient Rules

Method:

`resolveDisputeCreated()`

The resolver identifies:

- Client ID from `project.agreement.createdById`.
- Professional ID from `milestone.agreementParticipant.userId`.
- Dispute creator from `context.createdById`.

It then determines whether the dispute was created by the client.

#### When the client created the dispute

```text
Client recipient IDs       = []
Professional recipient IDs = [professionalId]
```

The professional receives the dispute-created notification.

#### When the dispute creator is not the client

```text
Client recipient IDs       = [clientId]
Professional recipient IDs = []
```

The client receives the dispute-created notification.

The current Dispute controller enforces client-only creation. Therefore, under the active creation flow, the professional is the intended recipient.

### 7.3 Resolution Proposed Recipient Rules

Method:

`resolveResolutionProposed()`

The resolver returns both:

```text
Client recipient IDs       = [clientId]
Professional recipient IDs = [professionalId]
```

Both parties are included in the resolution-proposed notification.

### 7.4 Dispute Resolved and Closed

The resolver implements:

```ts
resolveDisputeResolved()
resolveDisputeClosed()
```

Both delegate to:

```ts
resolveResolutionProposed()
```

Therefore, both parties are returned as recipients for these event types.

**Implementation boundary:** These recipient-resolution methods exist, but the current Dispute module does not implement the corresponding resolution and closure workflows that would publish these jobs.

---

## 8. Event Service Integration

The factory creates events through:

```ts
EventService.createWithoutTransaction()
```

It creates separate event records for each audience when the corresponding recipient list is non-empty.

### Client Event

```ts
await EventService.createWithoutTransaction({
  type: eventType,
  audience: EventAudience.CLIENT,
  createdById,
  resourceType: EventResourceType.DISPUTE,
  resourceId: disputeId,
  title,
  description,
  metadata,
  recipientIds: context.clientRecipientIds,
});
```

### Professional Event

```ts
await EventService.createWithoutTransaction({
  type: eventType,
  audience: EventAudience.PROFESSIONAL,
  createdById,
  resourceType: EventResourceType.DISPUTE,
  resourceId: disputeId,
  title,
  description,
  metadata,
  recipientIds: context.professionalRecipientIds,
});
```

The factory does not send separate client and professional notifications through two independent publishers. It creates audience-specific event records through the shared EventService.

---

## 9. Execution Audit Integration

**File:**

`src/modules/execution/repositories/execution-audit.repository.ts`

Class:

`ExecutionAuditRepository`

The Dispute service uses:

```ts
ExecutionAuditRepository.create(tx, data);
```

The repository implementation is:

```ts
static create(
  tx: Prisma.TransactionClient,
  data: Prisma.ExecutionAuditCreateInput
) {
  return tx.executionAudit.create({
    data,
  });
}
```

The supplied transaction client is used for audit creation.

### 9.1 Pre-Submission Audit

Action:

```ts
ExecutionAuditAction.PRE_SUBMISSION_DISPUTE_CREATED
```

Metadata:

```ts
{
  disputeId,
  milestoneId,
  projectId,
  origin
}
```

### 9.2 Post-Submission Audit

Action:

```ts
ExecutionAuditAction.POST_SUBMISSION_DISPUTE_CREATED
```

Metadata:

```ts
{
  disputeId,
  milestoneId,
  projectId,
  origin
}
```

### 9.3 Transaction Consistency

The audit record is created in the same transaction as:

- Dispute creation.
- Milestone status update.

Therefore, these three database writes commit or roll back together.

The repository also exposes:

```ts
findByProjectId(projectId)
```

This retrieves project execution audit records ordered by `createdAt` descending.

---

## 10. Cross-Module Integration Map

| Module | Integration point | Purpose |
|---|---|---|
| Execution | `ExecutionPermissionService` | Verify project execution access |
| Execution | `ExecutionAuditRepository` | Record dispute creation |
| Execution | `Milestone` model | Update milestone state |
| Execution | `Submission` model | Determine dispute origin |
| Agreement | `AgreementParticipant` | Identify assigned professional |
| Agreement | `Agreement` | Resolve project client for notifications |
| Event | `DisputePublisher` | Publish dispute notification jobs |
| Event | `EventProcessor` | Process dispute notification jobs |
| Event | `DisputeNotificationFactory` | Create dispute event records |
| Event | `DisputeRecipientResolver` | Determine client/professional recipients |
| Event | `EventService` | Persist recipient-specific event records |
| Cache | `DisputeCache` | Cache and invalidate retrieval responses |
| Database | `Dispute` and `DisputeResult` | Persist dispute lifecycle data |

---

## 11. Failure Handling and Reliability Risks

### 11.1 Database Commit Versus Event Publishing

Current order:

```text
Commit database transaction
          |
          v
Publish event job
          |
          v
Invalidate Redis
          |
          v
Return response
```

The database transaction commits before the event job is published.

If `publishDisputeCreated()` fails:

- The dispute remains stored in PostgreSQL.
- The milestone status remains updated.
- The execution audit remains committed.
- The API can return an error.
- Cache invalidation is skipped.

This creates a partial-success condition from the API consumer's perspective.

### 11.2 Recommended Reliability Improvement

Use a transactional outbox pattern.

The recommended flow:

```text
Prisma Transaction
       |
       +---- Create Dispute
       |
       +---- Update Milestone
       |
       +---- Create Execution Audit
       |
       +---- Create Outbox Event
       |
       v
Commit Transaction
       |
       v
Outbox Worker
       |
       v
Publish BullMQ Job
       |
       v
Mark Outbox Event Processed
```

This ensures that the event intent is persisted atomically with the dispute.

It also allows failed event publishing to be retried without losing the original event.

This is a recommendation, not a feature currently implemented in the uploaded Dispute module.

### 11.3 Cache Invalidation Reliability

Cache invalidation currently follows event publishing.

A failed event publication can therefore leave stale cache entries until their TTL expires.

A more robust design should make cache invalidation independent of notification publishing failure.

### 11.4 Event Recipient Context

The recipient resolver depends on the associated project agreement and milestone agreement participant.

If this context cannot be resolved, the factory returns without creating event records.

The current implementation does not expose a separate error to the original dispute-creation request for this asynchronous context-resolution outcome.

---

## 12. Implemented Versus Available Event Infrastructure

| Capability | Infrastructure exists | Active Dispute workflow |
|---|---|---|
| Dispute-created job publishing | Yes | Yes |
| Dispute-created event processing | Yes | Yes |
| Dispute-created recipient resolution | Yes | Yes |
| Client/professional event creation | Yes | Yes |
| Resolution-proposed job publishing | Yes | No |
| Resolution-proposed event processing | Yes | No |
| Dispute-resolved job publishing | Yes | No |
| Dispute-resolved event processing | Yes | No |
| Dispute-closed job publishing | Yes | No |
| Dispute-closed event processing | Yes | No |
| Execution audit on dispute creation | Yes | Yes |
| Redis detail caching | Yes | Yes |
| Redis milestone-list caching | Yes | Yes |

---

## 13. Phase 6 Conclusion

The Dispute module is integrated with the platform's shared infrastructure.

Implemented functionality includes:

1. Redis caching for dispute detail and milestone dispute retrieval.
2. Five-minute cache expiration.
3. Cache invalidation after successful creation and event publication.
4. BullMQ publishing for dispute-created notifications.
5. Event processor handling for dispute notification job types.
6. Recipient resolution using project agreement and milestone participant context.
7. Client/professional audience-specific event creation.
8. Transactional execution audit records for dispute creation.

The notification infrastructure already contains handlers for proposed resolution, resolved disputes, and closed disputes. However, the active Dispute service/controller does not yet implement those lifecycle operations.

The main reliability concern is that event publication occurs after the database transaction commits, and cache invalidation occurs only after event publication succeeds.

###########################################################################################################

# Dispute Module — Frontend Integration Documentation

## 1. Frontend Integration Scope

The frontend must integrate with the three currently exposed Dispute APIs:

| Operation | API |
|---|---|
| Create dispute | `POST /api/v1/disputes/milestones/:milestoneId` |
| Retrieve dispute details | `GET /api/v1/disputes/:disputeId` |
| Retrieve dispute by milestone | `GET /api/v1/disputes/milestones/:milestoneId` |

The frontend must respect the backend's client-only dispute initiation rule and distinguish between the two dispute origins.

The frontend must not implement lifecycle actions that the backend does not expose.

---

## 2. Role-Based UI Rules

### 2.1 Client Side

The project client can:

- View the dispute option when the milestone is eligible.
- Submit a dispute reason.
- Optionally provide a requested resolution.
- View the created dispute.
- View the dispute status and origin.
- View dispute information associated with a milestone.

The frontend must not assume that a milestone is eligible merely because it displays an active status. The backend remains authoritative.

### 2.2 Professional Side

The professional must not receive a dispute-creation action.

The backend explicitly restricts dispute creation to the project client.

The professional should use the existing Negotiation response workflow rather than initiating a dispute.

The frontend must therefore:

- Remove dispute-creation buttons from professional-side milestone actions.
- Not expose a professional-side dispute initiation form.
- Continue displaying dispute information when the professional has execution access.
- Use the Negotiation module for the professional's response workflow.

### 2.3 Authorization Boundary

Hiding a button is not authorization.

The backend independently checks execution access and project-client ownership. The frontend must not be treated as the security boundary.

---

## 3. Dispute Creation UI

### 3.1 Entry Point

The dispute creation action belongs to the milestone execution interface.

It should only be offered to the project client.

The frontend should retrieve the milestone's current state and existing dispute information before deciding whether to show the action.

### 3.2 Creation Form

Recommended form fields:

| Field | Input | Required |
|---|---|---|
| Reason | Multiline text area | Yes |
| Requested resolution | Multiline text area | No |

The frontend should enforce the DTO's defined constraints:

- Reason: 10–2,000 characters.
- Requested resolution: maximum 2,000 characters.

These are the constraints defined in the backend Zod schema. However, the current controller does not invoke that schema directly, so frontend validation must not be mistaken for backend runtime validation.

### 3.3 Request

```http
POST /api/v1/disputes/milestones/{milestoneId}
Authorization: Bearer {accessToken}
Content-Type: application/json
```

Body:

```json
{
  "reason": "The agreed milestone requirements have not been fulfilled.",
  "requestedResolution": "I request a review of the submitted work."
}
```

The frontend should send `milestoneId` through the URL parameter.

The current controller consumes `reason` and `requestedResolution` from the body.

Do not rely on sending `milestoneId` in the body as a substitute for the URL parameter.

### 3.4 Submission Behavior

While the request is being submitted:

- Disable repeated submissions.
- Show a loading state.
- Prevent duplicate clicks.
- Preserve the user's entered text if the request fails.
- Display the backend error message when available.

On successful creation:

1. Close the creation form.
2. Display the newly created dispute.
3. Refresh the milestone's dispute information.
4. Refresh the milestone execution state.
5. Update any project-level execution data that depends on the milestone status.

The frontend should not locally assume a particular dispute origin. It should use the `origin` returned by the backend.

---

## 4. Dispute Origin Presentation

The frontend must support both origins.

### PRE_SUBMISSION

Backend condition:

- No non-deleted submission exists.
- Milestone status is `IN_PROGRESS`.

Backend transition:

`IN_PROGRESS → UNDER_DISPUTE`

### POST_SUBMISSION

Backend condition:

- Latest non-deleted submission is `REJECTED`.
- Milestone status is `REVISION_LIMIT_REACHED`.

Backend transition:

`REVISION_LIMIT_REACHED → NEGOTIATION`

The frontend should display the origin returned by the API.

It must not independently classify a dispute based only on local milestone information.

---

## 5. Dispute Status Presentation

The backend defines:

```ts
enum DisputeStatus {
  OPEN,
  UNDER_REVIEW,
  RESOLUTION_PROPOSED,
  CLOSED
}
```

Recommended presentation:

| Backend status | Suggested UI label |
|---|---|
| `OPEN` | Open |
| `UNDER_REVIEW` | Under Review |
| `RESOLUTION_PROPOSED` | Resolution Proposed |
| `CLOSED` | Closed |

The frontend should use the backend enum values for application logic and use human-readable labels only for display.

**Current implementation boundary:** The creation flow initializes a dispute with `OPEN`. The remaining statuses are defined in the schema but their lifecycle transitions are not implemented in the current Dispute controller/service.

The frontend must not provide actions to change these statuses until corresponding backend APIs exist.

---

## 6. Retrieve Dispute by Milestone

### Endpoint

```http
GET /api/v1/disputes/milestones/:milestoneId?page=1&limit=10
```

This should be the primary retrieval operation when rendering dispute information inside a milestone.

### Expected Response

```json
{
  "success": true,
  "data": {
    "disputes": [],
    "total": 0,
    "page": 1,
    "limit": 10,
    "totalPages": 0
  }
}
```

When a dispute exists, `disputes` contains one dispute object.

### Frontend Handling

If `total === 0`:

- Treat the milestone as having no dispute.
- Allow the client-side interface to evaluate whether the creation action should be displayed.
- Do not display an existing-dispute panel.

If `total === 1`:

- Display the existing dispute.
- Hide or disable the dispute-creation action.
- Use the returned dispute ID for detail retrieval if necessary.

The database constraint ensures that a milestone can have at most one dispute.

### Pagination Note

The endpoint accepts `page` and `limit`, but the current service retrieves at most one dispute per milestone.

Do not build a complex pagination interface around this endpoint.

---

## 7. Retrieve Dispute by ID

### Endpoint

```http
GET /api/v1/disputes/:disputeId
```

Use this endpoint when the frontend already has a dispute ID and needs its details.

The response contains:

```json
{
  "success": true,
  "data": {
    "id": "dispute-uuid",
    "milestoneId": "milestone-uuid",
    "createdById": "user-uuid",
    "origin": "PRE_SUBMISSION",
    "status": "OPEN",
    "reason": "The agreed milestone requirements have not been fulfilled.",
    "requestedResolution": null,
    "holdStartedAt": "2026-11-28T10:30:00.000Z",
    "holdDurationSeconds": 0,
    "negotiationCount": 0,
    "resolvedAt": null,
    "closedAt": null,
    "createdAt": "2026-11-28T10:30:00.000Z",
    "updatedAt": "2026-11-28T10:30:00.000Z"
  }
}
```

The example values are illustrative.

The frontend should display the returned fields without expecting creator profile information or the full milestone relation in this response. The mapper returns the `DisputeResponse` interface, not the complete Prisma relation graph.

---

## 8. Frontend Response Model

The frontend's TypeScript representation should match the backend response.

```ts
export interface Dispute {
  id: string;
  milestoneId: string;
  createdById: string;
  origin: "PRE_SUBMISSION" | "POST_SUBMISSION";
  status:
    | "OPEN"
    | "UNDER_REVIEW"
    | "RESOLUTION_PROPOSED"
    | "CLOSED";
  reason: string;
  requestedResolution: string | null;
  holdStartedAt: string | null;
  holdDurationSeconds: number;
  negotiationCount: number;
  resolvedAt: string | null;
  closedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DisputeListResponse {
  disputes: Dispute[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
```

Dates are serialized as strings in JSON responses, even though the backend TypeScript interfaces use `Date`.

The frontend should parse or format date strings only when needed for display.

---

## 9. Recommended Frontend Component Responsibilities

The following is a recommended responsibility breakdown, not a claim about existing frontend components.

| Component | Responsibility |
|---|---|
| DisputeSection | Display dispute information within the milestone |
| DisputeStatusBadge | Display the current dispute status |
| DisputeOriginLabel | Display pre-submission or post-submission origin |
| CreateDisputeDialog | Collect dispute reason and requested resolution |
| DisputeDetails | Display dispute details |
| DisputeLoadingState | Display loading feedback |
| DisputeErrorState | Display retrieval or submission errors |

Avoid duplicating dispute state management across the project dashboard, milestone page, and dispute dialog.

Use one consistent data-fetching strategy for the same dispute resource.

---

## 10. Recommended Frontend API Service

The frontend should keep HTTP operations in a dedicated Dispute API service rather than embedding Axios calls inside UI components.

Suggested method responsibilities:

```ts
createDispute(milestoneId, payload)

getDisputeById(disputeId)

getDisputeByMilestone(milestoneId, params)
```

The service should:

- Use the existing authenticated Axios instance.
- Pass the access token through the existing authentication mechanism.
- Preserve the backend response structure.
- Propagate errors to the calling data layer.
- Avoid duplicating business rules already enforced by the backend.

These are integration requirements, not verified existing frontend method names.

---

## 11. Data Fetching and Cache Synchronization

The backend uses Redis for server-side caching. That does not automatically synchronize the frontend's query cache.

The frontend must independently refresh or invalidate its own cached queries.

After successful dispute creation, invalidate or refetch:

- Dispute by milestone.
- Dispute by ID, if previously cached.
- The affected milestone.
- The relevant project execution summary.

The frontend should not assume that Redis invalidation updates React Query or any other client-side cache.

If TanStack Query is used, the mutation success handler should invalidate the corresponding query keys.

Use consistent query keys based on milestone ID and dispute ID.

Example key structure:

```ts
["dispute", "milestone", milestoneId]

["dispute", disputeId]

["milestone", milestoneId]
```

These are recommended keys, not confirmed existing keys in the frontend repository.

---

## 12. Loading, Empty, and Error States

The frontend must handle the following states explicitly.

### 12.1 Loading

While retrieving dispute information:

- Show a loading indicator or skeleton.
- Avoid briefly displaying the creation action before the existing-dispute query finishes.
- Prevent duplicate creation attempts.

### 12.2 Empty

When the milestone dispute endpoint returns an empty list:

- Display the no-dispute state.
- Evaluate whether the client can be offered the creation action.

### 12.3 Existing Dispute

When one dispute is returned:

- Display its status and origin.
- Display the reason and requested resolution.
- Display timestamps where relevant.
- Do not offer another creation action.

### 12.4 Unauthorized

For HTTP `403`:

- Do not present the user with a dispute creation action.
- Display an appropriate access-denied state.
- Do not repeatedly retry the same unauthorized request.

### 12.5 Not Found

For HTTP `404`:

- Handle the missing milestone or dispute appropriately.
- Do not treat every `404` as proof that the user can create a dispute.

### 12.6 Conflict

For HTTP `409`:

- Refresh the milestone's dispute information.
- Check whether another request has already created the dispute.
- Display the latest server state rather than assuming the creation failed without side effects.

### 12.7 Network or Server Failure

- Preserve the form input.
- Allow retry where appropriate.
- Do not create optimistic dispute records without server confirmation.

The exact global error response envelope must be taken from the backend's actual error handler. This Dispute controller alone does not establish a universal error JSON format.

---

## 13. Notification Integration

The backend publishes a `DISPUTE_CREATED` event after the database transaction commits.

The event processor and notification factory resolve the intended recipient.

Under the current client-only creation rule, the professional is the intended recipient of a newly created dispute notification.

The frontend should consume notifications through the platform's existing notification/event mechanism.

It should not assume that the notification is created synchronously with the HTTP response because event processing happens asynchronously.

The frontend should continue to retrieve authoritative dispute state through the Dispute API.

---

## 14. Actions the Frontend Must Not Expose Yet

The current Dispute backend does not provide endpoints for:

- Admin dispute review.
- Moving a dispute to `UNDER_REVIEW`.
- Publishing a dispute result.
- Proposing a resolution.
- Accepting or rejecting a resolution.
- Continuing or terminating execution through a dispute decision.
- Closing a dispute.
- Retrieving a formal `DisputeResult`.

Therefore, do not implement active buttons for these operations against the current Dispute API.

The `DisputeResult` model, notification publisher methods, and audit enum values do not constitute usable frontend APIs.

These capabilities require corresponding backend implementation first.

---

## 15. Frontend Integration Acceptance Criteria

The frontend integration should be considered complete only when all the following checks pass:

### Creation

- [ ] Only the project client sees the dispute creation action.
- [ ] The professional does not see a dispute creation action.
- [ ] The creation form validates the reason.
- [ ] The request uses the milestone ID in the URL.
- [ ] The request sends reason and optional requested resolution.
- [ ] Duplicate submissions are prevented.
- [ ] A successful response displays the created dispute.
- [ ] The milestone is refreshed after creation.

### Retrieval

- [ ] Dispute information is retrieved by milestone ID.
- [ ] Empty dispute responses are handled.
- [ ] Existing dispute responses are displayed.
- [ ] Dispute details can be retrieved by dispute ID.
- [ ] Loading and error states are handled.
- [ ] Unauthorized access is handled.
- [ ] Cached frontend queries are refreshed after creation.

### Business Rules

- [ ] Frontend does not independently decide dispute origin.
- [ ] Frontend uses backend status values.
- [ ] Frontend does not permit duplicate disputes.
- [ ] Professional-side escalation uses the Negotiation workflow.
- [ ] Unsupported lifecycle actions are not exposed.

### Integration Testing

- [ ] Test pre-submission dispute creation.
- [ ] Test post-submission dispute creation.
- [ ] Test professional attempting dispute creation.
- [ ] Test duplicate dispute creation.
- [ ] Test retrieval by milestone.
- [ ] Test retrieval by dispute ID.
- [ ] Test unauthorized project access.
- [ ] Test UI refresh after dispute creation.
- [ ] Test event-driven notification delivery.

---

## 16. Current Frontend Integration Verification Status

The backend ZIP establishes the following:

| Integration requirement | Backend support |
|---|---|
| Create dispute API | Available |
| Retrieve dispute by ID | Available |
| Retrieve dispute by milestone | Available |
| Client-only creation enforcement | Available |
| Execution-access enforcement | Available |
| Pre-submission classification | Available |
| Post-submission classification | Available |
| Dispute-created event publishing | Available |
| Notification event processing | Available |
| Resolution and closure APIs | Not available |

The backend ZIP does not establish:

- Whether frontend API methods exist.
- Whether the frontend displays dispute information.
- Whether the professional-side dispute buttons have been removed.
- Whether the creation form is connected.
- Whether React Query cache invalidation is implemented.
- Whether notifications are displayed in the UI.
- Whether frontend integration tests pass.

These require inspection of the current frontend source and end-to-end testing.

---

## 17. Phase 7 Conclusion

The frontend should treat the Dispute module as a client-initiated, milestone-scoped feature.

The required integration consists of:

1. Client-only dispute creation.
2. Milestone-level dispute retrieval.
3. Dispute detail retrieval.
4. Correct display of origin and status.
5. Proper handling of empty, loading, error, and conflict states.
6. Synchronization of frontend query caches after creation.
7. Integration with the existing notification system.
8. No unsupported dispute lifecycle actions.

The backend currently supports initiation and retrieval. The frontend must not present the remaining dispute lifecycle as operational until the corresponding backend APIs exist.

###########################################################################################################

# Dispute Module — Testing Strategy and Production Readiness

## 1. Existing Testing Infrastructure

The backend uses Node.js's built-in test runner through `tsx`.

Source:

`package.json`

Test command:

```bash
npm test
```

Configured script:

```json
{
  "test": "tsx --test tests/**/*.test.ts"
}
```

The project also provides:

```bash
npm run build
npm run typecheck
npm run lint
```

These commands serve different purposes:

| Command | Purpose |
|---|---|
| `npm test` | Execute automated tests |
| `npm run build` | Compile TypeScript |
| `npm run typecheck` | Check TypeScript types without emitting files |
| `npm run lint` | Run ESLint |

The presence of these scripts does not establish that the commands currently pass. They must be executed against the actual development environment.

---

## 2. Existing Dispute-Related Test Coverage

The uploaded backend contains three notable areas of Dispute-related test coverage.

### 2.1 Dispute Recipient Resolution

File:

`tests/events-module.test.ts`

Test:

```ts
test("dispute recipients always exclude the actor", async () => {
  // ...
});
```

The test verifies:

**When the client creates a dispute:**

- Client recipient list is empty.
- Professional recipient list contains the professional.

**When a resolution is proposed:**

- Client recipient list contains the client.
- Professional recipient list contains the professional.

**When the professional is the dispute creator:**

- Client recipient list contains the client.
- Professional recipient list is empty.

This test verifies the recipient resolver's actor-exclusion behavior for the tested contexts.

It does not test the complete dispute creation endpoint or actual notification delivery.

### 2.2 Event Processor Routing

File:

`tests/events-module.test.ts`

Test:

```ts
test("processor routes negotiation, dispute, action request and execution jobs", async () => {
  // ...
});
```

The test verifies that the event processor dispatches the tested job types to their corresponding factories.

For Dispute, it checks:

```ts
NotificationJobType.DISPUTE_RESOLUTION_PROPOSED
```

and verifies that:

```ts
DisputeNotificationFactory.disputeResolutionProposed()
```

is invoked.

This is a processor-routing test. It does not verify that the dispute notification factory successfully creates database event records or delivers notifications.

### 2.3 Client-Only Dispute Creation

File:

`tests/negotiation-workflow.test.ts`

Test:

```ts
test("dispute creation is client-only at the controller boundary", () => {
  // ...
});
```

The test reads the controller source and verifies that:

- The controller contains the `if (!isClient)` check.
- The client-only permission error message exists.
- The controller does not use `isAcceptedAgreementParticipant` for this authorization check.

This is a source-inspection test.

It verifies the presence of particular implementation patterns, not the behavior of the endpoint under real authenticated HTTP requests.

---

## 3. Existing Coverage Assessment

| Dispute functionality | Existing test evidence |
|---|---|
| Client-only creation condition | Source-inspection test |
| Pre-submission classification | No dedicated Dispute test found |
| Post-submission classification | No dedicated Dispute test found |
| Existing dispute prevention | No dedicated Dispute test found |
| Milestone status transitions | No dedicated Dispute test found |
| Dispute transaction rollback | No dedicated Dispute test found |
| Duplicate dispute database constraint | No dedicated Dispute test found |
| Dispute retrieval by ID | No dedicated Dispute test found |
| Dispute retrieval by milestone | No dedicated Dispute test found |
| Dispute cache behavior | No dedicated Dispute test found |
| Cache invalidation | No dedicated Dispute test found |
| Dispute-created publisher | No dedicated Dispute test found |
| Dispute recipient resolution | Existing test |
| Resolution-proposed event processor routing | Existing test |
| Dispute result publication | No dedicated test found |
| Dispute closure | No dedicated test found |

**Assessment:** The uploaded codebase has partial Dispute-related automated coverage, primarily around event integration and client-only authorization. The core dispute creation and retrieval workflows need dedicated tests.

---

## 4. Unit Testing Strategy

Unit tests should isolate individual components and verify their behavior independently.

### 4.1 Classification Tests

Target:

`src/modules/dispute/middleware/dispute-classification.middleware.ts`

Test cases:

| Test case | Expected result |
|---|---|
| Milestone does not exist | Classification fails |
| Existing dispute exists | Classification fails |
| No submission and milestone is `IN_PROGRESS` | `PRE_SUBMISSION` |
| No submission and milestone is not `IN_PROGRESS` | Classification fails |
| Latest submission is `REJECTED` and milestone is `REVISION_LIMIT_REACHED` | `POST_SUBMISSION` |
| Latest submission is not `REJECTED` | Classification fails |
| Latest submission is rejected but milestone is `IN_PROGRESS` | Classification fails |
| Latest submission is rejected but milestone is `NEGOTIATION` | Classification fails |
| Older submission is rejected but latest submission is not | Classification fails |

The last test is important because classification uses the latest non-deleted submission, not any historical rejected submission.

### 4.2 Service Tests

Target:

`src/modules/dispute/services/dispute.service.ts`

Test cases:

| Test case | Expected result |
|---|---|
| Classification returns `PRE_SUBMISSION` | Pre-submission creation method executes |
| Classification returns `POST_SUBMISSION` | Post-submission creation method executes |
| Classification returns unsupported value | Creation fails |
| Dispute creation succeeds | Mapped response and event context returned |
| Milestone update fails | Transaction rejects |
| Audit creation fails | Transaction rejects |

Service tests should mock repository dependencies where appropriate and verify that the correct transaction client is passed to write operations.

### 4.3 Mapper Tests

Target:

`src/modules/dispute/mappers/dispute.mapper.ts`

Verify:

- All response fields are mapped.
- Nullable fields remain nullable.
- Enum values are preserved.
- Internal Prisma relations are not accidentally exposed.
- List mapping preserves the expected response structure.

---

## 5. Controller Integration Testing

Controller tests should verify actual request behavior rather than only inspecting source text.

### 5.1 Create Dispute

Test cases:

| Test case | Expected HTTP result |
|---|---|
| Valid client request for pre-submission milestone | `201` |
| Valid client request for post-submission milestone | `201` |
| Unauthenticated request | `401` |
| Professional attempts creation | `403` |
| Milestone does not exist | `404` |
| Existing dispute | `409` |
| Milestone state changes before conditional update | `409` |
| Execution access denied | `403` |
| Invalid request body | Should be rejected after runtime validation is wired |
| Event publishing fails after commit | Must verify committed database state and API behavior |

### 5.2 Retrieve Dispute by ID

Test cases:

| Test case | Expected behavior |
|---|---|
| Valid dispute ID with execution access | `200` |
| Unknown dispute ID | `404` |
| User without execution access | `403` |
| Cache hit | Cached response returned after authorization |
| Cache miss | Database queried and response cached |
| Corrupted cached JSON | Cache entry discarded and database queried |

### 5.3 Retrieve Dispute by Milestone

Test cases:

| Test case | Expected behavior |
|---|---|
| Existing dispute | One dispute returned |
| No dispute exists | Empty array returned |
| Unknown milestone | `404` |
| User without execution access | `403` |
| Cache hit | Cached response returned after authorization |
| Cache miss | Database queried and response cached |
| Different page/limit values | Different cache keys |

---

## 6. Database and Transaction Testing

These tests should run against an isolated test database.

### 6.1 Pre-Submission Transaction

Prepare a milestone with:

```text
status = IN_PROGRESS
latest submission = none
existing dispute = none
```

Expected database state after successful creation:

```text
Dispute:
  origin = PRE_SUBMISSION
  status = OPEN

Milestone:
  status = UNDER_DISPUTE

ExecutionAudit:
  action = PRE_SUBMISSION_DISPUTE_CREATED
```

Verify all three records exist and reference the correct entities.

### 6.2 Post-Submission Transaction

Prepare a milestone with:

```text
status = REVISION_LIMIT_REACHED
latest submission status = REJECTED
existing dispute = none
```

Expected database state:

```text
Dispute:
  origin = POST_SUBMISSION
  status = OPEN

Milestone:
  status = NEGOTIATION

ExecutionAudit:
  action = POST_SUBMISSION_DISPUTE_CREATED
```

### 6.3 Transaction Rollback

Force the audit creation operation to fail.

Expected behavior:

- Dispute creation is rolled back.
- Milestone status update is rolled back.
- No partial dispute remains.
- No partial execution audit remains.

Repeat by forcing the milestone update to fail after dispute creation.

The same rollback guarantee should hold.

### 6.4 Duplicate Creation

Send two concurrent creation requests for the same milestone.

Expected behavior:

- At most one dispute record exists.
- The milestone is not updated twice through duplicate dispute creation.
- Only the successful transaction creates its audit record.
- The duplicate request receives a conflict response.

The unique database constraint on `Dispute.milestoneId` is the final duplicate-protection mechanism.

---

## 7. Authorization and Security Testing

Dispute retrieval and creation must be tested against different user roles.

| Scenario | Expected result |
|---|---|
| Project client creates eligible dispute | Allowed |
| Assigned professional creates dispute | Rejected |
| Unrelated authenticated user creates dispute | Rejected by execution-access or ownership checks |
| Unauthenticated user creates dispute | Rejected |
| Authorized project member retrieves dispute | Allowed if execution-access policy permits |
| Unrelated user retrieves dispute by ID | Rejected |
| Unrelated user retrieves dispute by milestone | Rejected |
| Unauthorized user requests cached dispute | Rejected before cached response is returned |

### Cache Authorization Regression Test

This is particularly important.

Test sequence:

1. Authorized user retrieves a dispute.
2. Response is stored in Redis.
3. Unauthorized user requests the same dispute ID.
4. The second request must still fail authorization.

A cache hit must never turn an unauthorized request into a successful response.

---

## 8. Redis Testing

Target:

`src/modules/dispute/cache/dispute.cache.ts`

### 8.1 Detail Cache

Verify:

- Correct key generation.
- Correct serialization.
- Correct deserialization.
- Five-minute TTL.
- Missing keys return `null`.
- Cache invalidation deletes the detail key.

### 8.2 Milestone Cache

Verify:

- Key includes milestone ID, page, and limit.
- Different pagination values produce different keys.
- Responses are serialized correctly.
- Invalidation removes all matching milestone list keys.

### 8.3 Cache Invalidation

After dispute creation:

- Existing milestone list cache entries must be removed.
- The detail cache key must be removed.
- A subsequent read must retrieve fresh database data.

### 8.4 Redis Failure Scenarios

Test:

- Redis unavailable during a cache read.
- Redis unavailable during a cache write.
- Redis unavailable during invalidation.
- Invalid cached JSON.
- Empty key-scan result.

The intended system behavior should be explicitly defined for each failure. In particular, decide whether Redis is allowed to fail open so PostgreSQL can continue serving reads.

---

## 9. Event and Notification Testing

### 9.1 Dispute Created Event

Verify that a successful dispute creation publishes:

```ts
NotificationJobType.DISPUTE_CREATED
```

Expected payload:

```ts
{
  disputeId,
  projectId,
  createdById
}
```

### 9.2 Recipient Resolution

Verify:

| Creator | Client recipients | Professional recipients |
|---|---|---|
| Client | Empty | Assigned professional |
| Professional | Client | Empty |

The second case is covered by the existing recipient resolver test, but the active Dispute controller does not permit professional-side creation.

### 9.3 Resolution-Proposed Event

Verify that the processor dispatches:

```ts
NotificationJobType.DISPUTE_RESOLUTION_PROPOSED
```

to:

```ts
DisputeNotificationFactory.disputeResolutionProposed()
```

The existing test covers this processor-routing behavior.

### 9.4 Notification Persistence

Additional tests should verify:

- Event context is resolved correctly.
- Client audience event is created when client recipients exist.
- Professional audience event is created when professional recipients exist.
- Correct dispute resource ID is attached.
- Metadata contains the expected project and milestone context.
- Missing notification context does not create incorrect event records.

### 9.5 Event Publishing Failure

Simulate a queue publishing failure after the database transaction commits.

Verify:

- Dispute remains persisted.
- Milestone remains transitioned.
- Execution audit remains persisted.
- API failure behavior is understood.
- Cache invalidation behavior is verified.

A transactional outbox should be considered to make event delivery reliable.

---

## 10. Edge Cases That Must Be Tested

| Edge case | Expected protection |
|---|---|
| Two requests create a dispute simultaneously | Unique milestone constraint |
| Milestone status changes after classification | Conditional update |
| Latest submission changes during dispute creation | Transaction/concurrency protection must be verified |
| Submission is soft-deleted | Deleted submission excluded from classification |
| Older submission is rejected but latest is approved | Dispute creation rejected |
| Dispute already exists | Duplicate check and unique constraint |
| Audit write fails | Transaction rollback |
| Milestone update fails | Transaction rollback |
| Queue publishing fails after commit | Persisted state remains consistent; delivery reliability needs improvement |
| Redis contains stale detail | Invalidation or TTL eventually refreshes it |
| Redis contains malformed JSON | Safe JSON retrieval handles corrupted entry |
| Unauthorized user requests cached data | Authorization runs before cache access |
| Query pagination values are invalid | Zod rejects non-integer, zero, negative, and out-of-range values |
| Body does not satisfy Zod schema | Zod rejects the request before service handling |

---

## 11. Important Implementation Risks to Resolve

### 11.1 Request Validation (addressed)

The controller now parses path parameters, the create body, and pagination
query values with their Zod schemas. `milestoneId` is supplied only by the
route parameter; the body schema covers `reason` and optional
`requestedResolution`.

### 11.2 Classification Reads Are Outside the Transaction

The classification middleware and milestone-loading helper use the global Prisma client.

Required action:

- Review whether classification reads should accept and use the transaction client.
- Keep the classification read and state-changing writes consistent under concurrent execution.
- Preserve the conditional milestone update and unique dispute constraint.

### 11.3 Event Publishing Is Not Atomic with Database Creation

The queue event is published after the transaction commits.

Required action:

- Introduce a transactional outbox if reliable event delivery is required.
- Make event retries idempotent.
- Ensure a queue failure does not silently leave stale cache entries.

### 11.4 Pagination Parameters Are Not Explicitly Validated

The controller converts query values using `Number()`.

Required action:

- Require positive integer values.
- Define a maximum page size.
- Reject invalid numeric input.
- Avoid unbounded or unreasonable requests.

### 11.5 Dispute Lifecycle Is Incomplete

The schema contains statuses and result relationships for a broader lifecycle, but the current Dispute service/controller does not implement the remaining transitions.

Required action:

- Implement and test the review workflow.
- Implement formal result publication.
- Define resolution and action-request behavior.
- Implement closure behavior.
- Add corresponding audit and event integration.
- Expose APIs only after the underlying business rules are implemented.

---

## 12. Recommended Test File Structure

The current uploaded test directory does not contain a dedicated Dispute workflow test file.

A recommended structure is:

```text
tests/
├── dispute-classification.test.ts
├── dispute-service.test.ts
├── dispute-controller.test.ts
├── dispute-repository.integration.test.ts
├── dispute-cache.test.ts
├── dispute-events.test.ts
└── dispute-workflow.integration.test.ts
```

### Responsibility Breakdown

| File | Responsibility |
|---|---|
| `dispute-classification.test.ts` | Eligibility and origin classification |
| `dispute-service.test.ts` | Service branching and transactional operations |
| `dispute-controller.test.ts` | Authentication, authorization, validation, HTTP behavior |
| `dispute-repository.integration.test.ts` | Actual PostgreSQL persistence and constraints |
| `dispute-cache.test.ts` | Redis caching and invalidation |
| `dispute-events.test.ts` | Publisher, processor, recipient resolver, notification factory |
| `dispute-workflow.integration.test.ts` | Complete creation and retrieval workflow |

These are proposed test files, not files currently present in the uploaded ZIP.

---

## 13. Production Readiness Checklist

### Business Logic

- [ ] Pre-submission classification verified.
- [ ] Post-submission classification verified.
- [ ] Client-only creation verified.
- [ ] Execution-access checks verified.
- [ ] Duplicate dispute prevention verified.
- [ ] Conditional milestone transitions verified.
- [ ] Transaction rollback verified.

### API and Validation

- [x] Zod validation wired.
- [x] Body/URL milestone ID mismatch resolved.
- [x] Path parameter validation implemented.
- [x] Pagination validation implemented.
- [ ] Error responses consistently normalized.
- [ ] API integration tests pass.

### Database

- [ ] Unique milestone constraint verified.
- [ ] Foreign key behavior verified.
- [ ] Transaction consistency tested.
- [ ] Concurrent creation tested.
- [ ] Migration history and deployed schema consistency verified.

### Redis

- [ ] Detail caching verified.
- [ ] Milestone caching verified.
- [ ] TTL verified.
- [ ] Invalidation verified.
- [ ] Redis failure behavior tested.
- [ ] Authorization-before-cache regression test passes.

### Events and Notifications

- [ ] Dispute-created event verified.
- [ ] Recipient resolution verified.
- [ ] Notification persistence verified.
- [ ] Queue retry behavior verified.
- [ ] Duplicate event handling verified.
- [ ] Post-commit failure handling addressed.
- [ ] Transactional outbox evaluated or implemented.

### Remaining Lifecycle

- [ ] Admin review implemented.
- [ ] Resolution proposal workflow implemented.
- [ ] Formal result publication implemented.
- [ ] ActionRequest integration implemented.
- [ ] Dispute closure implemented.
- [ ] Corresponding audit actions implemented.
- [ ] Corresponding event publishing implemented.

---

## 14. Final Testing Assessment

Based on the uploaded backend ZIP:

**Existing test coverage:**

- Dispute recipient resolution.
- Dispute-related event processor routing.
- Client-only dispute creation source check.

**Not established by the uploaded test files:**

- Complete dispute creation workflow.
- Pre-submission and post-submission classification.
- Transaction rollback.
- Concurrent duplicate protection.
- Dispute retrieval API behavior.
- Redis cache behavior.
- End-to-end notification delivery.
- Complete dispute lifecycle.

The backend has an existing automated test infrastructure, but the Dispute module needs dedicated unit, integration, and workflow tests before its implementation can be considered thoroughly verified.

A test file existing in the repository is not proof that it passes. Execute the test suite and inspect actual results before declaring the module verified.

###########################################################################################################

# Dispute Module — Runtime and Operational Requirements

## 1. Runtime Architecture

The Dispute module depends on the following infrastructure:

| Component | Responsibility |
|---|---|
| Node.js backend | Executes Dispute APIs |
| Express | Handles HTTP requests |
| PostgreSQL | Stores disputes, milestones, and execution audits |
| Prisma | Database access and transactions |
| Redis | Dispute response caching |
| BullMQ | Asynchronous event job processing |
| Event Worker | Processes dispute notification jobs |
| Event Module | Resolves recipients and creates event records |

The overall runtime flow:

```text
                 Frontend
                    |
                    v
              Express API
                    |
                    v
             Dispute Controller
                    |
             +------+------+
             |             |
             v             v
         PostgreSQL       Redis
             |
             v
      Transaction Commit
             |
             v
       Dispute Publisher
             |
             v
         BullMQ Queue
             |
             v
        Event Worker
             |
             v
       Event Processor
             |
             v
    Dispute Notification Factory
             |
             v
    Recipient-Specific Events
```

---

## 2. Required Infrastructure

### 2.1 PostgreSQL

PostgreSQL is the authoritative storage layer.

The Dispute module requires the database models and relations for:

- `Dispute`
- `Milestone`
- `User`
- `DisputeResult`
- `ExecutionAudit`
- `Agreement`
- `AgreementParticipant`

The database must have the current Prisma schema applied and the generated Prisma client available.

### 2.2 Redis

Redis has two responsibilities in the current architecture:

1. Dispute retrieval caching through the application's Redis client.
2. BullMQ queue storage and communication through the BullMQ Redis connection.

The Dispute cache uses the application's shared Redis client.

BullMQ uses a separate `ioredis` connection configured through `bullConnection`.

**Important:** Both connections depend on Redis availability, but they are not the same client instance.

### 2.3 Node.js

The backend declares:

```json
{
  "engines": {
    "node": ">=22.0.0"
  }
}
```

Use a compatible Node.js runtime when starting the backend and worker.

---

## 3. Environment Configuration

The BullMQ connection reads:

```ts
env.REDIS_URL
```

The backend server also uses the shared environment configuration for:

- `PORT`
- `HOST`
- `APP_NAME`

The exact required environment-variable validation is defined in the shared configuration module, not in the Dispute module.

For deployment, ensure the environment configuration provides:

| Configuration | Purpose |
|---|---|
| Database connection configuration | PostgreSQL connectivity |
| `REDIS_URL` | Redis and BullMQ connectivity |
| `PORT` | HTTP server port |
| `HOST` | HTTP server bind address |
| `APP_NAME` | Application identification |

Do not add arbitrary Dispute-specific environment variables. The current Dispute cache has a hardcoded five-minute TTL and does not define its own environment configuration.

---

## 4. Backend Server Startup

**File:**

`src/server.ts`

The server bootstrap performs these operations:

1. Connect to Redis.
2. Initialize BullMQ queues and workers through `initializeQueues()`.
3. Create the HTTP server using Express.
4. Initialize Socket.IO.
5. Start the centralized execution event scheduler.
6. Start listening on the configured host and port.

Relevant startup sequence:

```ts
await connectRedis();

initializeQueues();

const httpServer = createServer(app);

initializeSocket(httpServer);

EventScheduler.start();

httpServer.listen(
  env.PORT,
  env.HOST,
  () => {
    logger.info(
      `${env.APP_NAME} running at http://${env.HOST}:${env.PORT}`
    );
  }
);
```

The Dispute routes are registered through `src/app.ts`:

```ts
app.use("/api/v1/disputes", disputeRoutes);
```

The Dispute module does not have an independent server process.

---

## 5. Background Event Worker

**File:**

`src/core/queues/workers/event.worker.ts`

The event worker consumes jobs from the queue:

```ts
QUEUE_NAMES.EVENT
```

The queue name is:

```text
event-processing
```

The job name is:

```text
create-event
```

### 5.1 Worker Processing

The worker receives a notification job and dispatches it to:

```ts
EventProcessor.process(job.data);
```

The processor then routes the job according to its notification type.

For Dispute, the processor supports:

```ts
DISPUTE_CREATED
DISPUTE_RESOLUTION_PROPOSED
DISPUTE_RESOLVED
DISPUTE_CLOSED
```

### 5.2 Worker Concurrency

The current worker configuration is:

```ts
{
  connection: bullConnection,
  concurrency: 5
}
```

The worker can process up to five jobs concurrently per worker instance.

This is a worker configuration, not a guarantee of five simultaneous Dispute jobs.

### 5.3 Worker Logging

The worker registers handlers for:

- `ready`
- `completed`
- `failed`
- `error`

These provide basic operational visibility into worker startup, job completion, and failures.

---

## 6. Starting the Backend and Worker

The backend declares these scripts in `package.json`:

### API server

```bash
npm run dev
```

This starts:

```text
tsx watch src/server.ts
```

### Event worker

```bash
npm run worker
```

This starts:

```text
tsx watch src/core/queues/workers/event.worker.ts
```

### Production build

```bash
npm run build
```

### Production API server

```bash
npm start
```

**Operational requirement:** Run the event worker as a separate process in addition to the API server when asynchronous notification jobs must be processed.

The backend server initializes queues, while the worker script provides a separately startable event-processing process. Do not assume that a successful API response proves that the event worker is running.

---

## 7. Database Deployment Requirements

The backend provides the following database scripts:

```bash
npm run db:generate
```

Generates the Prisma client.

```bash
npm run db:migrate:deploy
```

Applies pending migrations.

```bash
npm run db:migrate:status
```

Checks migration status.

```bash
npm run db:push
```

Pushes the Prisma schema to the database.

For production, use the migration workflow and verify that the deployed schema matches the Prisma migration history.

Do not treat `db:push` as a substitute for a controlled production migration strategy.

The Dispute module depends on the `Dispute`, `DisputeResult`, and related execution models being present in the deployed database.

---

## 8. Runtime Failure Scenarios

### 8.1 PostgreSQL Unavailable

Expected impact:

- Dispute creation fails.
- Dispute retrieval fails on database cache misses.
- Milestone and audit writes cannot complete.

PostgreSQL must be available before the Dispute API can perform database operations.

### 8.2 Redis Unavailable

Expected impact:

- The backend's Redis-dependent startup may fail at `connectRedis()`.
- Dispute cache operations may fail.
- BullMQ cannot reliably publish or consume jobs.

The current implementation does not establish a complete Redis-independent operating mode.

### 8.3 Event Worker Unavailable

Expected impact:

- API requests can still publish jobs if Redis and the queue are available.
- Jobs can remain waiting in BullMQ.
- Dispute notification events will not be processed until a worker consumes them.

The current creation controller awaits queue publishing, not completion of notification processing.

### 8.4 Event Factory Failure

If the event processor or notification factory fails:

- The worker reports a failed job.
- The dispute database record is not automatically rolled back.
- Notification processing requires the queue's retry behavior and operational monitoring.

### 8.5 Queue Publishing Failure

If publishing fails after the dispute transaction commits:

- The dispute remains stored.
- The milestone remains transitioned.
- The execution audit remains stored.
- The API can return an error.
- The following cache invalidation step may not execute.

This is a known post-commit reliability gap.

---

## 9. Operational Monitoring Requirements

The current worker provides basic console logging.

For production operation, monitor these areas:

| Area | What to monitor |
|---|---|
| API | Dispute endpoint error rate and response latency |
| PostgreSQL | Connection availability, query latency, transaction failures |
| Redis | Connection health, memory usage, cache errors |
| BullMQ | Waiting, active, completed, and failed jobs |
| Event Worker | Worker availability and processing failures |
| Notifications | Dispute-created event processing success |
| Execution | Milestone status transition failures |
| Audit | Successful creation of corresponding audit records |

Recommended application-level metrics:

- Number of disputes created.
- Number of pre-submission disputes.
- Number of post-submission disputes.
- Number of duplicate creation conflicts.
- Number of milestone transition conflicts.
- Number of failed dispute event jobs.
- Average event processing time.
- Number of failed notification context resolutions.

These are recommended monitoring metrics; the uploaded Dispute module does not establish that they are currently instrumented.

---

## 10. Graceful Shutdown

The backend server registers handlers for:

```ts
SIGINT
SIGTERM
```

The current shutdown sequence:

1. Stop the centralized execution scheduler.
2. Close the HTTP server.
3. Exit the process.

The Dispute module itself does not register separate shutdown handlers.

The event worker is a separate process and should also be shut down cleanly in the deployment environment.

For production, verify that:

- Workers stop accepting new jobs.
- Active jobs are allowed to finish or are safely recoverable.
- Redis connections are closed.
- Database connections are closed.
- The API server finishes in-flight requests before termination.

These additional lifecycle steps should be verified in the shared infrastructure; they are not established by the Dispute module code alone.

---

## 11. Deployment Checklist

### Database

- [ ] PostgreSQL is reachable.
- [ ] Current Prisma schema is deployed.
- [ ] Migration status is verified.
- [ ] Prisma client is generated.
- [ ] Dispute foreign keys and unique constraints exist.

### Redis

- [ ] Redis is reachable.
- [ ] `REDIS_URL` is correctly configured.
- [ ] Application Redis connection works.
- [ ] BullMQ Redis connection works.
- [ ] Cache operations work.

### API

- [ ] Node.js version meets the backend requirement.
- [ ] Environment configuration is valid.
- [ ] Backend build succeeds.
- [ ] API server starts.
- [ ] `/api/v1/disputes` routes are registered.
- [ ] Authentication works.
- [ ] Execution authorization works.

### Event Worker

- [ ] Worker starts successfully.
- [ ] Worker connects to Redis.
- [ ] Worker subscribes to `event-processing`.
- [ ] `create-event` jobs are processed.
- [ ] `DISPUTE_CREATED` reaches the event processor.
- [ ] Failed jobs are observable.
- [ ] Worker runs independently of the API process.

### Dispute Workflow

- [ ] Pre-submission dispute creation works.
- [ ] Post-submission dispute creation works.
- [ ] Milestone transitions are correct.
- [ ] Execution audit records are created.
- [ ] Dispute-created event is published.
- [ ] Professional receives the intended event.
- [ ] Redis cache invalidation works.
- [ ] Dispute retrieval works.

---

## 12. Phase 9 Conclusion

The Dispute module does not operate independently of Strus infrastructure.

Its runtime depends on:

1. PostgreSQL for persistent dispute and execution data.
2. Redis for retrieval caching.
3. BullMQ for asynchronous event jobs.
4. A separately runnable event worker.
5. The shared EventProcessor and notification factories.
6. The Express API server and authentication infrastructure.

The most important operational distinction is that dispute creation, event publication, and notification processing are separate steps.

A successful dispute database transaction does not guarantee successful notification delivery. Production deployment must therefore monitor the API, Redis, queue, worker, and notification-processing pipeline independently.

###########################################################################################################

# Dispute Module — Final Technical Audit

## 1. Executive Summary

The current Dispute module implements the initial stage of the dispute lifecycle:

1. Client initiates a dispute against a milestone.
2. Backend verifies execution access and client ownership.
3. Backend determines dispute origin.
4. Dispute is created transactionally.
5. Milestone status is updated.
6. Execution audit record is created.
7. Dispute-created event is published.
8. Redis cache is invalidated.
9. Authorized users can retrieve dispute information.

The module also has supporting infrastructure for dispute-related notification events and recipient resolution.

However, the current implementation does not provide the complete workflow for reviewing, resolving, publishing a formal decision, or closing a dispute.

---

## 2. Verified Implementation Matrix

### 2.1 Core Dispute Functionality

| Feature | Status | Evidence |
|---|---|---|
| Dispute module registration | Implemented | `src/modules/dispute/index.ts`, `src/app.ts` |
| Authenticated dispute routes | Implemented | `dispute.routes.ts` |
| Client-only dispute creation | Implemented | `dispute.controller.ts` |
| Execution-access authorization | Implemented | `ExecutionPermissionService` |
| Pre-submission classification | Implemented | `dispute-classification.middleware.ts` |
| Post-submission classification | Implemented | `dispute-classification.middleware.ts` |
| Latest non-deleted submission selection | Implemented | `DisputeHelperRepository` |
| Existing dispute check | Implemented | Classification helper |
| One dispute per milestone | Implemented | Unique database constraint |
| Dispute creation | Implemented | `DisputeService` |
| Milestone status transition | Implemented | `DisputeHelperRepository` |
| Execution audit creation | Implemented | `ExecutionAuditRepository` |
| Dispute retrieval by ID | Implemented | Controller and service |
| Dispute retrieval by milestone | Implemented | Controller and service |
| Dispute response mapping | Implemented | `DisputeMapper` |

### 2.2 Supporting Infrastructure

| Feature | Status | Evidence |
|---|---|---|
| Redis detail caching | Implemented | `dispute.cache.ts` |
| Redis milestone caching | Implemented | `dispute.cache.ts` |
| Five-minute TTL | Implemented | `DISPUTE_TTL` |
| Cache invalidation after creation | Implemented | Dispute controller |
| Authorization before cache retrieval | Implemented | Retrieval controller methods |
| Dispute-created publisher | Implemented | `dispute.publisher.ts` |
| Dispute-created event processing | Implemented | Event processor |
| Dispute recipient resolution | Implemented | `dispute-recipient.resolver.ts` |
| Client/professional event creation | Implemented | Notification factory |
| Resolution-proposed publisher | Available, not connected to active dispute workflow | Publisher |
| Dispute-resolved publisher | Available, not connected to active dispute workflow | Publisher |
| Dispute-closed publisher | Available, not connected to active dispute workflow | Publisher |

### 2.3 Missing Lifecycle Functionality

| Feature | Status |
|---|---|
| Admin dispute review API | Not implemented |
| Dispute transition to `UNDER_REVIEW` | Not implemented |
| Formal resolution proposal API | Not implemented |
| Resolution acceptance/rejection workflow | Not implemented |
| Formal dispute result creation | Not implemented |
| Result publication API | Not implemented |
| ActionRequest integration in dispute workflow | Not implemented |
| Execution continuation/termination from dispute result | Not implemented in current Dispute flow |
| Dispute closure API | Not implemented |
| Dispute lifecycle audit transitions | Not implemented in current Dispute flow |

---

## 3. Current Dispute Lifecycle

The actual implemented workflow is:

```text
              MILESTONE
                  |
                  v
        Client initiates dispute
                  |
                  v
       Execution access validation
                  |
                  v
       Client ownership validation
                  |
                  v
       Dispute eligibility check
                  |
          +-------+-------+
          |               |
          v               v
    PRE_SUBMISSION   POST_SUBMISSION
          |               |
          v               v
       Create           Create
       dispute          dispute
          |               |
          v               v
       OPEN              OPEN
          |               |
          v               v
    UNDER_DISPUTE     NEGOTIATION
          |               |
          +-------+-------+
                  |
                  v
         Execution audit
                  |
                  v
          Database commit
                  |
                  v
         Publish notification
                  |
                  v
         Invalidate cache
                  |
                  v
          Retrieval APIs
```

The implemented lifecycle stops at dispute creation and retrieval.

The remaining dispute lifecycle is not exposed through the current Dispute routes.

---

## 4. Critical Findings

### Finding 1 — Request Validation Is Not Wired

**Severity: High**

File:

`src/modules/dispute/controllers/dispute.controller.ts`

The controller currently uses:

```ts
const dto = req.body as CreateDisputeDto;
```

The Zod schema exists, but the controller does not invoke it directly.

There is also a mismatch:

- Route parameter contains `milestoneId`.
- DTO schema requires `milestoneId` in the body.

**Resolved in the current implementation:**

- `milestoneId` is supplied only through the route parameter.
- Runtime Zod validation parses the route parameters and request body.
- `reason` and optional `requestedResolution` are validated.
- Runtime validation no longer relies only on TypeScript types.

### Finding 2 — Classification Reads Are Outside the Transaction

**Severity: High**

The controller starts a Prisma transaction and passes `tx` into the service.

However:

- Classification queries use the global Prisma client.
- Milestone loading in the creation methods uses the global Prisma client.
- Dispute creation uses `tx`.
- Milestone status update uses `tx`.
- Execution audit creation uses `tx`.

This means the entire read-classify-write operation is not transaction-scoped.

**Required correction:**

Review the classification and helper repository methods so that relevant reads can use the transaction client.

Preserve:

- The conditional milestone update.
- The unique constraint on `milestoneId`.
- Duplicate conflict handling.

These protections should remain even after transaction-scoped reads are introduced.

### Finding 3 — Event Publishing Happens After Commit

**Severity: High**

Current order:

```text
Database transaction commits
          |
          v
Dispute event published
          |
          v
Redis invalidated
          |
          v
HTTP response
```

If event publishing fails:

- Dispute remains committed.
- Milestone remains updated.
- Audit remains committed.
- API may return an error.
- Cache invalidation may not execute.

**Required correction:**

Introduce a transactional outbox or another reliable event-publishing mechanism.

The outbox record should be created in the same database transaction as the dispute.

### Finding 4 — Core Dispute Workflow Has No Dedicated Tests

**Severity: High**

The uploaded test files provide partial coverage:

- Recipient resolution.
- Event processor routing.
- Client-only source-level authorization check.

Dedicated tests for the complete Dispute creation and retrieval workflows were not found in the uploaded test directory.

**Required correction:**

Add unit, integration, and concurrency tests for classification, service operations, controller behavior, database transactions, Redis, and event publishing.

### Finding 5 — Dispute Lifecycle Is Incomplete

**Severity: High — Product functionality**

The database contains:

- `DisputeStatus`
- `DisputeOrigin`
- `DisputeResult`
- `DisputeDecision`
- ActionRequest relations
- Dispute-related execution audit actions

The publisher and notification factory also contain resolution-proposed, resolved, and closed event handlers.

However, the active Dispute controller/service does not implement the corresponding lifecycle operations.

**Required correction:**

Implement the remaining lifecycle workflows before treating the Dispute module as complete.

### Finding 6 — Pagination Is Unnecessary for the Current Milestone Endpoint

**Severity: Low**

The milestone endpoint accepts `page` and `limit`, but the database allows only one dispute per milestone.

The current service returns either zero or one dispute.

**Required correction:**

Keep the existing response contract if frontend compatibility requires it, but validate query parameters and avoid unnecessary pagination complexity.

### Finding 7 — Redis Invalidation Uses KEY Scanning

**Severity: Medium — Scalability**

The milestone invalidation method uses:

```ts
redis.keys(`disputes:${milestoneId}:*`)
```

This can become expensive when used against a large shared Redis keyspace.

**Required correction:**

Consider:

- `SCAN`.
- Explicit key tracking.
- Versioned cache keys.

Do not prematurely redesign this for a small deployment, but address it before Redis becomes a high-volume shared dependency.

---

## 5. Recommended Implementation Order

Do not start implementing every missing feature simultaneously. Complete and verify the existing foundation first.

### Phase A — Stabilize Existing Dispute Creation

Priority: Critical

1. Fix the DTO/path parameter mismatch.
2. Wire runtime request validation.
3. Add UUID validation for path parameters.
4. Add pagination validation.
5. Normalize classification errors into structured application errors.
6. Review transaction-scoped classification reads.
7. Preserve conditional milestone updates.
8. Verify duplicate creation handling.

**Completion condition:** Both dispute origins work reliably, invalid requests are rejected, and concurrent creation cannot produce duplicate disputes.

### Phase B — Add Dedicated Automated Tests

Priority: Critical

1. Classification unit tests.
2. Service unit tests.
3. Controller integration tests.
4. Database transaction tests.
5. Duplicate creation concurrency tests.
6. Redis cache tests.
7. Event publishing tests.
8. End-to-end dispute creation tests.

**Completion condition:** The core workflow is covered by automated tests and actual test results are passing.

### Phase C — Improve Event Reliability

Priority: High

1. Introduce transactional outbox.
2. Persist event intent in the dispute transaction.
3. Process pending outbox events asynchronously.
4. Add retry and failure handling.
5. Ensure idempotent event processing.
6. Make cache invalidation independent of notification publishing failure.

**Completion condition:** A temporary queue failure cannot permanently lose a dispute-created notification.

### Phase D — Implement Dispute Review

Priority: High

Implement the review workflow.

Expected responsibilities:

- Authorized reviewer access.
- Dispute review assignment or authorization.
- Transition from `OPEN` to `UNDER_REVIEW`.
- Execution audit creation.
- Relevant event publishing.
- Notification generation.
- Frontend integration.

The exact reviewer role and assignment rules must be defined before implementation. Do not assume that every administrator automatically has access to every dispute.

### Phase E — Implement Formal Resolution

Priority: High

Implement:

- Formal result creation.
- Decision validation.
- Explanation persistence.
- Result publication timestamp.
- One-result-per-dispute enforcement.
- Audit record.
- Notification event.

Use the existing `DisputeResult` model and `DisputeDecision` enum where they match the finalized business rules.

### Phase F — Implement ActionRequest Integration

Priority: High

Define and implement:

- When an ActionRequest is created.
- Which parties can respond.
- What actions can be requested.
- Response deadlines.
- Acceptance and rejection behavior.
- Completion conditions.
- Relationship to the DisputeResult.
- Audit and notification behavior.

Do not treat the schema relation as a complete workflow.

### Phase G — Implement Dispute Closure

Priority: High

Implement:

- Valid closure conditions.
- Closure authorization.
- Dispute status update to `CLOSED`.
- `closedAt` timestamp.
- Milestone and project execution consistency.
- Execution audit.
- `DISPUTE_CLOSED` event.
- Frontend status refresh.

The exact milestone transition after closure must be established by the business rules before coding.

---

## 6. Production Readiness Assessment

| Area | Assessment |
|---|---|
| Module structure | Established |
| API initiation | Implemented |
| API retrieval | Implemented |
| Authorization | Implemented, needs dedicated runtime tests |
| Classification | Implemented, needs dedicated tests |
| Transactional writes | Implemented |
| Transaction-scoped reads | Needs improvement |
| Duplicate prevention | Database constraint implemented |
| Request validation | Incomplete |
| Redis caching | Implemented |
| Cache scalability | Improvement recommended |
| Event publishing | Implemented for creation |
| Event reliability | Needs improvement |
| Notification recipient resolution | Implemented |
| Execution audit | Implemented for creation |
| Complete dispute lifecycle | Not implemented |
| Dedicated Dispute test suite | Incomplete |
| Frontend integration | Not verified by backend ZIP |

**Overall status: Partially implemented — not production-ready as a complete dispute-management system.**

This assessment concerns the Dispute module in the uploaded backend ZIP. It is not a claim that the entire Strus platform is production-ready or unready.

---

## 7. Final Module Completion Checklist

### Existing Foundation

- [x] Dispute module registered.
- [x] Authenticated routes.
- [x] Client-only creation.
- [x] Execution-access checks.
- [x] Pre-submission classification.
- [x] Post-submission classification.
- [x] One dispute per milestone.
- [x] Transactional dispute creation.
- [x] Milestone transitions.
- [x] Execution audit creation.
- [x] Dispute retrieval by ID.
- [x] Dispute retrieval by milestone.
- [x] Redis caching.
- [x] Dispute-created event publishing.
- [x] Recipient resolution infrastructure.

### Stabilization

- [x] Runtime Zod validation.
- [x] DTO and route parameter contract corrected.
- [x] Parameter validation.
- [x] Pagination validation.
- [ ] Transaction-scoped classification reads.
- [ ] Structured classification errors.
- [ ] Transactional outbox.
- [ ] Reliable cache invalidation.

### Testing

- [ ] Classification tests.
- [ ] Service tests.
- [ ] Controller tests.
- [ ] Transaction rollback tests.
- [ ] Concurrency tests.
- [ ] Redis tests.
- [ ] Event tests.
- [ ] End-to-end workflow tests.

### Remaining Lifecycle

- [ ] Dispute review.
- [ ] Formal resolution proposal.
- [ ] Resolution result creation.
- [ ] Result publication.
- [ ] ActionRequest integration.
- [ ] Execution continuation/termination integration.
- [ ] Dispute closure.
- [ ] Corresponding frontend integration.

---

## 8. Final Conclusion

The current Dispute module is not empty or merely a collection of database models. It has a real implementation for client-initiated dispute creation, origin classification, milestone transitions, execution auditing, retrieval, Redis caching, and dispute-created notifications.

But do not call it a completed Dispute module yet.

It currently implements the **dispute initiation and retrieval foundation**, not the complete lifecycle.

The correct next step is to stabilize and test the existing foundation, then implement review, formal resolution, ActionRequest integration, and closure in a controlled sequence.

Do not start building the next lifecycle stage on top of unverified creation behavior.

###########################################################################################################