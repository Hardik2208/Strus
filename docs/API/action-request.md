# Action Request Module — Phase 1: Overview and Architecture

## 1. Module Overview

The Action Request module provides a shared mechanism for collecting formal decisions from two participants involved in a project execution workflow.

It is designed to support two domain workflows:

1. **Negotiation Continuation** — Collects the decisions of the client and professional after a negotiation has been accepted.
2. **Dispute Continuation** — Intended to collect decisions associated with a dispute resolution outcome.

The module records participant decisions and manages the generic lifecycle of an Action Request. The owning domain is responsible for interpreting those decisions and applying the resulting business outcome.

The Action Request module is therefore a decision-collection mechanism, not an independent negotiation or dispute-resolution engine.

## 2. Core Responsibilities

The module is responsible for:

- Creating an Action Request through internal service integration.
- Associating the request with a supported domain entity.
- Maintaining exactly two participants.
- Tracking each participant's response.
- Preventing duplicate participant responses.
- Ensuring that responses are submitted before the deadline.
- Completing the request when both participants have responded.
- Expiring pending requests after their deadline.
- Publishing events for request creation, response and expiration.
- Returning the updated request with participant information.

## 3. Architectural Position

The Action Request module sits between the domain workflows that require mutual decisions and the generic infrastructure responsible for recording those decisions.

### High-level architecture

```text
                 NEGOTIATION MODULE
                        |
                 Negotiation Accepted
                        |
                        v
               ActionRequestService
                        |
                        v
                 ACTION REQUEST
                        |
          +-------------+-------------+
          |                           |
          v                           v
    Participant 1               Participant 2
          |                           |
          v                           v
       Decision                    Decision
          |                           |
          +-------------+-------------+
                        |
                        v
               Request COMPLETED
                        |
                        v
              Domain Interpretation
                        |
              +---------+---------+
              |                   |
              v                   v
       Negotiation Domain    Dispute Domain
              |                   |
              v                   v
       Apply Outcome          Intended Outcome
```

**Important implementation distinction:** The current backend implements the Negotiation Continuation interpretation. The Dispute Continuation service file exists but is empty. Do not treat Dispute Continuation as an implemented workflow.

## 4. Module Technology and Dependencies

The implementation uses:

| Component | Responsibility |
|---|---|
| Node.js | Backend runtime |
| Express.js | HTTP routing |
| TypeScript | Type safety |
| PostgreSQL | Persistent Action Request data |
| Prisma ORM | Database access |
| Zod | Request-body validation |
| BullMQ | Asynchronous event processing |
| Redis | Queue infrastructure |

The Action Request module uses the existing application infrastructure rather than maintaining separate database or queue infrastructure.

## 5. Internal Module Structure

Current source directory:

```text
src/modules/action-request/
│
├── index.ts
│
├── types/
│   └── action-request.types.ts
│
├── dtos/
│   └── respond-action-request.dto.ts
│
├── controllers/
│   └── action-request.controller.ts
│
├── services/
│   ├── action-request.service.ts
│   ├── negotiation-continuation.service.ts
│   └── dispute-continuation.service.ts
│
├── repositories/
│   ├── action-request.repository.ts
│   └── action-request-participant.repository.ts
│
├── routes/
│   └── action-request.routes.ts
│
├── mappers/
│   └── action-request.mapper.ts
│
├── cache/
│   └── action-request.cache.ts
│
└── utils/
    └── negotiation-continuation.ts
```

### Component responsibilities

**1. Controller**

`action-request.controller.ts`

Handles the HTTP response operation:

- Reads the Action Request ID from route parameters.
- Reads the authenticated user's ID.
- Validates the request body using Zod.
- Calls `ActionRequestService.respond()`.
- Publishes the response event.
- Invokes the Negotiation Continuation service.
- Returns the updated Action Request.

**2. Service**

`action-request.service.ts`

Contains the generic Action Request business logic:

- Creation.
- Participant validation.
- Domain association validation.
- Deadline validation.
- Participant response processing.
- Duplicate response prevention.
- Request completion.
- Request expiration.

**3. Repositories**

`action-request.repository.ts`

Responsible for Action Request persistence:

- Create.
- Find by ID.
- Find by ID inside a transaction.
- Find expired requests.
- Update.
- Complete.
- Expire.

`action-request-participant.repository.ts`

Responsible for participant persistence:

- Create participants.
- Retrieve participants.
- Find a participant by request and user.
- Update a pending participant.
- Expire pending participants.

**4. DTO and Types**

`respond-action-request.dto.ts`

Defines and validates the response decision.

`action-request.types.ts`

Defines the input and response types used by the module.

**5. Domain Continuation Services**

`negotiation-continuation.service.ts`

Interprets completed Negotiation Continuation requests and applies the resulting project or milestone changes.

`dispute-continuation.service.ts`

The source file is currently empty. No dispute continuation behavior is implemented in this service.

**6. Utility**

`negotiation-continuation.ts`

Contains the decision interpretation logic for Negotiation Continuation.

**7. Event Integration**

The module delegates asynchronous event publishing to the Event module. It does not directly create notification records in the controller.

## 6. Domain Separation

A key architectural decision is that Action Request does not own the business outcome of every request type.

| Responsibility | Owning module |
|---|---|
| Generic request creation | Action Request |
| Participant management | Action Request |
| Decision recording | Action Request |
| Request completion | Action Request |
| Negotiation continuation interpretation | Negotiation Continuation service |
| Negotiation milestone transition | Execution/Negotiation integration |
| Negotiation termination outcome | Negotiation Continuation service |
| Dispute continuation interpretation | Not implemented |
| Dispute-specific outcome | Not implemented |

This separation prevents the generic decision-collection mechanism from becoming tightly coupled to individual domain workflows.

## 7. Request Types

The Prisma schema defines two Action Request types:

```typescript
enum ActionRequestType {
  NEGOTIATION_CONTINUATION
  DISPUTE_CONTINUATION
}
```

### NEGOTIATION_CONTINUATION

Created when a negotiation is accepted.

The request collects decisions from:

- The project client.
- The professional assigned to the relevant milestone.

Both participants must respond before the request becomes COMPLETED.

### DISPUTE_CONTINUATION

Defined in the database schema and supported by the generic creation input.

However, the current source does not contain a functioning dispute continuation implementation.

The existence of the enum does not mean that the complete dispute continuation workflow is operational.

## 8. Current API Scope

The Action Request router currently exposes one endpoint:

```http
POST /:actionRequestId/respond
```

It requires authentication and accepts a decision:

```json
{
  "decision": "CONTINUE"
}
```

Supported decisions:

```typescript
enum ActionDecision {
  CONTINUE
  TERMINATE
}
```

The current module does not expose dedicated endpoints for:

- Creating an Action Request directly through HTTP.
- Listing Action Requests.
- Retrieving an Action Request by ID.
- Listing pending requests for the authenticated user.
- Cancelling an Action Request.

Creation is currently performed internally by the Negotiation domain.

## 9. Transaction Strategy

The Action Request service uses Prisma transactions for its critical persistence operations.

During response processing, the transaction covers:

1. Loading the Action Request.
2. Checking its status.
3. Checking its deadline.
4. Verifying participant membership.
5. Preventing duplicate responses.
6. Updating the participant decision.
7. Checking whether both participants have responded.
8. Marking the request COMPLETED when both have responded.
9. Retrieving the updated request.

This ensures that the participant response and request completion are handled within one database transaction.

Domain interpretation is invoked separately by the controller after the response transaction returns.

## 10. Redis and Caching

The module contains an `action-request.cache.ts` file, but the file is empty.

There is no implemented Action Request-specific Redis caching strategy in this module.

The current implementation retrieves request and participant data directly through Prisma.

Do not document Action Request caching or cache invalidation as implemented functionality.

## 11. Event Integration

The module integrates with the Event module through:

```text
src/modules/event/publishers/action-request.publisher.ts
src/modules/event/factories/action-request.notification.factory.ts
src/modules/event/resolvers/action-request-recipient.resolver.ts
src/modules/event/processor/event.processor.ts
```

The following event types are defined:

- `ACTION_REQUEST_CREATED`
- `ACTION_REQUEST_RESPONDED`
- `ACTION_REQUEST_EXPIRED`

The publisher submits jobs to the event queue. The Event Processor delegates them to `ActionRequestNotificationFactory`, which resolves recipients and creates event records.

## 12. Current Implementation Status

| Feature | Status |
|---|---|
| Generic Action Request creation service | Implemented |
| Exactly two participant validation | Implemented |
| Domain association validation | Implemented |
| Deadline validation during creation | Implemented |
| Participant response API | Implemented |
| Zod response validation | Implemented |
| Participant authorization | Implemented |
| Duplicate response prevention | Implemented |
| Automatic completion after two responses | Implemented |
| Generic expiration service | Implemented |
| Negotiation Continuation interpretation | Implemented |
| Negotiation milestone continuation | Implemented |
| Negotiation termination outcome | Implemented |
| Dispute Continuation interpretation | Not implemented |
| Action Request-specific Redis caching | Not implemented |
| Action Request listing API | Not implemented |
| Action Request retrieval API | Not exposed through this module's routes |
| Dedicated Action Request expiration worker/job | Not implemented in the inspected source |
| Action Request event publishers | Implemented |
| Action Request notification factory | Implemented |

## 13. Important Architectural Findings

The following findings must remain visible during future implementation work:

1. The Action Request module is a shared decision-collection mechanism, not the owner of Negotiation or Dispute business outcomes.
2. Negotiation Continuation is implemented separately from generic response recording.
3. Dispute Continuation is not implemented, despite its enum and service-file presence.
4. The response endpoint publishes the response event before invoking Negotiation Continuation.
5. The response transaction and the subsequent domain interpretation are separate operations. A failure in domain interpretation can therefore occur after the participant decision has already been committed.
6. The cache and mapper files are empty.
7. Expiration logic exists in the service and repository, but an operational scheduled expiration mechanism is not established by the inspected Action Request job file.

## 14. Phase 1 Conclusion

The Action Request module provides the generic infrastructure for collecting two-party decisions and completing a request.

Its current operational workflow is primarily connected to Negotiation Continuation.

The generic creation, response, completion and expiration service logic exists. However, Dispute Continuation, dedicated read APIs, caching and an operational expiration worker remain incomplete or absent.

The next phase documents the exact business rules, participant decisions, request lifecycle and domain-specific outcomes.

############################################################################################################

# Action Request Module — Phase 2: Business Rules and Decision Lifecycle

## 1. Core Business Concept

An Action Request is a formal request requiring decisions from exactly two distinct users.

Each participant must submit one of the following decisions:

- `CONTINUE`
- `TERMINATE`

The request starts with `PENDING` status.

It becomes `COMPLETED` only after both participants have submitted their decisions.

The Action Request module records the decisions. The owning domain service interprets the completed decisions and applies the corresponding business outcome.

## 2. Action Request Types

The database defines two request types.

### 2.1 NEGOTIATION_CONTINUATION

This request is created when a professional accepts a negotiation.

Its purpose is to obtain confirmation from both the client and the professional before the milestone resumes under the accepted negotiation settlement.

**Participants:**

1. Project client.
2. Professional assigned to the milestone.

The request is associated with one Negotiation through `negotiationId`.

### 2.2 DISPUTE_CONTINUATION

This request type is defined for dispute-related continuation.

It requires a `disputeResultId` and must not contain a `negotiationId`.

However, the current `dispute-continuation.service.ts` is empty. Therefore, the backend does not currently implement the domain-specific interpretation or outcome of a completed Dispute Continuation request.

Do not assume this workflow is operational merely because its enum and database relation exist.

## 3. Participant Rules

Every Action Request must contain exactly two participants.

The creation service validates:

1. The first participant ID must exist in the supplied input.
2. The second participant ID must exist in the supplied input.
3. Both participant IDs must be different.

The participant input is typed as a tuple:

```typescript
participantIds: [string, string];
```

The service also checks that both IDs are truthy and distinct.

The database enforces an additional constraint:

```prisma
@@unique([actionRequestId, userId])
```

This prevents the same user from being inserted twice for the same Action Request.

### Participant status

Each participant starts with:

```typescript
PENDING
```

After submitting a decision, the participant becomes:

```typescript
RESPONDED
```

When the Action Request expires, participants who are still pending become:

```typescript
EXPIRED
```

A participant who has already responded is not changed to EXPIRED by the expiration operation.

## 4. Creation Rules

`ActionRequestService.create()` is responsible for creating the request and its participants.

### Rule 1 — Exactly two distinct participants

A request cannot be created with a missing participant or duplicate participant IDs.

### Rule 2 — Deadline must be in the future

The service checks:

```typescript
input.deadline.getTime() > Date.now()
```

A deadline equal to or earlier than the current time is rejected.

### Rule 3 — Domain association must match request type

For `NEGOTIATION_CONTINUATION`:

- `negotiationId` is mandatory.
- `disputeResultId` must not be supplied.

For `DISPUTE_CONTINUATION`:

- `disputeResultId` is mandatory.
- `negotiationId` must not be supplied.

### Rule 4 — Request starts as PENDING

The Prisma model defines:

```prisma
status ActionRequestStatus @default(PENDING)
```

The creation repository does not explicitly override this default.

### Rule 5 — Participants start as PENDING

The participant model defines:

```prisma
status ActionParticipantStatus @default(PENDING)
```

No decision or response timestamp is supplied during creation.

### Rule 6 — Request and participants are created using the supplied transaction

The service receives a Prisma transaction client from its caller.

It creates:

1. The Action Request.
2. Both participant records.
3. The fully populated request for its return value.

This allows the owning domain workflow to include Action Request creation in its larger transaction.

## 5. Negotiation Continuation Creation Flow

The current Negotiation workflow creates an Action Request when the assigned professional accepts a pending negotiation.

The relevant flow is:

```text
Professional accepts negotiation
             |
             v
Validate negotiation exists
             |
             v
Validate negotiation is PENDING
             |
             v
Validate assigned professional
             |
             v
Validate negotiation deadline
             |
             v
Accept negotiation
             |
             v
Calculate continuation deadline
             |
             v
Create NEGOTIATION_CONTINUATION
             |
             v
Add client and professional
             |
             v
Create execution audit
             |
             v
Commit transaction
```

The continuation deadline is calculated using:

```typescript
addCalendarDays(
  new Date(),
  NEGOTIATION_CONTINUATION_DAYS
);
```

The exact configured value of `NEGOTIATION_CONTINUATION_DAYS` should be documented from its configuration source, rather than assumed.

The creation of the accepted negotiation, Action Request and execution audit occurs within the same transaction in the inspected Negotiation workflow.

## 6. Decision Submission Rules

The response operation is implemented in:

```text
src/modules/action-request/services/action-request.service.ts
```

The controller exposes:

```http
POST /:actionRequestId/respond
```

The request body contains:

```json
{
  "decision": "CONTINUE"
}
```

The supported decision values are:

```typescript
enum ActionDecision {
  CONTINUE
  TERMINATE
}
```

The service validates the following conditions in order.

### Rule 1 — Action Request must exist

The service loads the request inside the transaction.

If it cannot find the request, it rejects the operation.

### Rule 2 — Request must be PENDING

Only requests with:

```typescript
ActionRequestStatus.PENDING
```

can receive a response.

A `COMPLETED`, `EXPIRED` or `CANCELLED` request cannot receive another decision.

### Rule 3 — Deadline must not have passed

The service checks:

```typescript
actionRequest.deadline.getTime() <= Date.now()
```

If true, the response is rejected as expired.

Important: This check rejects the response but does not itself update the Action Request to `EXPIRED`. Expiration is handled by the separate `expire()` operation.

### Rule 4 — User must be a participant

The service searches for a participant matching:

- The Action Request ID.
- The authenticated user's ID.

A user who is not registered as a participant cannot respond.

### Rule 5 — Participant must not have already responded

The participant must have:

```typescript
ActionParticipantStatus.PENDING
```

If the participant has already responded, the service returns a conflict error.

The repository also performs a conditional update and the service checks that exactly one record was updated.

This provides an additional safeguard against duplicate submissions.

### Rule 6 — Record the decision and timestamp

When the response is accepted, the participant is updated with:

```typescript
{
  decision: request.decision,
  status: ActionParticipantStatus.RESPONDED,
  respondedAt: new Date()
}
```

The response is persisted inside the transaction.

## 7. Request Completion Rules

After recording a participant's decision, the service retrieves all participants associated with the request.

Completion requires:

```typescript
participants.length === 2 &&
participants.every(
  (participant) =>
    participant.status === ActionParticipantStatus.RESPONDED
)
```

If both conditions are satisfied, the request is marked:

```typescript
ActionRequestStatus.COMPLETED
```

The completion operation is performed within the same transaction as the participant response.

### Important consequences

- One response does not complete the request.
- Two responses are required.
- The decisions do not have to match.
- A `CONTINUE` and a `TERMINATE` combination still completes the generic request.
- The generic service does not decide the Negotiation outcome.

## 8. Negotiation Decision Interpretation

The Negotiation Continuation utility is:

```text
src/modules/action-request/utils/negotiation-continuation.ts
```

It interprets the two participant decisions.

The implemented rule is:

```typescript
const shouldTerminate =
  values.includes(ActionDecision.TERMINATE);

const shouldContinue =
  !shouldTerminate &&
  decisions.length === 2 &&
  values.every(
    (value) => value === ActionDecision.CONTINUE
  );
```

### Outcome matrix

| Client decision | Professional decision | Request status | Negotiation outcome |
|---|---|---|---|
| CONTINUE | CONTINUE | COMPLETED | Continue |
| CONTINUE | TERMINATE | COMPLETED | Terminate |
| TERMINATE | CONTINUE | COMPLETED | Terminate |
| TERMINATE | TERMINATE | COMPLETED | Terminate |
| CONTINUE | No response | PENDING | No outcome applied |
| TERMINATE | No response | PENDING | No outcome applied |
| No response | No response | PENDING | No outcome applied |

### Critical business rule

**One TERMINATE vote is sufficient to terminate the engagement. Only unanimous CONTINUE resumes the milestone.**

This is explicitly implemented by `interpretNegotiationContinuation()`.

The generic Action Request service does not enforce matching decisions. It waits for both responses and then marks the request completed.

## 9. Negotiation Continuation Outcomes

The owning domain service is:

```text
src/modules/action-request/services/negotiation-continuation.service.ts
```

It processes only requests satisfying all three conditions:

1. Request type is `NEGOTIATION_CONTINUATION`.
2. Request status is `COMPLETED`.
3. `negotiationId` is present.

### Outcome A — Both participants choose CONTINUE

The service:

1. Loads the Negotiation details.
2. Determines the actor using the most recent participant response timestamp.
3. Starts a database transaction.
4. Updates the milestone to `IN_PROGRESS`, subject to its current status being `NEGOTIATION`.
5. Sets `updatedById` to the selected actor.
6. Creates a `NEGOTIATION_CONTINUED` execution audit.
7. Commits the transaction.
8. Invalidates the relevant Negotiation, Milestone and Project caches.

The milestone transition is:

```text
NEGOTIATION
     |
     | Both participants choose CONTINUE
     v
IN_PROGRESS
```

The accepted negotiation settlement is the basis for resuming the milestone.

### Outcome B — At least one participant chooses TERMINATE

The service:

1. Loads the Negotiation details.
2. Determines the most recent responding participant as the actor.
3. Starts a database transaction.
4. Updates the project only if its current status is `ACTIVE`.
5. Changes the project status to `MUTUALLY_TERMINATED`.
6. Creates a `NEGOTIATION_CONTINUED` execution audit with outcome `TERMINATED`.
7. Commits the transaction.
8. Invalidates the relevant caches.

The project transition is:

```text
ACTIVE
   |
   | At least one participant chooses TERMINATE
   v
MUTUALLY_TERMINATED
```

**Implementation note:** The audit action is named `NEGOTIATION_CONTINUED` even when its metadata outcome is `TERMINATED`. This is the current source behavior and should be reviewed for semantic clarity.

The project update uses `updateMany` with an `ACTIVE` status condition. The service does not check the affected row count before creating the audit record.

## 10. Expiration Rules

The generic expiration operation is:

```typescript
ActionRequestService.expire(actionRequestId)
```

It runs inside a Prisma transaction.

### Rule 1 — Request must exist

If the request cannot be found, expiration fails.

### Rule 2 — Already processed requests are returned unchanged

If the status is not `PENDING`, the service returns the existing request.

This makes repeated expiration attempts effectively idempotent for already processed requests.

### Rule 3 — Deadline must have passed

The service rejects expiration when:

```typescript
actionRequest.deadline.getTime() > Date.now()
```

Therefore, expiration is permitted when the deadline is equal to or earlier than the current time.

### Rule 4 — Request becomes EXPIRED

The repository updates the Action Request status to:

```typescript
ActionRequestStatus.EXPIRED
```

### Rule 5 — Pending participants become EXPIRED

The service calls:

```typescript
ActionRequestParticipantRepository.expirePending(
  tx,
  actionRequestId
);
```

Only pending participant records are expired.

Participants who already responded retain their `RESPONDED` status and decision.

### Expiration example

Before expiration:

| Participant | Decision | Status |
|---|---|---|
| Client | CONTINUE | RESPONDED |
| Professional | null | PENDING |

After expiration:

| Participant | Decision | Status |
|---|---|---|
| Client | CONTINUE | RESPONDED |
| Professional | null | EXPIRED |

Request status:

```typescript
EXPIRED
```

### Important distinction

The expiration service only updates the Action Request and its pending participants.

The inspected implementation does not apply a Negotiation Continuation outcome when the Action Request expires.

It also does not automatically transition the milestone or project as part of this expiration method.

## 11. Cancellation Rules

The Prisma schema defines:

```typescript
CANCELLED
```

as an Action Request status.

However, the inspected Action Request service does not implement a cancellation method or cancellation workflow.

Therefore:

- `CANCELLED` exists as a database-supported status.
- No cancellation endpoint is exposed.
- No cancellation business process is implemented in the inspected module.

Do not document cancellation as an available user operation.

## 12. Transaction Boundaries

The module uses two distinct transaction boundaries.

### Transaction A — Recording a participant response

Includes:

- Loading the request.
- Checking request status and deadline.
- Checking participant membership.
- Checking duplicate response.
- Updating the participant.
- Checking both participant statuses.
- Completing the request when both have responded.
- Loading the updated request.

### Transaction B — Applying Negotiation Continuation

Runs after the generic response transaction has completed.

Includes:

- Updating the project or milestone.
- Creating the execution audit.

Cache invalidation occurs after this second transaction commits.

### Reliability implication

The response transaction can succeed while the subsequent Negotiation Continuation operation fails.

For example:

```text
Participant submits CONTINUE
             |
             v
Participant response committed
             |
             v
Both participants have responded
             |
             v
Action Request marked COMPLETED
             |
             v
Negotiation Continuation fails
             |
             v
Decision remains saved
But domain outcome is not applied
```

This is an important consistency gap. The current controller/service flow does not establish an atomic transaction across both operations.

## 13. Business Rules Summary

| Rule | Current implementation |
|---|---|
| Exactly two participants | Enforced |
| Participants must be distinct | Enforced |
| Future deadline during creation | Enforced |
| Correct domain association | Enforced |
| Request initially PENDING | Database default |
| Participants initially PENDING | Database default |
| Only participants can respond | Enforced |
| Only pending requests accept responses | Enforced |
| Deadline checked before response | Enforced |
| Duplicate participant response prevented | Enforced |
| Both participants must respond for completion | Enforced |
| Mixed decisions allowed | Enforced by current completion logic |
| One TERMINATE ends Negotiation | Implemented |
| Only unanimous CONTINUE resumes milestone | Implemented |
| Expiration changes pending participants | Implemented |
| Expiration applies a Negotiation outcome | Not implemented |
| Dispute Continuation outcome | Not implemented |
| Cancellation workflow | Not implemented |

## 14. Phase 2 Conclusion

The Action Request module implements a two-participant decision workflow.

Its most important Negotiation rule is:

- Both participants must respond.
- Any `TERMINATE` decision ends the engagement.
- Only two `CONTINUE` decisions resume the milestone.

Expiration is a separate operation that marks the request and remaining pending participants as expired. It does not currently resolve the associated Negotiation.

The next phase documents the database models, relationships, enums, uniqueness constraints and integrity guarantees.

###########################################################################################################

# Action Request Module — Phase 3: Database Models, Relationships, Enums and Constraints

## 1. Database Overview

The Action Request module uses two primary database models:

1. `ActionRequest`
2. `ActionRequestParticipant`

It connects to two domain models:

- `Negotiation`
- `DisputeResult`

It also maintains a relationship with `User` through Action Request participants.

The database structure separates the overall request lifecycle from the individual decisions submitted by participants.

```text
                    User
                     |
                     | 1:N
                     |
       ActionRequestParticipant
                     |
                     | N:1
                     |
                ActionRequest
                  /       \
                 /         \
                /           \
        Negotiation       DisputeResult
```

An Action Request can be associated with either a Negotiation or a Dispute Result, depending on its type.

## 2. ActionRequest Model

**Prisma model:** `ActionRequest`

**Database table:** `ActionRequest` (no explicit `@@map` is defined in the inspected model).

This model represents the overall decision request.

### Schema

```prisma
model ActionRequest {

  id String @id @default(uuid()) @db.Uuid

  type ActionRequestType

  status ActionRequestStatus @default(PENDING)

  deadline DateTime

  completedAt DateTime?

  disputeResultId String? @unique @db.Uuid

  disputeResult DisputeResult? @relation(
    fields: [disputeResultId],
    references: [id],
    onDelete: Cascade
  )

  createdAt DateTime @default(now())

  updatedAt DateTime @updatedAt

  negotiationId String? @unique @db.Uuid

  negotiation Negotiation? @relation(
    fields: [negotiationId],
    references: [id],
    onDelete: Cascade
  )

  participants ActionRequestParticipant[]

  @@index([status])

  @@index([deadline])
}
```

### Field documentation

| Field | Type | Nullable | Description |
|---|---|---|---|
| `id` | UUID String | No | Primary identifier |
| `type` | ActionRequestType | No | Identifies the owning workflow |
| `status` | ActionRequestStatus | No | Current request lifecycle status |
| `deadline` | DateTime | No | Latest permitted response deadline |
| `completedAt` | DateTime | Yes | Timestamp for request completion |
| `disputeResultId` | UUID String | Yes | Associated Dispute Result |
| `negotiationId` | UUID String | Yes | Associated Negotiation |
| `createdAt` | DateTime | No | Creation timestamp |
| `updatedAt` | DateTime | No | Last update timestamp |
| `participants` | Relation | No | Associated participant records |

### Important observations

**1. Request type is mandatory**

Every Action Request must have a type.

The database does not provide a default type.

**2. Request status defaults to PENDING**

When a request is created without an explicit status, Prisma uses:

```typescript
ActionRequestStatus.PENDING
```

**3. Deadline is mandatory**

Every request must have a deadline.

The database column itself does not enforce that the deadline is in the future. That rule is enforced by the creation service.

**4. completedAt is nullable**

The field allows the system to distinguish requests that have not completed from requests that have completed.

However, a database constraint does not enforce that `completedAt` must be populated whenever status is `COMPLETED`. That relationship must be maintained by application logic.

**5. Domain associations are optional**

Both `negotiationId` and `disputeResultId` are nullable.

The application service enforces which association must be present for each request type.

The Prisma schema does not define a database CHECK constraint enforcing that exactly one of these two foreign keys is populated.

## 3. ActionRequestParticipant Model

**Prisma model:** `ActionRequestParticipant`

This model stores each participant's response independently.

### Schema

```prisma
model ActionRequestParticipant {

  id String @id @default(uuid()) @db.Uuid

  actionRequestId String @db.Uuid

  userId String @db.Uuid

  decision ActionDecision?

  status ActionParticipantStatus @default(PENDING)

  respondedAt DateTime?

  createdAt DateTime @default(now())

  actionRequest ActionRequest @relation(
    fields: [actionRequestId],
    references: [id],
    onDelete: Cascade
  )

  user User @relation(
    fields: [userId],
    references: [id],
    onDelete: Cascade
  )

  @@unique([actionRequestId, userId])

  @@index([userId])

  @@index([status])
}
```

### Field documentation

| Field | Type | Nullable | Description |
|---|---|---|---|
| `id` | UUID String | No | Participant record identifier |
| `actionRequestId` | UUID String | No | Associated Action Request |
| `userId` | UUID String | No | Participant's User ID |
| `decision` | ActionDecision | Yes | Submitted decision |
| `status` | ActionParticipantStatus | No | Participant response status |
| `respondedAt` | DateTime | Yes | Decision submission timestamp |
| `createdAt` | DateTime | No | Participant record creation timestamp |
| `actionRequest` | Relation | No | Parent Action Request |
| `user` | Relation | No | Associated User |

### Important observations

**1. Decision is nullable**

A participant has no decision before responding.

The database allows:

```typescript
decision: null
```

After responding, the service records either:

```typescript
CONTINUE
```

or:

```typescript
TERMINATE
```

**2. Participant status defaults to PENDING**

New participant records automatically receive:

```typescript
ActionParticipantStatus.PENDING
```

**3. respondedAt is nullable**

It is populated when the participant submits a decision.

The schema does not enforce a relationship between `respondedAt`, `decision` and `status`.

For example, the database does not independently prevent a participant from having `status = RESPONDED` while `decision = null`.

The service must maintain this consistency.

## 4. Enum Definitions

The schema defines four enums for Action Request processing.

### 4.1 ActionRequestType

```prisma
enum ActionRequestType {
  NEGOTIATION_CONTINUATION
  DISPUTE_CONTINUATION
}
```

| Value | Purpose |
|---|---|
| `NEGOTIATION_CONTINUATION` | Decision request associated with a Negotiation |
| `DISPUTE_CONTINUATION` | Decision request associated with a Dispute Result |

The existence of both enum values does not mean both domain workflows are implemented.

### 4.2 ActionRequestStatus

```prisma
enum ActionRequestStatus {
  PENDING
  COMPLETED
  EXPIRED
  CANCELLED
}
```

| Value | Meaning |
|---|---|
| `PENDING` | Waiting for participant decisions |
| `COMPLETED` | Both participants have responded |
| `EXPIRED` | Request deadline has passed and expiration has been processed |
| `CANCELLED` | Reserved status for cancellation |

Implementation distinction:

- `PENDING`, `COMPLETED` and `EXPIRED` are used by the current service logic.
- `CANCELLED` exists in the schema, but the inspected Action Request service does not implement a cancellation workflow.

### 4.3 ActionParticipantStatus

```prisma
enum ActionParticipantStatus {
  PENDING
  RESPONDED
  EXPIRED
}
```

| Value | Meaning |
|---|---|
| `PENDING` | Participant has not submitted a decision |
| `RESPONDED` | Participant has submitted a decision |
| `EXPIRED` | Participant was still pending when the request expired |

### 4.4 ActionDecision

```prisma
enum ActionDecision {
  CONTINUE
  TERMINATE
}
```

| Value | Meaning |
|---|---|
| `CONTINUE` | Participant agrees to continue |
| `TERMINATE` | Participant chooses termination |

The Action Request service records the decision. The Negotiation Continuation service interprets the two decisions to determine the domain outcome.

## 5. Relationship: ActionRequest and ActionRequestParticipant

Relationship:

```prisma
participants ActionRequestParticipant[]
```

And:

```prisma
actionRequest ActionRequest
```

Cardinality:

```text
ActionRequest 1 -------- N ActionRequestParticipant
```

One Action Request can have multiple participant records at the database relationship level.

However, the application creation service expects exactly two participant IDs.

This distinction matters:

- The service enforces exactly two participants during creation.
- The schema does not define a maximum participant count of two.
- The database does not independently enforce that exactly two participant records must exist.

### Referential behavior

The participant relation uses:

```prisma
onDelete: Cascade
```

Deleting an Action Request cascades to its participant records.

## 6. Relationship: ActionRequestParticipant and User

Relationship:

```prisma
user User @relation(
  fields: [userId],
  references: [id],
  onDelete: Cascade
)
```

The inverse User relation is:

```prisma
actionRequestParticipants ActionRequestParticipant[]
```

Cardinality:

```text
User 1 -------- N ActionRequestParticipant
```

A user can participate in multiple Action Requests.

The database uses:

```prisma
@@index([userId])
```

This supports queries that retrieve Action Request participant records associated with a particular user.

The relation uses `onDelete: Cascade`, meaning deleting a User cascades to their participant records.

## 7. Relationship: ActionRequest and Negotiation

The Action Request model contains:

```prisma
negotiationId String? @unique @db.Uuid

negotiation Negotiation? @relation(
  fields: [negotiationId],
  references: [id],
  onDelete: Cascade
)
```

The Negotiation model contains:

```prisma
actionRequest ActionRequest?
```

Cardinality:

```text
Negotiation 1 -------- 0..1 ActionRequest
```

### Constraints

The unique constraint on `negotiationId` ensures that one Negotiation cannot be associated with multiple Action Requests through this foreign key.

The relation is optional because a Negotiation may exist before its Action Request is created.

### Referential behavior

The relation uses:

```prisma
onDelete: Cascade
```

Deleting the associated Negotiation cascades to its Action Request.

This also affects the Action Request's participant records through the Action Request relationship.

## 8. Relationship: ActionRequest and DisputeResult

The Action Request model contains:

```prisma
disputeResultId String? @unique @db.Uuid

disputeResult DisputeResult? @relation(
  fields: [disputeResultId],
  references: [id],
  onDelete: Cascade
)
```

The DisputeResult model contains:

```prisma
actionRequest ActionRequest?
```

Cardinality:

```text
DisputeResult 1 -------- 0..1 ActionRequest
```

### Constraints

The unique constraint on `disputeResultId` ensures that a Dispute Result cannot be associated with multiple Action Requests through this relation.

The relation is optional because a Dispute Result can exist without an associated Action Request.

### Referential behavior

The relation uses:

```prisma
onDelete: Cascade
```

Deleting the associated Dispute Result cascades to its Action Request.

## 9. Indexes and Uniqueness Constraints

The schema defines the following indexes and unique constraints.

| Model | Constraint | Purpose |
|---|---|---|
| ActionRequest | Primary key on `id` | Unique request identity |
| ActionRequest | Unique `negotiationId` | Maximum one request per Negotiation |
| ActionRequest | Unique `disputeResultId` | Maximum one request per Dispute Result |
| ActionRequest | Index on `status` | Filter requests by lifecycle status |
| ActionRequest | Index on `deadline` | Find requests approaching or past deadline |
| ActionRequestParticipant | Primary key on `id` | Unique participant record |
| ActionRequestParticipant | Unique `(actionRequestId, userId)` | Prevent duplicate participant membership |
| ActionRequestParticipant | Index on `userId` | Retrieve requests associated with a user |
| ActionRequestParticipant | Index on `status` | Filter participants by response status |

### Important database guarantees

The database enforces:

1. Unique Action Request IDs.
2. Unique participant record IDs.
3. No duplicate user within the same Action Request.
4. No more than one Action Request per Negotiation.
5. No more than one Action Request per Dispute Result.
6. Valid foreign-key relationships.

The database does not independently enforce:

1. Exactly two participants per request.
2. Exactly one domain association based on request type.
3. Future deadline during creation.
4. Decision must be populated when participant status is RESPONDED.
5. completedAt must be populated when request status is COMPLETED.
6. Both participants must respond before request completion.

These are application-level business rules or consistency requirements.

## 10. Important Schema-Level Integrity Considerations

### 10.1 Request type and foreign-key consistency

The schema permits combinations such as:

```text
type = NEGOTIATION_CONTINUATION
negotiationId = null
disputeResultId = null
```

It also does not independently prevent:

```text
type = NEGOTIATION_CONTINUATION
negotiationId = valid UUID
disputeResultId = valid UUID
```

The service validates the association according to the request type.

For stronger database-level integrity, consider adding a database CHECK constraint through a migration.

Conceptually:

```sql
CHECK (
  (
    type = 'NEGOTIATION_CONTINUATION'
    AND negotiation_id IS NOT NULL
    AND dispute_result_id IS NULL
  )
  OR
  (
    type = 'DISPUTE_CONTINUATION'
    AND dispute_result_id IS NOT NULL
    AND negotiation_id IS NULL
  )
)
```

This is a recommendation, not an existing schema constraint.

### 10.2 Exactly two participants

The database supports any number of participant records.

The service currently expects exactly two IDs during creation.

If strict database enforcement is required, it needs a different mechanism, such as a controlled creation procedure or deferred constraint trigger. A simple row-level CHECK constraint cannot enforce a count across related rows.

### 10.3 Decision and status consistency

The schema permits inconsistent combinations because `decision`, `status` and `respondedAt` are separate columns.

Recommended consistency rules:

| Participant status | Decision | respondedAt |
|---|---|---|
| PENDING | NULL | NULL |
| RESPONDED | CONTINUE or TERMINATE | Non-null |
| EXPIRED | NULL | NULL |

These are recommended integrity rules. The Prisma schema does not encode them as database constraints.

### 10.4 Completion timestamp consistency

Recommended request consistency:

| Request status | completedAt |
|---|---|
| PENDING | NULL |
| COMPLETED | Non-null |
| EXPIRED | NULL |
| CANCELLED | Depends on future cancellation policy |

The current schema permits other combinations. Application logic must maintain the intended state.

## 11. Database Relationship Summary

```text
                         USER
                          |
                          | 1:N
                          |
             ACTION_REQUEST_PARTICIPANT
                          |
                          | N:1
                          |
                    ACTION_REQUEST
                     /          \
                    /            \
                   /              \
                  /                \
          NEGOTIATION          DISPUTE_RESULT
             0..1                  0..1
```

More precisely:

- One Action Request has participant records.
- Each participant belongs to one User.
- Each participant belongs to one Action Request.
- An Action Request may reference one Negotiation.
- An Action Request may reference one Dispute Result.
- The unique domain foreign keys limit each Negotiation or Dispute Result to at most one associated Action Request.

## 12. Phase 3 Conclusion

The Action Request database design separates the request lifecycle from individual participant decisions.

The most important constraints are:

- Unique participant membership per request.
- Unique Action Request association per Negotiation.
- Unique Action Request association per Dispute Result.
- Explicit request and participant lifecycle enums.
- Foreign-key relationships with cascading deletion.

However, several critical business rules are enforced only in application code, not by the database. In particular, exactly two participants, type-to-domain association consistency and decision/status consistency are not independently guaranteed by the Prisma schema.

The next phase documents the actual API routes, request parameters, response structures and error handling.


############################################################################################################

# Action Request Module — Phase 4: API Routes, Request/Response Contracts and Error Handling

## 1. API Overview

The Action Request module currently exposes one HTTP endpoint.

| Method | Endpoint | Purpose | Authentication |
|---|---|---|---|
| POST | `/api/v1/action-requests/:actionRequestId/respond` | Submit a participant's decision | Required |

The router is registered in:

```text
src/app.ts
```

Registration:

```typescript
app.use(
  "/api/v1/action-requests",
  actionRequestRoutes
);
```

The route itself is defined in:

```text
src/modules/action-request/routes/action-request.routes.ts
```

## 2. Authentication and Middleware

Route implementation:

```typescript
router.post(
  "/:actionRequestId/respond",
  authenticate,
  ActionRequestController.respond
);
```

The endpoint uses the authentication middleware.

The authenticated user's ID is obtained from:

```typescript
req.user.id
```

The user ID is not accepted from the request body.

This is important because the backend determines the responding participant from the authenticated session rather than trusting a user ID supplied by the client.

### Middleware sequence

```text
HTTP Request
     |
     v
authenticate
     |
     v
ActionRequestController.respond
     |
     v
Zod body validation
     |
     v
ActionRequestService.respond
     |
     v
Reconcile persisted request state (duplicate retries)
     |
     v
Read persisted domain outcome state from `ExecutionAudit`
     |
     v
Publish response event (best effort)
     |
     v
HTTP Response
```

**Implementation note:** The route imports `respondActionRequestSchema`, but does not attach it as middleware. Validation is performed directly inside the controller using `respondActionRequestSchema.parse(req.body)`.

Domain work is owned by the durable `ACTION_REQUEST_DOMAIN_OUTCOME` outbox
dispatcher. HTTP respond does not call
`NegotiationContinuationService.applyCompletedRequest` synchronously.

## 3. Endpoint: Respond to Action Request

### Endpoint

```http
POST /api/v1/action-requests/:actionRequestId/respond
```

### Purpose

Allows an authenticated participant to submit a decision for an existing Action Request.

Supported decisions:

- `CONTINUE`
- `TERMINATE`

### Path Parameters

| Parameter | Type | Required | Description |
|---|---|---|---|
| `actionRequestId` | UUID String | Yes | Identifier of the Action Request |

Example:

```http
POST /api/v1/action-requests/7f1d3a9e-8c42-4d5b-9a61-6e8b3d5c2a10/respond
```

The controller reads:

```typescript
const actionRequestId =
  req.params.actionRequestId;
```

The ID is passed to the service for database lookup.

### Headers

```http
Authorization: Bearer <access_token>
Content-Type: application/json
```

The authentication middleware must successfully authenticate the request.

### Request Body

```json
{
  "decision": "CONTINUE"
}
```

Alternative:

```json
{
  "decision": "TERMINATE"
}
```

### DTO Validation

File:

```text
src/modules/action-request/dtos/respond-action-request.dto.ts
```

Schema:

```typescript
export const respondActionRequestSchema =
  z.object({
    decision: z.enum([
      "CONTINUE",
      "TERMINATE",
    ]),
  });
```

The controller executes:

```typescript
const dto =
  respondActionRequestSchema.parse(
    req.body
  );
```

Therefore:

- `decision` is required.
- Only `CONTINUE` and `TERMINATE` are accepted.
- Invalid decision values cause Zod validation to fail.
- The controller forwards the validated decision to the service.

The schema does not define an explicit `.strict()` policy. Do not document unknown-field rejection as an intentional API guarantee.

### Successful Response

HTTP status:

```http
200 OK
```

Response structure:

```json
{
  "success": true,
  "message": "Action request response submitted successfully.",
  "data": {
    "id": "action-request-id",
    "type": "NEGOTIATION_CONTINUATION",
    "status": "COMPLETED",
    "deadline": "2026-12-01T10:00:00.000Z",
    "completedAt": "2026-11-28T11:05:00.000Z",
    "negotiationId": "negotiation-id",
    "disputeResultId": null,
    "createdAt": "2026-11-28T10:00:00.000Z",
    "updatedAt": "2026-11-28T10:00:00.000Z",
    "participants": [
      {
        "id": "participant-1",
        "userId": "client-user-id",
        "decision": "CONTINUE",
        "status": "RESPONDED",
        "respondedAt": "2026-11-28T11:00:00.000Z",
        "createdAt": "2026-11-28T10:00:00.000Z"
      },
      {
        "id": "participant-2",
        "userId": "professional-user-id",
        "decision": "CONTINUE",
        "status": "RESPONDED",
        "respondedAt": "2026-11-28T11:05:00.000Z",
        "createdAt": "2026-11-28T10:00:00.000Z"
      }
    ]
  },
  "domainOutcomeApplied": true,
  "domainOutcomePending": false
}
```

**Important:** This is an illustrative response structure based on the mapped
Action Request response. A retry that the service identifies as an
already-recorded decision returns the same HTTP 200 with
`message: "Action request response was already recorded."` instead of a
conflict error.

`domainOutcomeApplied` and `domainOutcomePending` come from persisted state,
not from in-memory work. `domainOutcomeApplied` is `null` while the request is
not `COMPLETED`; for a completed `NEGOTIATION_CONTINUATION` request it is true
only when a `NEGOTIATION_CONTINUED` `ExecutionAudit` row references the request.
`domainOutcomePending` is true while that audit row is absent. Other completed
request types report `applied: false` and `pending: false`.

The returned `status` can be:

- `PENDING` when the other participant has not responded.
- `COMPLETED` when both participants have responded.

The controller serializes the request through `ActionRequestMapper.toActionRequestResponse()` and adds the persisted domain-outcome state as top-level fields.

## 4. Request Processing and Response Behavior

The controller executes the following operations in order:

### Step 1 — Read request context

```typescript
const actionRequestId =
  req.params.actionRequestId;

const userId =
  req.user.id;
```

### Step 2 — Validate body

```typescript
const dto =
  respondActionRequestSchema.parse(
    req.body
  );
```

### Step 3 — Construct service input

```typescript
const input = {
  actionRequestId,
  userId,
  decision: dto.decision,
};
```

### Step 4 — Record participant response

```typescript
const actionRequest =
  await ActionRequestService.respond(input);
```

This performs the transactional checks and persistence operations documented in Phase 2.

### Step 5 — Reconcile a duplicate retry (when applicable)

If `ActionRequestService.respond()` reports an already-recorded decision, the
controller reloads the persisted request before continuing. Reconciliation
failure forwards the original conflict error.

### Step 6 — Read persisted domain outcome state

```typescript
const domainOutcome =
  await NegotiationContinuationService
    .getDomainOutcomeState(actionRequest);
```

Domain application happens after commit in the durable outbox dispatcher. The
response reads `ExecutionAudit` state; it never infers success from synchronous
domain work.

### Step 7 — Publish response event (best effort)

```typescript
await this.publishRespondedSafely(
  actionRequest,
  userId
);
```

Event publishing cannot invalidate the committed decision or the durable
domain-outcome message.

### Step 8 — Return success

```typescript
res.status(200).json({
  success: true,
  message: duplicateResponse
    ? "Action request response was already recorded."
    : "Action request response submitted successfully.",
  data: ActionRequestMapper
    .toActionRequestResponse(actionRequest),
  domainOutcomeApplied: domainOutcome.applied,
  domainOutcomePending: domainOutcome.pending,
});
```

The controller returns the request even when it is still `PENDING`, because the other participant may not have responded yet.

## 5. Error Handling

The controller wraps its operation in a `try/catch` block.

```typescript
catch (error) {
  next(error);
}
```

Errors are passed to the application's centralized Express error-handling pipeline.

The following failures can occur during processing.

### 5.1 Authentication failure

Occurs when authentication middleware cannot authenticate the request.

The controller is not reached.

### 5.2 Invalid request body

Examples:

```json
{
  "decision": "APPROVE"
}
```

```json
{
  "decision": null
}
```

```json
{}
```

These fail the Zod schema.

The exact HTTP response depends on the application's centralized Zod error handling.

### 5.3 Action Request not found

Service message:

```text
Action request not found.
```

Occurs when the request ID does not identify an existing Action Request.

### 5.4 Request is no longer pending

Service message:

```text
Action request is no longer pending.
```

Occurs when the request status is not `PENDING`.

A completed, expired or cancelled request cannot accept another response.

### 5.5 Request deadline has passed

Service message:

```text
Action request has expired.
```

Occurs when:

```typescript
actionRequest.deadline.getTime() <= Date.now()
```

The response is rejected.

This check does not itself update the request status to `EXPIRED`.

### 5.6 User is not a participant

Service message:

```text
You are not a participant of this action request.
```

Occurs when the authenticated user's ID is not associated with the request.

### 5.7 Duplicate participant response

The service still throws a `409 CONFLICT` with
"You have already responded to this action request." when a participant has
already responded (participant no longer `PENDING`, or the conditional update
did not update exactly one row). The controller treats it as a duplicate retry:
it reloads the persisted request, republishes the response event, and returns:

```http
200 OK
```

with `message: "Action request response was already recorded."` and the
persisted `domainOutcomeApplied` / `domainOutcomePending` state. If
reconciliation itself fails, the original conflict error is forwarded.

### 5.8 Event publishing failure

Event publishing is best effort. Failures are logged and cannot roll back the
committed decision or the durable domain-outcome message, nor change the HTTP
success response.

### 5.9 Negotiation Continuation failure

Domain continuation is not performed in the HTTP request path. The durable
outbox dispatcher applies
`NegotiationContinuationService.applyCompletedRequest` idempotently after
commit, with retries and dead-letter state. A failed dispatch leaves
`domainOutcomePending: true` until it succeeds; it does not make the HTTP
respond call fail.

## 6. Error Handling Classification

| Scenario | Source behavior | HTTP status |
|---|---|---|
| Unauthenticated request | Authentication middleware rejects | Determined by auth middleware |
| Invalid decision | Zod parse throws | Determined by centralized error handler |
| Action Request missing | `ErrorFactory.notFound` | Determined by centralized error handler |
| Request not pending | `ErrorFactory.conflict` | Determined by centralized error handler |
| Deadline passed | `ErrorFactory.conflict` | Determined by centralized error handler |
| User not a participant | `ErrorFactory.forbidden` | Determined by centralized error handler |
| Duplicate response | Controller reconciles and returns persisted state | 200 |
| Event publishing failure | Logged by best-effort publisher | No change to 200 |
| Domain interpretation failure | Durable outbox dispatcher retries after commit | No change to 200 |

Business-rule failures in `ActionRequestService.respond()` use
`ErrorFactory` structured errors. Consult the centralized error handler for the
exact HTTP status and code of the non-reconciled failures above.

## 7. Internal Service Method: Find by ID

The Action Request service also exposes:

```typescript
ActionRequestService.findById(
  actionRequestId
)
```

Its behavior:

1. Calls `ActionRequestRepository.findById()`.
2. Throws an error if the request does not exist.
3. Returns the retrieved Action Request.

However, the current Action Request router does not expose a GET endpoint that invokes this method.

Therefore, this is an internal service capability, not a public HTTP API.

## 8. APIs That Are Not Currently Exposed

The inspected Action Request router contains only the response endpoint.

The following APIs are absent:

| Potential endpoint | Status |
|---|---|
| `POST /api/v1/action-requests` | Not exposed |
| `GET /api/v1/action-requests/:actionRequestId` | Not exposed |
| `GET /api/v1/action-requests` | Not exposed |
| `GET /api/v1/action-requests/pending` | Not exposed |
| `GET /api/v1/action-requests/my-requests` | Not exposed |
| `POST /api/v1/action-requests/:actionRequestId/cancel` | Not exposed |

Creation is performed internally by domain services rather than through a public Action Request creation route.

Expiration is also not exposed as a user-facing HTTP operation in this router.

## 9. Frontend Integration Contract

The frontend currently has one confirmed Action Request HTTP operation to integrate.

### Submit a decision

```http
POST /api/v1/action-requests/:actionRequestId/respond
```

Request:

```json
{
  "decision": "CONTINUE"
}
```

or:

```json
{
  "decision": "TERMINATE"
}
```

The frontend must:

1. Use the authenticated user's session.
2. Submit only the decision in the request body.
3. Use the Action Request ID from the data that created or supplied the request.
4. Prevent duplicate submissions in the UI while the request is processing.
5. Handle conflict responses.
6. Refresh the relevant project, milestone or negotiation state after successful processing.
7. Handle the possibility that the request is still `PENDING` after one participant responds.

The frontend must not assume that a successful response means the milestone has resumed. That only happens after both participants have responded and the Negotiation Continuation operation succeeds.

## 10. Phase 4 Technical Findings

The following findings should be addressed during implementation hardening:

### Finding 1 — Schema import in route is unused

The route imports:

```typescript
respondActionRequestSchema
```

but does not use it as middleware.

The controller performs validation itself, so the import is unnecessary.

### Finding 2 — Plain errors for business failures

Most service validation failures use plain `Error`.

Replace these with structured application errors so the API returns predictable HTTP status codes and error codes.

### Finding 3 — No public retrieval endpoint

The service supports `findById()`, but there is no corresponding GET route.

A frontend that needs to load or refresh an Action Request independently cannot use this module's public API to do so.

### Finding 4 — Controller returns raw service data

The mapper file is empty and the controller returns the Prisma result directly.

This creates coupling between the API response and the database query's included relations.

A dedicated response mapper or DTO should define a stable public response contract.

### Finding 5 — Post-commit failure risk

The controller publishes an event and applies domain interpretation after the response transaction commits.

A failure in either operation can leave the client uncertain whether the decision was saved and whether the domain outcome was applied.

This requires a reliable retry/reconciliation strategy or an outbox-based design.

## 11. Phase 4 Conclusion

The Action Request module currently exposes one authenticated endpoint for participant decisions.

The endpoint validates the decision using Zod, identifies the participant from the authenticated session, records the decision transactionally, publishes an event and invokes Negotiation Continuation.

The main API limitations are:

- No public creation endpoint.
- No public retrieval endpoint.
- No listing endpoint.
- No cancellation endpoint.
- No dedicated expiration endpoint.
- Business errors are mostly unstructured.
- The response is returned directly from Prisma without a dedicated mapper.

The next phase examines the internal controller, service, repositories, transaction flow and decision-processing implementation in detail.


############################################################################################################

# Action Request Module — Phase 5: Controller, Service, Repository and Processing Flow

## 1. Architecture and Responsibility Separation

The module follows a layered architecture:

```text
                   HTTP REQUEST
                        |
                        v
             ActionRequestController
                        |
                        v
              ActionRequestService
                        |
             +----------+----------+
             |                     |
             v                     v
     ActionRequestRepository   ParticipantRepository
             |                     |
             +----------+----------+
                        |
                        v
                    PostgreSQL
                        |
                        v
              Updated Action Request
                        |
                        v
              ActionRequestController
                        |
             +----------+----------+
             |                     |
             v                     v
        Event Publisher     NegotiationContinuation
             |                     |
             v                     v
        Event Module        Negotiation / Execution
```

The responsibilities are deliberately separated:

| Component | Responsibility |
|---|---|
| Controller | HTTP request handling and orchestration |
| ActionRequestService | Generic request lifecycle and participant decisions |
| ActionRequestRepository | Action Request persistence |
| ActionRequestParticipantRepository | Participant persistence |
| NegotiationContinuationService | Interpretation and application of completed Negotiation decisions |
| Negotiation continuation utility | Decision outcome calculation |
| Event Publisher | Asynchronous event publishing |
| Cache services | Invalidate affected domain caches after continuation |

## 2. Controller Implementation

**File:**

```text
src/modules/action-request/controllers/action-request.controller.ts
```

The controller currently implements one method:

```typescript
ActionRequestController.respond()
```

### Responsibilities

1. Read the Action Request ID from the URL.
2. Read the authenticated user's ID.
3. Validate the request body using Zod.
4. Construct `RespondActionRequestInput`.
5. Call `ActionRequestService.respond()`.
6. Publish the response event.
7. Invoke Negotiation Continuation processing.
8. Return the HTTP response.
9. Forward failures to centralized error handling.

### Controller execution flow

```text
POST /:actionRequestId/respond
              |
              v
       Read actionRequestId
              |
              v
       Read authenticated userId
              |
              v
        Validate request DTO
              |
              v
      Construct service input
              |
              v
      ActionRequestService.respond()
              |
              v
       Publish response event
              |
              v
   NegotiationContinuationService
       .applyCompletedRequest()
              |
              v
         Return HTTP 200
```

### Important implementation detail

The controller publishes the response event before calling the Negotiation Continuation service.

Both operations happen after `ActionRequestService.respond()` has completed its database transaction.

The controller does not wrap event publishing and domain interpretation in one transaction.

## 3. Type Definitions

**File:**

```text
src/modules/action-request/types/action-request.types.ts
```

The module defines four important interfaces.

### 3.1 CreateActionRequestInput

```typescript
export interface CreateActionRequestInput {
  type: ActionRequestType;
  deadline: Date;
  participantIds: [string, string];

  negotiationId?: string;
  disputeResultId?: string;
}
```

Purpose:

Defines the input required to create an Action Request.

Important characteristics:

- The request type is mandatory.
- Deadline is mandatory.
- Participant IDs are represented as a two-element tuple.
- Domain association depends on the request type.

### 3.2 RespondActionRequestInput

```typescript
export interface RespondActionRequestInput {
  actionRequestId: string;
  userId: string;
  decision: ActionDecision;
}
```

Purpose:

Defines the input required to submit a participant decision.

The controller constructs this object from:

- Route parameters.
- Authenticated user context.
- Validated request body.

### 3.3 ActionRequestParticipantResponse

Defines the participant information returned by the service:

```typescript
export interface ActionRequestParticipantResponse {
  id: string;
  userId: string;
  decision: ActionDecision | null;
  status: ActionParticipantStatus;
  respondedAt: Date | null;
  createdAt: Date;
}
```

### 3.4 ActionRequestResponse

Defines the overall Action Request response structure:

```typescript
export interface ActionRequestResponse {
  id: string;
  type: ActionRequestType;
  status: ActionRequestStatus;
  deadline: Date;
  completedAt: Date | null;
  negotiationId: string | null;
  disputeResultId: string | null;
  createdAt: Date;
  updatedAt: Date;
  participants: ActionRequestParticipantResponse[];
}
```

**Implementation note:** These response interfaces exist, but the current controller returns the Prisma object directly rather than mapping it through `ActionRequestMapper`.

The mapper file is empty.

## 4. ActionRequestService

**File:**

```text
src/modules/action-request/services/action-request.service.ts
```

This is the core service of the module.

It implements four methods:

| Method | Responsibility |
|---|---|
| `create()` | Create request and participant records |
| `findById()` | Retrieve a request |
| `respond()` | Record participant decision and complete request |
| `expire()` | Expire request and pending participants |

### 4.1 create()

Signature:

```typescript
static async create(
  tx: Parameters<
    typeof ActionRequestRepository.create
  >[0],
  input: CreateActionRequestInput
)
```

The method receives a transaction client from its caller.

It does not start its own transaction.

#### Processing sequence

**Step 1 — Extract participant IDs**

```typescript
const [
  firstParticipantId,
  secondParticipantId,
] = input.participantIds;
```

**Step 2 — Validate participants**

The method rejects:

- Missing first participant.
- Missing second participant.
- Duplicate participant IDs.

**Step 3 — Validate deadline**

```typescript
if (
  input.deadline.getTime() <= Date.now()
) {
  throw new Error(
    "Action request deadline must be in the future."
  );
}
```

**Step 4 — Validate domain association**

For `NEGOTIATION_CONTINUATION`:

- `negotiationId` must exist.
- `disputeResultId` must not exist.

For `DISPUTE_CONTINUATION`:

- `disputeResultId` must exist.
- `negotiationId` must not exist.

**Step 5 — Create Action Request**

The service calls:

```typescript
ActionRequestRepository.create(
  tx,
  data
);
```

The repository creates the request using the supplied transaction.

**Step 6 — Create participant records**

The service calls:

```typescript
ActionRequestParticipantRepository.createMany(
  tx,
  [
    {
      actionRequestId: actionRequest.id,
      userId: firstParticipantId,
    },
    {
      actionRequestId: actionRequest.id,
      userId: secondParticipantId,
    },
  ]
);
```

Participant status and request status use their Prisma defaults.

**Step 7 — Retrieve the complete request**

The service calls:

```typescript
ActionRequestRepository.findByIdTx(
  tx,
  actionRequest.id
);
```

If retrieval fails, it throws:

```text
Failed to load created action request.
```

Otherwise, it returns the created request with participant records.

### Transaction ownership

The caller owns the transaction.

This is important because Negotiation creation can include:

- Negotiation acceptance.
- Action Request creation.
- Participant creation.
- Execution audit creation.

The Action Request creation method participates in the caller's transaction rather than independently committing its own changes.

### 4.2 findById()

Signature:

```typescript
static async findById(
  actionRequestId: string
)
```

Processing:

1. Calls `ActionRequestRepository.findById()`.
2. Checks whether the request exists.
3. Throws an error if no request is found.
4. Returns the request.

The repository includes participant records and user profile information.

This method is an internal service capability. The current router does not expose a GET endpoint that uses it.

### 4.3 respond()

Signature:

```typescript
static async respond(
  request: RespondActionRequestInput
)
```

This is the most important method in the module.

It starts a Prisma transaction internally:

```typescript
return prisma.$transaction(
  async (tx) => {
    // response processing
  }
);
```

#### Processing sequence

**Step 1 — Load Action Request**

```typescript
ActionRequestRepository.findByIdTx(
  tx,
  request.actionRequestId
);
```

The request and its participants are retrieved inside the transaction.

If the request does not exist, processing stops.

**Step 2 — Validate request status**

Only `PENDING` requests are accepted.

**Step 3 — Validate deadline**

The service rejects requests whose deadline is equal to or earlier than the current time.

**Step 4 — Find participant**

```typescript
ActionRequestParticipantRepository
  .findParticipantTx(
    tx,
    request.actionRequestId,
    request.userId
  );
```

This uses the composite unique key:

```text
actionRequestId_userId
```

If the authenticated user is not a participant, processing stops.

**Step 5 — Prevent duplicate response**

The participant must still have:

```typescript
ActionParticipantStatus.PENDING
```

Otherwise, a conflict error is thrown.

**Step 6 — Update participant**

```typescript
ActionRequestParticipantRepository.updatePending(
  tx,
  participant.id,
  {
    decision: request.decision,
    status: ActionParticipantStatus.RESPONDED,
    respondedAt: new Date(),
  }
);
```

The repository uses `updateMany()` with a condition requiring the participant to remain `PENDING`.

The service checks:

```typescript
updatedParticipant.count !== 1
```

If the count is not exactly one, it throws a conflict error.

This conditional update protects against duplicate responses and concurrent attempts to update the same participant.

**Step 7 — Check whether all participants responded**

```typescript
const allResponded =
  participants.length === 2 &&
  participants.every(
    (item) =>
      item.status ===
      ActionParticipantStatus.RESPONDED
  );
```

**Step 8 — Complete request**

If both participants have responded:

```typescript
ActionRequestRepository.complete(
  tx,
  request.actionRequestId
);
```

The repository changes:

```typescript
status: ActionRequestStatus.COMPLETED,
completedAt: new Date()
```

The update is conditional on the request still being `PENDING`.

**Step 9 — Retrieve updated request**

The service retrieves the updated request through `findByIdTx()` and returns it.

The transaction commits after the callback completes successfully.

### Important behavior

The generic service does not interpret the decisions.

It only records them and completes the request.

For example:

```text
Client: CONTINUE
Professional: TERMINATE
```

The request still becomes `COMPLETED`.

The Negotiation Continuation service subsequently interprets the combination.

### 4.4 expire()

Signature:

```typescript
static async expire(
  actionRequestId: string
)
```

The method starts a Prisma transaction.

#### Processing sequence

1. Load Action Request inside the transaction.
2. Throw an error if it does not exist.
3. If the request is not `PENDING`, return it unchanged.
4. Verify that the deadline has passed.
5. Update request status to `EXPIRED`.
6. Update pending participant statuses to `EXPIRED`.
7. Retrieve the updated request.
8. Return the expired request.

The operation uses:

```typescript
ActionRequestRepository.expire(
  tx,
  actionRequestId
);
```

And:

```typescript
ActionRequestParticipantRepository.expirePending(
  tx,
  actionRequestId
);
```

The expiration operation does not publish an event in this service method.

No domain outcome is applied when the request expires.

## 5. ActionRequestRepository

**File:**

```text
src/modules/action-request/repositories/action-request.repository.ts
```

This repository owns Action Request database operations.

### Method inventory

| Method | Database operation | Purpose |
|---|---|---|
| `create()` | `create()` | Create request |
| `findById()` | `findUnique()` | Retrieve request with participant and user profile data |
| `findByIdTx()` | `findUnique()` | Retrieve request inside transaction |
| `findExpired()` | `findMany()` | Retrieve pending requests whose deadlines have passed |
| `update()` | `update()` | Generic request update |
| `complete()` | Conditional `update()` | Mark request completed |
| `expire()` | Conditional `update()` | Mark request expired |

### 5.1 findById()

The non-transactional retrieval includes:

- Participants.
- Participant users.
- Participant user profiles.

Participants are ordered by:

```typescript
createdAt: "asc"
```

### 5.2 findByIdTx()

The transactional retrieval includes participant records but does not include their user/profile relations.

It also orders participants by creation time.

This method is used by creation, response and expiration workflows.

### 5.3 findExpired()

The method searches for:

```typescript
status: ActionRequestStatus.PENDING
```

and:

```typescript
deadline: {
  lte: new Date()
}
```

It includes participant records and orders results by deadline ascending.

The method accepts an optional transaction client. If one is not supplied, it uses the global Prisma client.

**Important:** This repository method retrieves expired requests. It does not itself expire them.

### 5.4 complete()

The repository updates a request only when:

```typescript
status: ActionRequestStatus.PENDING
```

It sets:

```typescript
{
  status: ActionRequestStatus.COMPLETED,
  completedAt: new Date()
}
```

### 5.5 expire()

The repository updates a request only when it remains `PENDING`.

It sets:

```typescript
{
  status: ActionRequestStatus.EXPIRED
}
```

Unlike `complete()`, it does not populate `completedAt`.

## 6. ActionRequestParticipantRepository

**File:**

```text
src/modules/action-request/repositories/action-request-participant.repository.ts
```

This repository owns participant-level persistence.

### Method inventory

| Method | Database operation | Purpose |
|---|---|---|
| `createMany()` | `createMany()` | Insert participant records |
| `findByRequest()` | `findMany()` | Retrieve participants with user profiles |
| `findByRequestTx()` | `findMany()` | Retrieve participants inside transaction |
| `findParticipant()` | `findUnique()` | Retrieve participant by request and user |
| `findParticipantTx()` | `findUnique()` | Retrieve participant inside transaction |
| `updatePending()` | Conditional `updateMany()` | Record decision only while pending |
| `expirePending()` | Conditional `updateMany()` | Expire pending participants |

### 6.1 createMany()

Creates the two participant records using the supplied transaction client.

The method does not independently validate the participant IDs. That validation belongs to `ActionRequestService.create()`.

### 6.2 findByRequest()

Retrieves participant records for a request.

Includes:

- User.
- User profile.

Results are ordered by creation time ascending.

### 6.3 findByRequestTx()

Retrieves participant records inside an existing transaction.

It does not include user/profile relations.

### 6.4 findParticipant()

Uses the composite unique key:

```typescript
actionRequestId_userId
```

It retrieves one participant record.

### 6.5 updatePending()

Uses:

```typescript
tx.actionRequestParticipant.updateMany({
  where: {
    id: participantId,
    status: ActionParticipantStatus.PENDING,
  },
  data,
});
```

The returned batch count is used by the service to determine whether the response update succeeded.

### 6.6 expirePending()

Updates only participants whose status remains `PENDING`.

It does not overwrite decisions or response timestamps belonging to participants who have already responded.

## 7. Negotiation Continuation Utility

**File:**

```text
src/modules/action-request/utils/negotiation-continuation.ts
```

The utility contains:

```typescript
interpretNegotiationContinuation()
```

Input:

```typescript
export interface NegotiationContinuationDecision {
  userId: string;
  decision: ActionDecision | null;
}
```

Output:

```typescript
export interface NegotiationContinuationOutcome {
  shouldContinue: boolean;
  shouldTerminate: boolean;
}
```

### Implementation

```typescript
const values = decisions.map(
  (participant) => participant.decision
);

const shouldTerminate =
  values.includes(ActionDecision.TERMINATE);

const shouldContinue =
  !shouldTerminate &&
  decisions.length === 2 &&
  values.every(
    (value) => value === ActionDecision.CONTINUE
  );
```

### Interpretation

- A single `TERMINATE` decision makes `shouldTerminate` true.
- `shouldContinue` is true only when there are exactly two decisions and both are `CONTINUE`.
- If neither condition is satisfied, the utility returns both flags as false.

The utility does not access the database or modify domain records.

It is a pure decision interpretation function.

## 8. NegotiationContinuationService

**File:**

```text
src/modules/action-request/services/negotiation-continuation.service.ts
```

This service is responsible for applying the result of a completed Negotiation Continuation request.

Method:

```typescript
applyCompletedRequest()
```

### 8.1 Initial eligibility checks

The service returns `null` unless all conditions are met:

```typescript
actionRequest.type ===
  ActionRequestType.NEGOTIATION_CONTINUATION

actionRequest.status ===
  ActionRequestStatus.COMPLETED

actionRequest.negotiationId
```

Therefore, it ignores:

- Pending requests.
- Expired requests.
- Other request types.
- Requests without a Negotiation association.

### 8.2 Interpret decisions

The service calls:

```typescript
interpretNegotiationContinuation(
  actionRequest.participants
);
```

If neither `shouldContinue` nor `shouldTerminate` is true, the method returns `null`.

### 8.3 Load Negotiation details

The service calls:

```typescript
NegotiationRepository.findDetails(
  actionRequest.negotiationId
);
```

If the Negotiation cannot be found, the service returns `null`.

This means the Action Request may already be completed while no domain outcome is applied.

### 8.4 Determine audit actor

The service sorts participants by `respondedAt` descending.

It chooses the most recent responder as the actor.

Fallback:

```typescript
negotiation.initiatedById
```

if no participant is available.

The chosen actor is used in the execution audit and, for continuation, as `updatedById`.

### 8.5 Apply outcome in a transaction

The service starts a separate Prisma transaction.

#### Continue outcome

It calls:

```typescript
ExecutionRepository.updateMilestone(
  tx,
  negotiation.milestoneId,
  {
    status: MilestoneStatus.IN_PROGRESS,
    updatedById: actorId,
  },
  [MilestoneStatus.NEGOTIATION]
);
```

This requests a transition from `NEGOTIATION` to `IN_PROGRESS`.

#### Terminate outcome

It calls:

```typescript
tx.project.updateMany({
  where: {
    id: negotiation.projectId,
    status: ProjectStatus.ACTIVE,
  },
  data: {
    status: ProjectStatus.MUTUALLY_TERMINATED,
  },
});
```

The project is updated only if it is currently `ACTIVE`.

**Implementation issue:** The service does not inspect the affected row count. It can continue to create an audit record even when no project row was updated.

### 8.6 Create execution audit

Both outcomes create an audit through:

```typescript
ExecutionAuditRepository.create(
  tx,
  data
);
```

The audit action is:

```typescript
ExecutionAuditAction.NEGOTIATION_CONTINUED
```

Metadata includes:

- `negotiationId`
- `actionRequestId`
- Outcome: `CONTINUED` or `TERMINATED`
- Both participants' decisions

**Naming observation:** The audit action remains `NEGOTIATION_CONTINUED` even when the metadata outcome is `TERMINATED`.

This is the current implementation and should be reviewed for audit semantics.

### 8.7 Cache invalidation

After the domain transaction commits, the service calls:

```typescript
invalidateAfterCommit(
  "negotiation.continuation.invalidate",
  [
    // cache invalidation operations
  ]
);
```

The invalidation operations include:

1. Negotiation cache invalidation.
2. Negotiation milestone cache invalidation.
3. Milestone cache invalidation.
4. Execution plan cache invalidation.
5. Project cache synchronization.

The service then returns the interpreted outcome.

## 9. Complete End-to-End Response Flow

```text
Participant submits decision
             |
             v
ActionRequestController.respond()
             |
             v
Validate request body
             |
             v
ActionRequestService.respond()
             |
             v
Start Prisma transaction
             |
             v
Load Action Request
             |
             v
Validate status and deadline
             |
             v
Verify participant membership
             |
             v
Prevent duplicate response
             |
             v
Update participant decision
             |
             v
Check both participant statuses
             |
       +-----+------+
       |            |
       v            v
   One pending   Both responded
       |            |
       v            v
   Keep PENDING  Mark COMPLETED
       |            |
       +-----+------+
             |
             v
       Commit transaction
             |
             v
      Publish response event
             |
             v
 NegotiationContinuationService
             |
       +-----+------+
       |            |
       v            v
   Not completed  Completed
       |            |
       v            v
      No-op       Interpret decisions
                    |
             +------+------+
             |             |
             v             v
          CONTINUE      TERMINATE
             |             |
             v             v
      Milestone to     Project to
      IN_PROGRESS   MUTUALLY_TERMINATED
             |             |
             +------+------+
                    |
                    v
             Create audit
                    |
                    v
               Commit
                    |
                    v
            Invalidate caches
                    |
                    v
              HTTP response
```

## 10. Important Implementation Findings

### Finding 1 — Generic response and domain outcome are separate transactions

The participant response commits before Negotiation Continuation begins.

A failure during domain interpretation does not roll back the saved participant decision.

### Finding 2 — Event publishing happens before domain interpretation

If event publishing fails, the controller does not reach Negotiation Continuation.

The response may already be committed.

### Finding 3 — Event publishing occurs for each successful response

The controller calls `publishActionRequestResponded()` after every successful response.

This includes the first response when the Action Request remains `PENDING`.

### Finding 4 — Missing Negotiation does not produce an error

`NegotiationContinuationService` returns `null` when it cannot find the Negotiation.

The controller does not inspect the returned outcome.

Consequently, the HTTP request can still return success even when no domain outcome was applied because the Negotiation could not be loaded.

### Finding 5 — Expiration is not connected to a visible processing worker

The repository can find expired requests and the service can expire an individual request.

However, the inspected Action Request module does not establish a scheduled worker that invokes these methods.

### Finding 6 — Empty mapper and cache files

These files contain no implementation:

```text
src/modules/action-request/mappers/action-request.mapper.ts

src/modules/action-request/cache/action-request.cache.ts
```

The controller returns service data directly, and the Action Request module has no dedicated cache implementation.

### Finding 7 — Unused repository capabilities

The participant repository includes non-transactional methods:

- `findByRequest()`
- `findParticipant()`

The Action Request repository also includes:

- `update()`
- `findExpired()`

These methods are available but are not used by the current response controller flow.

## 11. Phase 5 Conclusion

The Action Request implementation has a clear separation between generic decision collection and Negotiation-specific outcome processing.

The generic service handles:

- Creation.
- Participant validation.
- Response recording.
- Duplicate response protection.
- Completion.
- Expiration.

The Negotiation Continuation service handles:

- Decision interpretation.
- Milestone continuation.
- Project termination.
- Execution audit creation.
- Cache invalidation.

The most important architectural weakness is the gap between committing participant decisions and applying the domain outcome. Event publishing and domain processing happen after the generic transaction, leaving room for partial completion.

The next phase examines how Action Request is integrated with Negotiation, Dispute, Execution and the Event module.


############################################################################################################

# Action Request Module — Phase 6: Negotiation, Dispute, Execution and Event Integration

## 1. Integration Overview

The Action Request module connects four major parts of Strus:

1. Negotiation — creates Action Requests and initiates the continuation decision process.
2. Execution — applies the resulting milestone or project state changes.
3. Dispute — has a defined database relationship with Action Request, but its continuation workflow is not implemented.
4. Event — publishes asynchronous notifications for Action Request creation, response and expiration.

### Integration architecture

```text
                    NEGOTIATION
                         |
                         |
              Professional accepts
                 a negotiation
                         |
                         v
                 ACTION REQUEST
                         |
              +----------+----------+
              |                     |
              v                     v
         CLIENT                 PROFESSIONAL
              |                     |
              v                     v
           Decision              Decision
              |                     |
              +----------+----------+
                         |
                         v
                 REQUEST COMPLETED
                         |
                         v
            NEGOTIATION CONTINUATION
                         |
                +--------+--------+
                |                 |
                v                 v
             CONTINUE          TERMINATE
                |                 |
                v                 v
          MILESTONE           PROJECT
          IN_PROGRESS      MUTUALLY_TERMINATED
                |                 |
                +--------+--------+
                         |
                         v
                  EXECUTION AUDIT
                         |
                         v
                  CACHE INVALIDATION
```

The Event module runs alongside this workflow to generate participant notifications.

---

## 2. Negotiation Integration

### 2.1 Where integration happens

File:

```text
src/modules/negotiation/services/negotiation.service.ts
```

The Negotiation service imports:

```typescript
import {
  ActionRequestService,
} from "../../action-request/services/action-request.service.js";
```

It also imports:

```typescript
import {
  ActionRequestType,
} from "../../../generated/prisma/enums.js";
```

This establishes a direct service-level integration between Negotiation and Action Request.

### 2.2 When an Action Request is created

The Action Request is created when the assigned professional accepts a pending Negotiation.

Method:

```typescript
NegotiationService.acceptNegotiation()
```

The method performs the following checks:

1. Negotiation must exist.
2. Negotiation status must be `PENDING`.
3. Authenticated user must be the assigned professional.
4. Negotiation and milestone must belong to the same project.
5. The assigned professional's agreement must belong to that project.
6. Negotiation response deadline must not have passed.

After validation, it accepts the Negotiation.

### 2.3 Action Request creation

The service calculates the continuation deadline:

```typescript
const deadline =
  addCalendarDays(
    new Date(),
    NEGOTIATION_CONTINUATION_DAYS
  );
```

The current configuration is:

```typescript
export const NEGOTIATION_CONTINUATION_DAYS = 7;
```

It then calls:

```typescript
const actionRequest =
  await ActionRequestService.create(
    tx,
    {
      type:
        ActionRequestType.NEGOTIATION_CONTINUATION,

      negotiationId:
        acceptedNegotiation.id,

      deadline,

      participantIds: [
        negotiation.project.createdById,
        negotiation.milestone
          .agreementParticipant.userId,
      ],
    }
  );
```

### 2.4 Participants

The two participants are resolved from existing domain records:

| Participant | Source |
|---|---|
| Client | `negotiation.project.createdById` |
| Professional | `negotiation.milestone.agreementParticipant.userId` |

The client and professional are not supplied by the frontend as arbitrary participant IDs.

This prevents the request creator from choosing unrelated users as participants through this workflow.

### 2.5 Transaction boundary

The Negotiation controller calls:

```typescript
prisma.$transaction(
  async (tx) =>
    NegotiationService.acceptNegotiation(
      tx,
      negotiationId,
      req.user.id
    )
);
```

Inside this transaction, the service performs:

1. Negotiation acceptance.
2. Action Request creation.
3. Participant creation.
4. Execution audit creation.

If Action Request creation fails, the transaction rolls back the Negotiation acceptance as well.

This is an important consistency guarantee.

### 2.6 Negotiation acceptance audit

The service creates:

```typescript
ExecutionAuditAction.NEGOTIATION_ACCEPTED
```

Its metadata contains:

- `negotiationId`
- `negotiationNumber`
- `actionRequestId`
- `milestoneId`
- `projectId`
- `actionRequestDeadline`

The Action Request ID is therefore traceable from the execution audit.

---

## 3. Negotiation Controller Integration

File:

```text
src/modules/negotiation/controllers/negotiation.controller.ts
```

Method:

```typescript
acceptNegotiation()
```

After the transaction commits, the controller performs the following operations:

### Step 1 — Publish Negotiation Accepted

```typescript
await NegotiationPublisher.publishNegotiationAccepted({
  negotiationId: negotiation.id,
  projectId: negotiation.projectId,
  createdById: req.user.id,
});
```

### Step 2 — Publish Action Request Created

The controller checks:

```typescript
if (negotiation.actionRequest?.id)
```

If the Action Request is available, it publishes:

```typescript
await ActionRequestPublisher.publishActionRequestCreated({
  actionRequestId:
    negotiation.actionRequest.id,
  createdById:
    req.user.id,
});
```

### Step 3 — Emit socket event

The controller emits the Negotiation Accepted socket event to the negotiation initiator.

### Step 4 — Invalidate Negotiation caches

It invalidates:

- Negotiation cache.
- Milestone Negotiation cache.

### Important distinction

The Action Request is created inside the database transaction.

The `ACTION_REQUEST_CREATED` event is published afterward.

Therefore, a queue publishing failure does not roll back the accepted Negotiation or the created Action Request.

The controller can still return an error after the transaction has committed.

---

## 4. Action Request to Negotiation Continuation Integration

File:

```text
src/modules/action-request/services/negotiation-continuation.service.ts
```

The Action Request controller invokes:

```typescript
NegotiationContinuationService
  .applyCompletedRequest(actionRequest);
```

This occurs after the participant response transaction commits and after the response event is published.

### Eligibility conditions

The continuation service processes only requests where:

```typescript
type === NEGOTIATION_CONTINUATION
```

```typescript
status === COMPLETED
```

```typescript
negotiationId !== null
```

A request that has only one participant response does not produce a Negotiation outcome.

### Decision interpretation

The service calls:

```typescript
interpretNegotiationContinuation(
  actionRequest.participants
);
```

The resulting behavior:

| Client | Professional | Result |
|---|---|---|
| CONTINUE | CONTINUE | Continue milestone |
| CONTINUE | TERMINATE | Terminate project |
| TERMINATE | CONTINUE | Terminate project |
| TERMINATE | TERMINATE | Terminate project |

One termination decision is sufficient to terminate.

---

## 5. Execution Module Integration

The Negotiation Continuation service imports:

```typescript
import {
  ExecutionRepository,
} from "../../execution/repositories/execution.repository.js";

import {
  ExecutionAuditRepository,
} from "../../execution/repositories/execution-audit.repository.js";
```

It also uses:

- `MilestoneCache`
- `ProjectCache`
- `NegotiationCache`

### 5.1 Continue outcome

When both participants choose `CONTINUE`, the service calls:

```typescript
ExecutionRepository.updateMilestone(
  tx,
  negotiation.milestoneId,
  {
    status: MilestoneStatus.IN_PROGRESS,
    updatedById: actorId,
  },
  [MilestoneStatus.NEGOTIATION]
);
```

State transition:

```text
NEGOTIATION
     |
     | Both decisions are CONTINUE
     v
IN_PROGRESS
```

The operation is conditional on the milestone being in `NEGOTIATION`.

This uses the existing Execution repository instead of directly updating the milestone through an unrelated database operation.

### 5.2 Terminate outcome

When at least one participant chooses `TERMINATE`, the service executes:

```typescript
tx.project.updateMany({
  where: {
    id: negotiation.projectId,
    status: ProjectStatus.ACTIVE,
  },
  data: {
    status: ProjectStatus.MUTUALLY_TERMINATED,
  },
});
```

State transition:

```text
ACTIVE
   |
   | At least one TERMINATE decision
   v
MUTUALLY_TERMINATED
```

The update is conditional on the project being `ACTIVE`.

**Implementation gap:** The service does not verify the affected row count. It can proceed to create an audit even if the project was not updated.

### 5.3 Execution audit integration

Both outcomes create an execution audit.

Action:

```typescript
ExecutionAuditAction.NEGOTIATION_CONTINUED
```

Metadata:

```typescript
{
  negotiationId,
  actionRequestId,
  outcome,
  decisions
}
```

The outcome is either:

```typescript
"CONTINUED"
```

or:

```typescript
"TERMINATED"
```

The metadata records each participant's:

- `userId`
- `decision`

This provides an audit trail connecting the Action Request to the resulting execution state.

### 5.4 Actor selection

The continuation service sorts participants by `respondedAt` descending.

It selects the latest responding participant as the audit actor.

Fallback:

```typescript
negotiation.initiatedById
```

This means the most recent responder is recorded as the actor responsible for the resulting transition.

### 5.5 Cache invalidation

After the execution transaction commits, the service invalidates:

1. Negotiation details.
2. Milestone Negotiations.
3. Milestone details.
4. Execution Plan.
5. Project cache.

The invalidation is performed through:

```typescript
invalidateAfterCommit()
```

This is necessary because the continuation operation changes domain state that may already be cached by other modules.

---

## 6. Dispute Integration

### 6.1 Database-level integration

The Prisma schema defines:

```prisma
disputeResultId String? @unique @db.Uuid

disputeResult DisputeResult? @relation(
  fields: [disputeResultId],
  references: [id],
  onDelete: Cascade
)
```

The Dispute Result model has the inverse optional Action Request relation.

This establishes a database-level relationship between Action Request and Dispute Result.

The generic Action Request service also validates the domain association for:

```typescript
ActionRequestType.DISPUTE_CONTINUATION
```

It requires `disputeResultId` and rejects a supplied `negotiationId`.

### 6.2 Dispute Continuation service

File:

```text
src/modules/action-request/services/dispute-continuation.service.ts
```

<badge color="danger">Not implemented</badge>

The file is empty.

There is no implemented service logic to:

- Process a completed Dispute Continuation request.
- Interpret participant decisions for dispute resolution.
- Apply a dispute result.
- Update a dispute lifecycle status.
- Update milestone or project state as a dispute outcome.
- Create dispute-resolution execution audits.
- Invalidate dispute-specific caches after Action Request completion.

### 6.3 Dispute module integration

The inspected `DisputeService` implements:

- Dispute retrieval.
- Dispute listing.
- Dispute creation.
- Pre-submission dispute creation.
- Post-submission dispute creation.

It does not create an Action Request.

It does not invoke:

```typescript
ActionRequestService.create()
```

It does not invoke:

```typescript
DisputeContinuationService
```

Therefore, the existence of `DISPUTE_CONTINUATION` in the enum and the `DisputeResult` relation should not be mistaken for an integrated Dispute workflow.

### 6.4 Current integration status

| Integration point | Status |
|---|---|
| Action Request type for Dispute | Defined |
| Dispute Result relation | Defined |
| Generic creation validation | Implemented |
| Dispute Continuation service | Empty |
| Dispute creates Action Request | Not implemented |
| Action Request completion invokes Dispute Continuation | Not implemented |
| Dispute outcome application | Not implemented |

---

## 7. Event Module Integration

The Action Request module integrates with the Event module through:

```text
src/modules/event/publishers/action-request.publisher.ts
```

The publisher exposes three methods:

```typescript
publishActionRequestCreated()
```

```typescript
publishActionRequestResponded()
```

```typescript
publishActionRequestExpired()
```

Each method creates a notification job and sends it through:

```typescript
addEventJob()
```

### 7.1 Event types

| Event | Purpose |
|---|---|
| `ACTION_REQUEST_CREATED` | Notify participants about a newly created request |
| `ACTION_REQUEST_RESPONDED` | Notify participants that a response was submitted |
| `ACTION_REQUEST_EXPIRED` | Notify participants that a request expired |

### 7.2 Event processor

File:

```text
src/modules/event/processor/event.processor.ts
```

The processor routes the jobs:

```typescript
case NotificationJobType.ACTION_REQUEST_CREATED:
  await ActionRequestNotificationFactory
    .actionRequestCreated(job.payload);
  break;
```

```typescript
case NotificationJobType.ACTION_REQUEST_RESPONDED:
  await ActionRequestNotificationFactory
    .actionRequestResponded(job.payload);
  break;
```

```typescript
case NotificationJobType.ACTION_REQUEST_EXPIRED:
  await ActionRequestNotificationFactory
    .actionRequestExpired(job.payload);
  break;
```

The factory creates the actual Event records.

---

## 8. Action Request Recipient Resolution

File:

```text
src/modules/event/resolvers/action-request-recipient.resolver.ts
```

The resolver uses:

```typescript
ActionRequestHelperRepository
  .getNotificationContext(actionRequestId);
```

It retrieves:

- Action Request.
- Negotiation or Dispute Result context.
- Project.
- Milestone.
- Agreement participants.
- Action Request participants.

### 8.1 Resolve project and milestone

For Negotiation Continuation:

```typescript
context.negotiation?.project
```

For Dispute Continuation:

```typescript
context.disputeResult?.dispute?.milestone.project
```

The milestone is resolved through the corresponding Negotiation or Dispute relationship.

### 8.2 Resolve actual Action Request participants

The resolver extracts Action Request participant user IDs:

```typescript
const participantUserIds =
  new Set(
    context.participants.map(
      (participant) => participant.userId
    )
  );
```

It then filters the agreement's participants to those users.

This is important because notification recipients are based on the users involved in the Action Request rather than every member of the project.

### 8.3 Resolve client and professional recipients

The resolver checks each agreement participant's role:

```typescript
AgreementParticipantRole.CLIENT
```

and:

```typescript
AgreementParticipantRole.PROFESSIONAL
```

It produces two recipient lists:

```typescript
clientRecipientIds
```

```typescript
professionalRecipientIds
```

This allows the Event factory to create separate audience-specific records.

---

## 9. Action Request Notification Factory

File:

```text
src/modules/event/factories/action-request.notification.factory.ts
```

The factory implements:

- `actionRequestCreated()`
- `actionRequestResponded()`
- `actionRequestExpired()`

All three methods delegate to:

```typescript
actionRequestEvent()
```

### Notification content

| Event | Title | Description |
|---|---|---|
| Created | Action Request Created | A new action request has been created for the project |
| Responded | Action Request Responded | An action request for the project has been responded to |
| Expired | Action Request Expired | An action request for the project has expired |

The factory creates separate records for:

```typescript
EventAudience.CLIENT
```

and:

```typescript
EventAudience.PROFESSIONAL
```

The resource is:

```typescript
EventResourceType.ACTION_REQUEST
```

The resource ID is the Action Request ID.

### Metadata

The shared metadata contains:

- `actionRequestId`
- `projectId`
- `projectTitle`
- `milestoneId`
- `milestoneOrder`

The factory uses:

```typescript
EventService.createWithoutTransaction()
```

to create Event records.

### Important distinction

The Action Request factory creates in-app Event records through the Event service.

It does not establish that email notifications are sent.

---

## 10. Action Request Expiration Integration

The Action Request module includes an expiration service, and the backend also contains an operational scheduler path.

### 10.1 Repository lookup

File:

```text
src/modules/negotiation/repositories/action-request.repository.ts
```

Method:

```typescript
findExpired()
```

It retrieves requests where:

```typescript
status: ActionRequestStatus.PENDING
```

and:

```typescript
deadline: {
  lte: new Date()
}
```

Results are ordered by deadline ascending.

### 10.2 Scheduler integration

File:

```text
src/modules/execution/jobs/execution.scheduler.ts
```

The scheduler invokes:

```typescript
runActionRequestExpiry()
```

This method:

1. Retrieves expired Action Requests.
2. Iterates through the returned requests.
3. Calls `ActionRequestService.expire()` for each request.
4. Catches and logs failures for individual requests.
5. Catches and logs failures for the overall expiration operation.

The scheduler cycle also prevents overlapping executions using its `running` flag.

### 10.3 Expiration processing flow

```text
Execution Scheduler
        |
        v
findExpired()
        |
        v
Retrieve overdue PENDING requests
        |
        v
For each request
        |
        v
ActionRequestService.expire()
        |
        v
Mark request EXPIRED
        |
        v
Mark pending participants EXPIRED
        |
        v
Return updated request
```

### 10.4 Important event gap

Although the Event module supports:

```typescript
publishActionRequestExpired()
```

the inspected expiration scheduler does not call it.

The `ActionRequestService.expire()` method also does not publish that event.

Therefore:

- Expiration processing is scheduled.
- Request and participant statuses are updated.
- An expiration notification job is not published by the inspected expiration workflow.

The existence of the publisher and factory does not mean the expiration notification is operational.

---

## 11. Integration Matrix

| Module | Integration | Current status |
|---|---|---|
| Negotiation | Creates Action Request after acceptance | Implemented |
| Negotiation | Supplies client and professional participants | Implemented |
| Negotiation | Uses Action Request decisions | Implemented |
| Execution | Resumes milestone after unanimous CONTINUE | Implemented |
| Execution | Terminates active project after any TERMINATE | Implemented |
| Execution | Creates execution audit | Implemented |
| Execution | Invalidates affected caches | Implemented |
| Dispute | Database relation to Dispute Result | Implemented |
| Dispute | Generic Action Request type validation | Implemented |
| Dispute | Creates Action Request | Not implemented |
| Dispute | Applies completed Action Request outcome | Not implemented |
| Event | Action Request creation event | Implemented |
| Event | Action Request response event | Implemented |
| Event | Action Request expiration event factory | Implemented |
| Event | Expiration event publishing from scheduler | Not implemented |
| Scheduler | Finds expired Action Requests | Implemented |
| Scheduler | Expires pending requests | Implemented |
| Scheduler | Isolates per-request failures | Implemented |

---

## 12. Critical Integration Findings

### Finding 1 — Negotiation acceptance and Action Request creation are atomic

Both operations execute within the same database transaction.

This is a good consistency boundary.

### Finding 2 — Action Request response and domain continuation are not atomic

The response is committed before Negotiation Continuation begins.

A failure can leave a completed Action Request without the resulting milestone or project transition.

### Finding 3 — Event publishing can interrupt domain processing

The response controller publishes the response event before applying Negotiation Continuation.

If queue publishing fails, the controller does not proceed to domain interpretation.

### Finding 4 — Dispute Continuation is only partially represented

The database and generic service recognize the request type, but no dispute-specific outcome processing exists.

### Finding 5 — Expiration scheduler does not publish expiration events

The backend can expire requests, but the expiration publisher is not connected to that scheduler flow.

### Finding 6 — Event recipient resolution supports both domain associations

The resolver contains separate paths for Negotiation and Dispute Result context.

This is infrastructure support, not proof that the Dispute Continuation business workflow is implemented.

### Finding 7 — Event factory uses the current project and agreement context

If the associated domain record or project/agreement context cannot be resolved, the resolver returns `null` and the factory exits without creating notification records.

---

## 13. Phase 6 Conclusion

The Action Request module is currently integrated primarily with Negotiation and Execution.

The implemented lifecycle is:

1. Professional accepts Negotiation.
2. Client and professional Action Request is created.
3. Both participants submit decisions.
4. Action Request becomes completed.
5. Negotiation Continuation interprets the decisions.
6. Execution milestone or project state is updated.
7. Execution audit is created.
8. Related caches are invalidated.

Dispute Continuation remains incomplete.

The expiration scheduler is implemented, but its expiration event publisher is not connected to the expiration path.

The next phase documents the Redis strategy, event reliability, notification behavior and expiration operations in detail.

###########################################################################################################
# Action Request Module — Phase 7: Redis, Events, Notifications and Expiration Handling

## 1. Overview

The Action Request module interacts with three infrastructure components:

1. Redis — provides the connection used by BullMQ.
2. BullMQ — queues asynchronous notification jobs.
3. Event module — resolves recipients and creates persistent in-app Event records.

The Action Request module also participates in scheduled expiration through the Execution scheduler.

### Architecture

```text
              ACTION REQUEST MODULE
                       |
          +------------+------------+
          |                         |
          v                         v
    Event Publisher          Expiration Service
          |                         |
          v                         v
      BullMQ Queue          Execution Scheduler
          |                         |
          v                         v
     Redis Queue              PostgreSQL
          |
          v
      Event Worker
          |
          v
     Event Processor
          |
          v
 ActionRequestNotificationFactory
          |
          v
 ActionRequestRecipientResolver
          |
          v
       EventService
          |
          v
      PostgreSQL
```

## 2. Redis Integration

### 2.1 Redis connection

File:

```text
src/core/queues/bull.ts
```

The BullMQ connection is created using:

```typescript
export const bullConnection = new Redis(
  env.REDIS_URL,
  {
    maxRetriesPerRequest: null,
  }
);
```

The connection listens for:

```typescript
connect
```

and:

```typescript
error
```

The connection logs successful connections and Redis errors.

### 2.2 Queue infrastructure

File:

```text
src/core/queues/queues/event.queue.ts
```

The Event queue is initialized as:

```typescript
export const eventQueue = new Queue(
  QUEUE_NAMES.EVENT,
  {
    connection: bullConnection,

    defaultJobOptions: {
      attempts: 3,

      backoff: {
        type: "exponential",
        delay: 1000,
      },

      removeOnComplete: {
        age: 24 * 60 * 60,
        count: 5000,
      },

      removeOnFail: false,
    },
  }
);
```

### Queue configuration

| Configuration | Value | Purpose |
|---|---|---|
| Queue name | `event-processing` | Identifies notification queue |
| Attempts | 3 | Retry failed jobs |
| Backoff type | Exponential | Increase delay between retries |
| Initial delay | 1000 ms | Initial retry delay |
| Completed retention | 24 hours | Retain completed jobs |
| Completed job count | 5000 | Bound retained completed jobs |
| Failed retention | false for removal | Keep failed jobs |

The queue retains completed jobs for a bounded period and retains failed jobs for inspection.

## 3. Event Queue Publishing

### 3.1 Shared queue service

File:

```text
src/core/queues/queue.service.ts
```

The shared service exposes:

```typescript
QueueService.enqueueEvent()
```

It submits jobs using:

```typescript
eventQueue.add(
  JOB_NAMES.CREATE_EVENT,
  {
    event,
  }
);
```

### 3.2 Action Request publisher

File:

```text
src/modules/event/publishers/action-request.publisher.ts
```

The publisher exposes three methods:

```typescript
publishActionRequestCreated()
```

```typescript
publishActionRequestResponded()
```

```typescript
publishActionRequestExpired()
```

Each method constructs a typed `NotificationJob` and delegates to:

```typescript
addEventJob()
```

The publisher does not directly create Event database records.

### Event payloads

The payloads include:

- `actionRequestId`
- `createdById`

The Action Request ID allows the worker to retrieve the latest domain and participant context when processing the notification.

## 4. Event Job Deduplication

File:

```text
src/modules/event/utils/event-job-dedupe.ts
```

The Event module implements deterministic job IDs for one-shot notification types.

All three Action Request event types are included:

```typescript
ACTION_REQUEST_CREATED
ACTION_REQUEST_RESPONDED
ACTION_REQUEST_EXPIRED
```

### 4.1 Deterministic job ID

The utility:

1. Canonicalizes the job payload.
2. Sorts object keys.
3. Serializes the normalized payload.
4. Calculates a SHA-256 hash.
5. Prefixes the result with `evt_`.

The result is used as the BullMQ `jobId`.

This means identical event jobs can be deduplicated while the original job remains retained.

### 4.2 Retention window

```typescript
export const EVENT_DEDUPE_WINDOW_SECONDS =
  24 * 60 * 60;
```

Completed jobs are retained for up to 24 hours, subject to the configured maximum count of 5000.

### Important limitation

The source explicitly describes this as a bounded queue-level deduplication guard, not a durable business-level idempotency mechanism.

It does not replace database-level uniqueness constraints or idempotent Event creation.

## 5. Event Worker

File:

```text
src/core/queues/workers/event.worker.ts
```

The worker is initialized with:

```typescript
new Worker(
  QUEUE_NAMES.EVENT,
  async (job) => {
    // Process job
  },
  {
    connection: bullConnection,
    concurrency: 5,
  }
);
```

### Worker configuration

| Setting | Value |
|---|---|
| Queue | `event-processing` |
| Job name | `create-event` |
| Concurrency | 5 |
| Redis connection | BullMQ Redis connection |

The worker listens for:

- `ready`
- `completed`
- `failed`
- `error`

Failures are logged with the job ID and error.

### Processing flow

```text
BullMQ Event Queue
        |
        v
    Event Worker
        |
        v
 Check job name
        |
        v
 EventProcessor.process()
        |
        v
 Route by NotificationJobType
        |
        v
ActionRequestNotificationFactory
```

## 6. Event Processor Integration

File:

```text
src/modules/event/processor/event.processor.ts
```

The processor routes Action Request jobs using three cases.

### Created

```typescript
case NotificationJobType.ACTION_REQUEST_CREATED:
  await ActionRequestNotificationFactory
    .actionRequestCreated(job.payload);
  break;
```

### Responded

```typescript
case NotificationJobType.ACTION_REQUEST_RESPONDED:
  await ActionRequestNotificationFactory
    .actionRequestResponded(job.payload);
  break;
```

### Expired

```typescript
case NotificationJobType.ACTION_REQUEST_EXPIRED:
  await ActionRequestNotificationFactory
    .actionRequestExpired(job.payload);
  break;
```

The processor does not implement notification content itself. It delegates the work to the factory.

## 7. Recipient Resolution

File:

```text
src/modules/event/resolvers/action-request-recipient.resolver.ts
```

The resolver provides three public methods:

- `resolveActionRequestCreated()`
- `resolveActionRequestResponded()`
- `resolveActionRequestExpired()`

All three use the same context-building process.

### 7.1 Load notification context

The resolver calls:

```typescript
ActionRequestHelperRepository
  .getNotificationContext(actionRequestId);
```

The helper retrieves:

- Action Request.
- Negotiation.
- Dispute Result.
- Project.
- Milestone.
- Agreement.
- Agreement participants.
- Action Request participants.

### 7.2 Resolve project

For Negotiation Continuation:

```typescript
context.negotiation?.project
```

For Dispute Continuation:

```typescript
context.disputeResult?.dispute?.milestone.project
```

If neither path resolves a project, the resolver returns `null`.

### 7.3 Resolve milestone

For Negotiation Continuation:

```typescript
context.negotiation?.milestone
```

For Dispute Continuation:

```typescript
context.disputeResult?.dispute?.milestone
```

The milestone ID and order are returned when available.

### 7.4 Resolve agreement

The resolver requires:

```typescript
project.agreement
```

If no agreement exists, it returns `null`.

### 7.5 Restrict recipients to Action Request participants

The resolver extracts the user IDs from the Action Request:

```typescript
const participantUserIds =
  new Set(
    context.participants.map(
      (participant) => participant.userId
    )
  );
```

It then filters agreement participants to users in that set.

This is important: notifications are not sent to every project or agreement member.

Only the actual Action Request participants are considered.

### 7.6 Resolve audience

The resolver separates participants using:

```typescript
AgreementParticipantRole.CLIENT
```

and:

```typescript
AgreementParticipantRole.PROFESSIONAL
```

It returns:

```typescript
clientRecipientIds
```

and:

```typescript
professionalRecipientIds
```

This allows the factory to create separate audience-specific Event records.

## 8. Notification Factory

File:

```text
src/modules/event/factories/action-request.notification.factory.ts
```

The factory supports three notification types.

### 8.1 Action Request Created

Title:

```text
Action Request Created
```

Description template:

```text
A new action request has been created for {projectTitle}.
```

Event type:

```typescript
EventType.ACTION_REQUEST_CREATED
```

### 8.2 Action Request Responded

Title:

```text
Action Request Responded
```

Description template:

```text
An action request for {projectTitle} has been responded to.
```

Event type:

```typescript
EventType.ACTION_REQUEST_RESPONDED
```

### 8.3 Action Request Expired

Title:

```text
Action Request Expired
```

Description template:

```text
An action request for {projectTitle} has expired.
```

Event type:

```typescript
EventType.ACTION_REQUEST_EXPIRED
```

### 8.4 Shared metadata

All three event types use:

```typescript
{
  actionRequestId,
  projectId,
  projectTitle,
  milestoneId,
  milestoneOrder
}
```

### 8.5 Event audience

The factory creates separate records for:

```typescript
EventAudience.CLIENT
```

and:

```typescript
EventAudience.PROFESSIONAL
```

It creates a record only when the corresponding recipient list is non-empty.

### 8.6 Resource association

The event resource is:

```typescript
EventResourceType.ACTION_REQUEST
```

The resource ID is the Action Request ID.

### 8.7 Persistence

The factory calls:

```typescript
EventService.createWithoutTransaction()
```

This creates persistent in-app Event records.

**Important:** This factory does not demonstrate email delivery. It creates Event records through the Event module.

## 9. Action Request Expiration Scheduler

The expiration operation is connected to the Execution scheduler.

File:

```text
src/modules/execution/jobs/execution.scheduler.ts
```

The scheduler class is named:

```typescript
EventScheduler
```

### 9.1 Scheduler startup

The scheduler's `start()` method:

1. Checks whether an interval already exists.
2. Logs scheduler startup.
3. Runs the scheduled operations once immediately.
4. Starts an interval of one hour.

```typescript
this.interval = setInterval(
  () => {
    void this.runAll();
  },
  60 * 60 * 1000
);
```

### 9.2 Overlap protection

The scheduler uses:

```typescript
private static running = false;
```

If a cycle is already running, it skips the next cycle.

This prevents overlapping runs within the same scheduler process.

### 9.3 Action Request expiration

The scheduler retrieves expired requests using:

```typescript
ActionRequestRepository.findExpired();
```

The repository filters:

```typescript
status: ActionRequestStatus.PENDING
```

and:

```typescript
deadline: {
  lte: new Date()
}
```

The scheduler then iterates through the results and invokes:

```typescript
ActionRequestService.expire(
  actionRequest.id
);
```

### 9.4 Failure handling

Each request is processed inside its own `try/catch`.

A failure for one request is logged with its Action Request ID.

The loop continues to the next request.

The entire lookup operation also has a separate `try/catch`.

This prevents one failed expiration from stopping the processing of all remaining requests.

## 10. Expiration Processing Details

The expiration service runs its own Prisma transaction.

The sequence is:

```text
Find Action Request
        |
        v
Check request status
        |
        v
Is status PENDING?
        |
   +----+----+
   |         |
   No        Yes
   |         |
   v         v
Return    Check deadline
unchanged     |
              v
       Deadline passed?
              |
              v
       Mark request EXPIRED
              |
              v
       Expire pending participants
              |
              v
       Retrieve updated request
              |
              v
            Return
```

Participants who already responded retain their `RESPONDED` status.

Only pending participants are changed to `EXPIRED`.

## 11. Important Expiration Notification Gap

The Event publisher contains:

```typescript
publishActionRequestExpired()
```

The Event Processor contains:

```typescript
ACTION_REQUEST_EXPIRED
```

The Notification Factory contains:

```typescript
actionRequestExpired()
```

The Recipient Resolver contains:

```typescript
resolveActionRequestExpired()
```

However, the actual expiration scheduler only calls:

```typescript
ActionRequestService.expire()
```

The expiration service does not call:

```typescript
ActionRequestPublisher
  .publishActionRequestExpired();
```

Therefore, the current expiration path updates the database but does not enqueue the expiration notification.

The infrastructure for expiration notifications exists, but the business operation is not connected to it.

This is a real integration gap, not merely a missing UI feature.

## 12. Action Request Redis Cache

File:

```text
src/modules/action-request/cache/action-request.cache.ts
```

The file is empty.

There is no implemented Action Request-specific cache layer.

The following operations are not implemented in this cache file:

- Cache Action Request details.
- Cache participant decisions.
- Cache pending Action Requests.
- Invalidate cached Action Request details.
- Invalidate participant decision data.
- Invalidate on completion.
- Invalidate on expiration.

The Action Request service uses PostgreSQL through Prisma for its request and participant operations.

### Important distinction

Redis is used by the BullMQ event queue.

That does not mean Action Request data itself is cached in Redis.

Queue infrastructure and application caching are separate responsibilities.

## 13. Event Reliability and Consistency Findings

### Finding 1 — Queue retries are configured

BullMQ is configured for three attempts with exponential backoff beginning at one second.

This helps recover from transient worker failures.

### Finding 2 — Queue deduplication is bounded

The event job utility derives deterministic IDs for Action Request event types.

However, the deduplication protection is limited by job retention and is not a durable business-level idempotency guarantee.

### Finding 3 — Event publishing happens after database commits

Action Request creation and response events are published after their respective database transactions.

If publishing fails, the database operation remains committed.

The application can therefore have a successfully created or updated Action Request without a corresponding queued notification.

### Finding 4 — Notification context is loaded at processing time

The worker resolves the Action Request and its related project/agreement context when processing the job.

This avoids carrying the entire domain object in the queue payload.

However, if the required domain context is missing by the time the worker runs, the resolver returns `null` and no notification is created.

### Finding 5 — Expiration event is not published

The publisher and factory exist, but the scheduler does not invoke them.

### Finding 6 — No Action Request-specific cache invalidation exists

The cache file is empty.

The Negotiation Continuation service invalidates Negotiation, Milestone, Execution Plan and Project caches, but this is not an Action Request cache strategy.

### Finding 7 — Scheduler overlap protection is process-local

The `running` flag prevents overlapping cycles within one scheduler instance.

It does not provide distributed locking across multiple backend instances.

If multiple application instances run the scheduler, each can independently process expired requests.

The service's status checks and conditional updates reduce some duplicate-processing risks, but they do not replace a distributed scheduler lock or a single dedicated scheduler deployment.

## 14. Implementation Matrix

| Capability | Status |
|---|---|
| Redis connection for BullMQ | Implemented |
| Event queue | Implemented |
| Three-attempt retry configuration | Implemented |
| Exponential backoff | Implemented |
| Completed job retention | Implemented |
| Deterministic event job IDs | Implemented |
| Event worker | Implemented |
| Worker concurrency | 5 |
| Action Request event publisher | Implemented |
| Action Request event processor cases | Implemented |
| Recipient resolution | Implemented |
| Client notification Event creation | Implemented |
| Professional notification Event creation | Implemented |
| Action Request expiration scheduler | Implemented |
| Per-request expiration failure handling | Implemented |
| Action Request-specific Redis cache | Not implemented |
| Durable business-level event outbox | Not implemented |
| Expiration event publishing from scheduler | Not implemented |
| Distributed scheduler lock | Not implemented in inspected scheduler |
| Email delivery through Action Request factory | Not established |

## 15. Recommended Improvements

These are recommendations, not current implementation claims.

### Priority 1 — Connect expiration publishing

After a successful expiration transaction, publish:

```typescript
ActionRequestPublisher
  .publishActionRequestExpired({
    actionRequestId,
    createdById,
  });
```

The actor policy must be defined because expiration is system-triggered rather than user-triggered.

Do not invent a participant as the actor.

### Priority 2 — Make event delivery reliable

Consider a transactional outbox.

The database transaction should persist both:

- The Action Request state change.
- An outbox event.

A separate worker can publish the event and mark the outbox record as processed.

This avoids losing events when the application commits database changes but fails to enqueue the job.

### Priority 3 — Add durable idempotency

The current BullMQ job ID is a useful queue-level safeguard.

For stronger guarantees, add a durable event identity or unique business-event constraint to prevent duplicate Event records across retries and replay windows.

### Priority 4 — Define scheduler deployment policy

For multi-instance production deployment, use:

- A dedicated scheduler process, or
- A distributed lock.

The current process-local `running` flag is insufficient to coordinate multiple instances.

### Priority 5 — Add Action Request read caching only when justified

The current module has no read API and no cache implementation.

Do not add Redis caching merely to populate an empty cache file. First define the read endpoints and access patterns, then implement caching with authorization checks and explicit invalidation.

## 16. Phase 7 Conclusion

The Action Request module uses Redis primarily through BullMQ for asynchronous event processing.

The event infrastructure supports creation, response and expiration notifications. Recipient resolution uses actual Action Request participants and their agreement roles.

The Execution scheduler also runs Action Request expiration every hour after an immediate startup run.

However, three important gaps remain:

1. Expiration updates the database but does not publish the supported expiration event.
2. Action Request-specific Redis caching is absent.
3. Queue-level retries and deduplication do not provide transactional event delivery or durable business-level idempotency.

The next phase documents what the frontend must display, which API operations it can call and which workflows must not be exposed as implemented.

############################################################################################################

# Action Request Module — Phase 8: Frontend Integration Requirements and UI Workflow

## 1. Frontend Integration Overview

The Action Request module currently exposes one public HTTP operation:

```http
POST /api/v1/action-requests/:actionRequestId/respond
```

The frontend must integrate this operation into the Negotiation Continuation workflow.

The Action Request is created internally when a professional accepts a Negotiation. The frontend does not create it directly.

The frontend's primary responsibilities are:

- Display the pending Action Request to its participants.
- Show the deadline.
- Display the two possible decisions.
- Submit the authenticated participant's decision.
- Prevent duplicate submissions.
- Display the updated request state.
- Refresh the relevant Negotiation, Milestone and Project data.
- Handle expiration and notification states.

## 2. Where Action Request Appears in the Frontend

The Action Request belongs within the project execution workflow.

Recommended placement:

```text
Workspace
   |
   v
Project
   |
   v
Project Execution
   |
   v
Milestones
   |
   v
Negotiation
   |
   v
Action Request
   |
   v
Participant Decision
```

It should not be treated as an independent marketplace feature or a separate project creation workflow.

The Action Request is a continuation decision associated with an existing Negotiation.

## 3. User Roles and Permissions

The current Negotiation integration creates exactly two participants:

1. Client.
2. Professional assigned to the milestone.

Both participants must be able to view the request and submit their own decision.

### Role behavior

| Operation | Client | Professional |
|---|---|---|
| View Action Request | Yes, if participant | Yes, if participant |
| View deadline | Yes | Yes |
| Submit CONTINUE | Yes | Yes |
| Submit TERMINATE | Yes | Yes |
| Submit another response | No | No |
| View own decision | Yes | Yes |
| View other participant's decision | Backend response includes participant decisions | Backend response includes participant decisions |

The backend does not expose a separate role-specific decision endpoint.

Both participants use the same endpoint. Authorization is determined by the authenticated user's participant record.

**Security requirement:** Do not rely only on frontend role checks. The backend participant validation is authoritative.

## 4. Action Request Creation Flow

The frontend does not call an Action Request creation endpoint.

The creation happens as part of:

```http
POST /api/v1/negotiations/:negotiationId/accept
```

Use the actual Negotiation route registered by the backend when implementing the frontend call.

After successful acceptance, the backend creates:

- The accepted Negotiation.
- The Action Request.
- The two participant records.
- The corresponding execution audit.

The frontend should consume the returned Negotiation/Action Request data if it is present in the response.

If the response does not contain the Action Request details, the frontend needs a supported read operation from the backend. The current Action Request router does not expose one.

### Important limitation

Do not invent a GET Action Request endpoint in the frontend.

The backend currently has an internal `findById()` method, but no public route that exposes it.

## 5. Action Request UI States

The frontend should represent the request lifecycle explicitly.

### 5.1 PENDING

The request is waiting for one or both participant decisions.

Display:

- Request status.
- Project name.
- Milestone context.
- Deadline.
- Participant names, where available.
- Participant response status.
- Decision buttons for the authenticated participant if they have not responded.

### 5.2 COMPLETED

Both participants have responded.

Display:

- Completed status.
- Both participant decisions.
- Final Negotiation outcome when the domain state confirms it.
- Updated milestone or project state.

Do not infer the final domain outcome solely from `COMPLETED`.

A completed Action Request can still have an unapplied Negotiation outcome if post-commit processing fails.

### 5.3 EXPIRED

The deadline has passed and expiration processing has updated the request.

Display:

- Expired status.
- Deadline.
- Previously submitted participant decisions.
- A clear indication that further responses are unavailable.

The backend rejects a response after the deadline, even if the scheduled expiration operation has not yet updated the request status.

Therefore, the frontend must handle both:

- `status = EXPIRED`.
- A deadline-related response rejection while the stored status is still `PENDING`.

### 5.4 CANCELLED

The schema supports `CANCELLED`, but no cancellation workflow is implemented in the inspected Action Request service or router.

Do not expose cancellation controls as an available operation.

## 6. Decision Submission UI

The frontend supports two decision actions.

### Option A — Continue

```json
{
  "decision": "CONTINUE"
}
```

Meaning:

The participant agrees to continue the engagement under the accepted Negotiation settlement.

### Option B — Terminate

```json
{
  "decision": "TERMINATE"
}
```

Meaning:

The participant chooses termination.

### Recommended confirmation behavior

Before submitting `TERMINATE`, show a confirmation dialog explaining that one termination decision is sufficient to terminate the project through the current Negotiation Continuation logic.

This is important because the user may otherwise assume both participants must agree to terminate.

For `CONTINUE`, a confirmation can also be used to communicate that both participants must choose continuation before the milestone resumes.

## 7. API Integration

### Endpoint

```http
POST /api/v1/action-requests/:actionRequestId/respond
```

### Headers

```http
Authorization: Bearer <access_token>
Content-Type: application/json
```

### Request

```json
{
  "decision": "CONTINUE"
}
```

### Example Axios integration

```typescript
export type ActionDecision =
  | "CONTINUE"
  | "TERMINATE";

export interface RespondActionRequestPayload {
  decision: ActionDecision;
}

export const respondToActionRequest = async (
  actionRequestId: string,
  payload: RespondActionRequestPayload
) => {
  const response = await api.post(
    `/action-requests/${actionRequestId}/respond`,
    payload
  );

  return response.data;
};
```

Use the existing configured Axios instance so that authentication and common error handling remain consistent with the rest of the application.

### Successful response

HTTP status:

```http
200 OK
```

Response envelope:

```typescript
{
  success: true;
  message: string;
  data: ActionRequestResponse;
}
```

The response contains the updated Action Request.

The request may still be `PENDING` if the other participant has not responded.

## 8. Suggested Frontend Types

The frontend types should match the backend enums.

```typescript
export type ActionRequestType =
  | "NEGOTIATION_CONTINUATION"
  | "DISPUTE_CONTINUATION";

export type ActionRequestStatus =
  | "PENDING"
  | "COMPLETED"
  | "EXPIRED"
  | "CANCELLED";

export type ActionParticipantStatus =
  | "PENDING"
  | "RESPONDED"
  | "EXPIRED";

export type ActionDecision =
  | "CONTINUE"
  | "TERMINATE";

export interface ActionRequestParticipant {
  id: string;
  userId: string;
  decision: ActionDecision | null;
  status: ActionParticipantStatus;
  respondedAt: string | null;
  createdAt: string;
}

export interface ActionRequest {
  id: string;
  type: ActionRequestType;
  status: ActionRequestStatus;
  deadline: string;
  completedAt: string | null;
  negotiationId: string | null;
  disputeResultId: string | null;
  createdAt: string;
  updatedAt: string;
  participants: ActionRequestParticipant[];
}

export interface RespondActionRequestResponse {
  success: boolean;
  message: string;
  data: ActionRequest;
}
```

These are frontend contract types based on the backend interfaces and Prisma fields. The backend currently returns its Prisma result directly, so verify the actual serialized response before treating this interface as a guaranteed public contract.

## 9. Participant-Specific UI Logic

The frontend can identify the authenticated participant using:

```typescript
const currentParticipant =
  actionRequest.participants.find(
    (participant) =>
      participant.userId === currentUser.id
  );
```

### Determine whether the user can respond

```typescript
const canRespond =
  actionRequest.status === "PENDING" &&
  currentParticipant?.status === "PENDING" &&
  new Date(actionRequest.deadline).getTime() >
    Date.now();
```

The backend remains authoritative. This condition only controls the UI.

### Determine whether the participant already responded

```typescript
const hasResponded =
  currentParticipant?.status === "RESPONDED";
```

If true:

- Hide or disable decision buttons.
- Display the submitted decision.
- Display the response timestamp.

### Determine whether the other participant responded

```typescript
const otherParticipants =
  actionRequest.participants.filter(
    (participant) =>
      participant.userId !== currentUser.id
  );
```

Display their response state without allowing the current user to submit on their behalf.

## 10. Recommended UI Structure

### Action Request Card

```text
------------------------------------------------
ACTION REQUIRED

Project: Project Name
Milestone: Milestone 03

Negotiation Continuation

Deadline: 01 December 2026, 10:00 AM

Participants
------------------------------------------------
Client
Status: Responded
Decision: CONTINUE

Professional
Status: Pending
Decision: Awaiting response
------------------------------------------------

[ Continue ]        [ Terminate ]

------------------------------------------------
```

After the current user submits:

```text
------------------------------------------------
RESPONSE SUBMITTED

Your decision: CONTINUE

Waiting for the other participant.

Request Status: PENDING
------------------------------------------------
```

After both respond:

```text
------------------------------------------------
ACTION REQUEST COMPLETED

Client: CONTINUE
Professional: CONTINUE

Negotiation continuation is being processed.
------------------------------------------------
```

Only display the final execution outcome after the refreshed domain data confirms it.

## 11. React Query Integration

The project already uses TanStack Query.

Recommended mutation:

```typescript
export const useRespondToActionRequest = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      actionRequestId,
      decision,
    }: {
      actionRequestId: string;
      decision: ActionDecision;
    }) =>
      respondToActionRequest(
        actionRequestId,
        { decision }
      ),

    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["negotiations"],
        }),

        queryClient.invalidateQueries({
          queryKey: ["milestones"],
        }),

        queryClient.invalidateQueries({
          queryKey: ["projects"],
        }),

        queryClient.invalidateQueries({
          queryKey: ["execution"],
        }),
      ]);
    },
  });
};
```

Adapt the query keys to the actual keys used by the frontend.

### Important limitation

The current Action Request backend does not expose a GET endpoint for independently refreshing an Action Request.

Therefore, the frontend must obtain the latest request through an existing supported response or domain endpoint.

Do not create a frontend query that calls a nonexistent endpoint.

### Cache invalidation

After a successful decision, refresh:

- Negotiation details.
- Milestone details.
- Project details.
- Execution data.

This is necessary because a completed request can change the milestone or project state.

## 12. Loading and Error States

The frontend must handle the following states.

| State | UI behavior |
|---|---|
| Initial loading | Show loading indicator |
| Mutation pending | Disable both decision buttons |
| Successful first response | Show waiting-for-other-participant state |
| Successful second response | Refresh domain state and show processing/completion |
| Already responded | Show existing decision; prevent another submission |
| Request expired | Disable decisions and show expired state |
| Request not found | Show unavailable request state |
| Not a participant | Show access denied |
| Invalid decision | Show validation error |
| Conflict | Refresh the latest request/domain state |
| Network failure | Show retry option without assuming the decision was saved |
| Event publishing failure | Refresh domain state before allowing another attempt |
| Continuation failure | Do not assume the milestone or project transition succeeded |

### Important reliability behavior

A server error does not always mean the participant decision was not saved.

The backend commits the response before publishing the event and applying Negotiation Continuation.

If either post-commit operation fails, the frontend may receive an error even though the decision is persisted.

Therefore:

1. Do not immediately resubmit the same decision.
2. Refresh the latest supported domain data.
3. Check whether the participant has already responded.
4. Display the persisted decision if available.
5. Do not claim the Negotiation outcome succeeded until the domain state confirms it.

## 13. Notification Integration

The backend Event module supports:

```typescript
ACTION_REQUEST_CREATED
ACTION_REQUEST_RESPONDED
ACTION_REQUEST_EXPIRED
```

The frontend should integrate these event types into the existing notification system.

### Created notification

Purpose:

Inform the participants that an Action Request has been created.

Recommended navigation:

```text
Notification
    |
    v
Project
    |
    v
Relevant Milestone
    |
    v
Action Request
```

### Responded notification

Purpose:

Inform participants that a decision has been submitted.

The frontend should refresh the relevant Action Request and domain state.

### Expired notification

Purpose:

Inform participants that the request has expired.

**Backend limitation:** The expiration notification factory exists, but the expiration scheduler does not currently publish the expiration event.

Do not rely on this notification as the only way to discover expiration.

## 14. Dispute Continuation UI

The backend defines:

```typescript
DISPUTE_CONTINUATION
```

However, the dispute continuation service is empty and the Dispute module does not create Action Requests.

Therefore, the frontend must not expose a functioning Dispute Continuation decision workflow yet.

Do not create:

- Dispute continuation decision buttons.
- Dispute-specific Action Request submission flows.
- Dispute continuation completion screens.
- Dispute continuation outcome screens.

These should be implemented only after the backend dispute continuation lifecycle exists.

## 15. Important Frontend Restrictions

The frontend must not:

1. Create Action Requests directly through an invented endpoint.
2. Allow users to submit decisions for other participants.
3. Allow repeated decisions.
4. Assume one `CONTINUE` decision resumes the milestone.
5. Assume one `TERMINATE` decision requires the other participant's approval.
6. Assume `COMPLETED` means the domain outcome was successfully applied.
7. Expose cancellation controls.
8. Expose a functioning Dispute Continuation workflow.
9. Assume expiration notifications are reliably delivered.
10. Treat frontend authorization checks as a replacement for backend authorization.

## 16. Frontend Integration Checklist

### API integration

- [ ] Integrate `POST /api/v1/action-requests/:actionRequestId/respond`.
- [ ] Use the authenticated Axios instance.
- [ ] Add Action Request TypeScript interfaces.
- [ ] Add decision mutation.
- [ ] Handle successful and failed responses.

### UI implementation

- [ ] Display Action Request details.
- [ ] Display deadline.
- [ ] Display participant response status.
- [ ] Display the current user's decision.
- [ ] Display the other participant's decision when returned.
- [ ] Add CONTINUE action.
- [ ] Add TERMINATE confirmation.
- [ ] Disable decisions after submission.
- [ ] Display PENDING state.
- [ ] Display COMPLETED state.
- [ ] Display EXPIRED state.

### State synchronization

- [ ] Refresh Negotiation details.
- [ ] Refresh Milestone details.
- [ ] Refresh Project details.
- [ ] Refresh Execution data.
- [ ] Handle post-commit API errors without duplicate submissions.
- [ ] Integrate Action Request notification event types.

### Scope restrictions

- [ ] Do not implement direct creation through an invented API.
- [ ] Do not implement unsupported retrieval or listing APIs.
- [ ] Do not expose cancellation.
- [ ] Do not expose Dispute Continuation until backend implementation exists.

## 17. Phase 8 Conclusion

The frontend's current Action Request integration scope is limited to the Negotiation Continuation workflow.

The frontend must display the request, collect one decision from the authenticated participant and reflect the resulting request and domain state.

The biggest backend limitation for frontend integration is the absence of a public Action Request retrieval endpoint. The frontend must currently rely on Action Request data returned through existing workflows or supported domain responses.

The frontend must also account for post-commit failures: a decision may be saved even when the API returns an error because event publishing or Negotiation Continuation failed.

The next phase documents testing requirements, edge cases, concurrency risks and production readiness.

###########################################################################################################

# Action Request Module — Phase 9: Testing Strategy, Edge Cases and Production Readiness

## 1. Testing Overview

The uploaded backend contains tests covering parts of the Action Request workflow.

However, it does not contain a dedicated Action Request service test suite covering the complete lifecycle.

The existing tests primarily cover:

- Negotiation Continuation decision interpretation.
- Negotiation-to-Action Request integration.
- Event Processor routing.
- General event job deduplication.

There are no dedicated tests for the complete Action Request creation, response, completion and expiration workflows.

**Important:** This phase evaluates the tests present in the uploaded source. It does not claim that the test suite was executed or that the application passed runtime tests.

## 2. Existing Test Infrastructure

The backend uses Node.js built-in testing:

```json
{
  "scripts": {
    "test": "tsx --test tests/**/*.test.ts"
  }
}
```

Relevant dependencies:

- `tsx`
- Node.js `node:test`
- Node.js `assert/strict`

The project uses source-level inspection in some tests through:

```typescript
readFileSync()
```

This verifies that expected implementation patterns exist in source files. It does not execute the complete business workflow.

## 3. Existing Action Request Test Coverage

### 3.1 Negotiation Workflow Tests

File:

```text
tests/negotiation-workflow.test.ts
```

The file imports:

```typescript
import {
  interpretNegotiationContinuation,
} from "../src/modules/action-request/utils/negotiation-continuation.js";
```

It contains the following relevant tests.

#### Test 1 — Continuation decision interpretation

Test name:

```text
continuation requires unanimous CONTINUE; any TERMINATE ends engagement
```

It verifies:

| Client | Professional | Expected outcome |
|---|---|---|
| CONTINUE | CONTINUE | Continue |
| TERMINATE | CONTINUE | Terminate |
| CONTINUE | null | Neither outcome |

This is a genuine unit test of the decision interpretation utility.

It verifies the central Negotiation Continuation rule.

#### Test 2 — Action Request creation integration

Test name:

```text
create endpoint parses DTO and never trusts body identity
```

It verifies that the Negotiation controller:

- Parses the Negotiation DTO.
- Uses the authenticated user's ID.
- Does not trust `req.body.userId`.
- Contains the Action Request creation event publishing call.

This is a source-inspection test of Negotiation integration.

It does not execute Action Request creation against PostgreSQL.

#### Test 3 — Completed Action Request delegates domain interpretation

Test name:

```text
completed action request delegates domain interpretation
```

It reads:

```text
src/modules/action-request/controllers/action-request.controller.ts
```

and:

```text
src/modules/action-request/services/negotiation-continuation.service.ts
```

It checks for:

- `NegotiationContinuationService`.
- `MUTUALLY_TERMINATED`.
- `MilestoneStatus.IN_PROGRESS`.
- `ExecutionAuditAction.NEGOTIATION_CONTINUED`.

This confirms the expected source-level integration.

It does not prove that the database transitions or execution audit work correctly at runtime.

### 3.2 Event Module Tests

File:

```text
tests/events-module.test.ts
```

#### Test 4 — Event Processor routes Action Request jobs

Test name:

```text
processor routes negotiation, dispute, action request and execution jobs
```

The test replaces the static method:

```typescript
ActionRequestNotificationFactory
  .actionRequestResponded
```

with a test function.

It then submits:

```typescript
NotificationJobType.ACTION_REQUEST_RESPONDED
```

to:

```typescript
EventProcessor.process()
```

It verifies that the expected factory method is called.

This tests Event Processor routing, not the complete Action Request notification delivery workflow.

#### Test 5 — Event job deterministic IDs

Test name:

```text
one-shot event jobs have deterministic ids for replayed retries
```

This test verifies that identical job payloads produce the same deterministic job ID.

However, the test uses:

```typescript
NotificationJobType.SUBMISSION_CREATED
```

It does not directly test Action Request event deduplication.

The deduplication implementation includes Action Request event types, but this particular test does not exercise them.

## 4. Existing Coverage Matrix

| Component | Existing coverage | Coverage quality |
|---|---|---|
| Negotiation Continuation utility | Tested | Unit test |
| Negotiation Action Request creation integration | Tested | Source inspection |
| Controller invokes Negotiation Continuation | Tested | Source inspection |
| Event Processor Action Request response routing | Tested | Factory method stub |
| Generic event job deduplication | Tested | Unit test, but not Action Request-specific |
| Action Request creation service | No dedicated test | Missing |
| Participant creation | No dedicated test | Missing |
| Action Request response service | No dedicated test | Missing |
| Participant authorization | No dedicated test | Missing |
| Duplicate response prevention | No dedicated test | Missing |
| Automatic completion | No dedicated test | Missing |
| Expiration service | No dedicated test | Missing |
| Expiration scheduler integration | No dedicated Action Request test | Missing |
| Action Request notification factory | No dedicated test | Missing |
| Action Request recipient resolver | No dedicated test | Missing |
| Dispute Continuation | Not implemented | Not testable as a completed workflow |

## 5. Required Unit Tests

The first testing layer should cover pure business logic and individual service rules.

### 5.1 Negotiation Continuation utility

Existing tests cover some cases, but expand them.

| Test case | Expected result |
|---|---|
| Two CONTINUE decisions | `shouldContinue = true` |
| One TERMINATE, one CONTINUE | `shouldTerminate = true` |
| Two TERMINATE decisions | `shouldTerminate = true` |
| One CONTINUE and one null | Both false |
| Two null decisions | Both false |
| Only one participant | Both false |
| More than two participants | Must not continue |
| Missing participant decision | Must not continue |

The utility must not resume a milestone unless exactly two CONTINUE decisions are present.

### 5.2 Action Request creation service

Test:

```typescript
ActionRequestService.create()
```

Required cases:

| Scenario | Expected result |
|---|---|
| Two distinct participants | Creation succeeds |
| Missing first participant | Reject |
| Missing second participant | Reject |
| Duplicate participant IDs | Reject |
| Deadline in the past | Reject |
| Deadline equal to current time | Reject |
| Future deadline | Accept |
| Negotiation type without negotiationId | Reject |
| Negotiation type with disputeResultId | Reject |
| Dispute type without disputeResultId | Reject |
| Dispute type with negotiationId | Reject |
| Correct Negotiation association | Accept |
| Correct Dispute association | Accept |

Also verify that request and participant records are created using the supplied transaction.

### 5.3 Action Request response service

Test:

```typescript
ActionRequestService.respond()
```

Required cases:

| Scenario | Expected result |
|---|---|
| Existing PENDING request | Continue validation |
| Missing request | Reject |
| COMPLETED request | Reject |
| EXPIRED request | Reject |
| CANCELLED request | Reject |
| Deadline passed | Reject |
| Deadline equal to current time | Reject |
| Non-participant user | Reject |
| Participant already responded | Conflict |
| Valid CONTINUE decision | Participant updated |
| Valid TERMINATE decision | Participant updated |
| First participant responds | Request remains PENDING |
| Second participant responds | Request becomes COMPLETED |
| Both decisions differ | Request still becomes COMPLETED |

### 5.4 Expiration service

Test:

```typescript
ActionRequestService.expire()
```

Required cases:

| Scenario | Expected result |
|---|---|
| Request does not exist | Reject |
| Request is not pending | Return unchanged |
| Deadline is in future | Reject |
| Deadline equals current time | Expire |
| Deadline is in past | Expire |
| Pending participants exist | Mark them EXPIRED |
| Already responded participant exists | Preserve RESPONDED |
| All participants already responded | Request remains unchanged if already COMPLETED |
| Repeated expiration | Return unchanged after first successful expiration |

## 6. Required Integration Tests

Unit tests are not enough. The Action Request lifecycle depends on PostgreSQL transactions and multiple repositories.

Integration tests should use a test database and verify actual persisted state.

### 6.1 Creation integration

Test the complete creation operation:

```text
Begin transaction
       |
       v
Create Action Request
       |
       v
Create two participants
       |
       v
Read created request
       |
       v
Verify database state
```

Verify:

- One Action Request exists.
- Exactly two participant records exist.
- Both participant statuses are `PENDING`.
- Both decisions are null.
- Request status is `PENDING`.
- The domain association is correct.

### 6.2 First participant response

Verify:

- Participant decision is persisted.
- Participant status becomes `RESPONDED`.
- `respondedAt` is populated.
- Other participant remains `PENDING`.
- Request remains `PENDING`.
- `completedAt` remains null.

### 6.3 Second participant response

Verify:

- Both participants are `RESPONDED`.
- Both decisions are persisted.
- Request status becomes `COMPLETED`.
- `completedAt` is populated.

### 6.4 Negotiation continuation integration

Test both outcomes.

**Outcome A — Both CONTINUE**

Verify:

- Action Request becomes `COMPLETED`.
- Milestone changes from `NEGOTIATION` to `IN_PROGRESS`.
- `updatedById` is populated with the selected actor.
- Execution audit is created.
- Audit metadata contains both decisions.
- Related caches are invalidated.

**Outcome B — At least one TERMINATE**

Verify:

- Action Request becomes `COMPLETED`.
- Active project changes to `MUTUALLY_TERMINATED`.
- Execution audit is created.
- Audit metadata records `TERMINATED`.
- Related caches are invalidated.

## 7. Concurrency and Race Condition Tests

This is one of the most important missing areas.

The response service uses transactions and conditional participant updates, but the complete two-participant completion workflow needs concurrency testing.

### 7.1 Same participant submits twice

Scenario:

```text
Request is PENDING

Request A: Participant 1 submits CONTINUE
Request B: Participant 1 submits TERMINATE
```

Expected:

- Exactly one response succeeds.
- The other receives a conflict.
- The participant has one persisted decision.
- The decision cannot be overwritten.

The conditional `updateMany()` protects the participant row, but the actual concurrent behavior should be verified against PostgreSQL.

### 7.2 Both participants respond simultaneously

Scenario:

```text
Request is PENDING

Transaction A: Client responds
Transaction B: Professional responds
```

Potential risk:

Both transactions may read the participant records before the other transaction commits.

If each transaction sees the other participant as still pending, neither may execute the completion operation.

The database could then contain:

```text
Client       RESPONDED
Professional RESPONDED
Request      PENDING
```

This is a potential race under common transaction isolation behavior.

It must be tested rather than assumed to be safe.

**Required invariant:**

```text
If exactly two participants exist
and both are RESPONDED,
the Action Request must become COMPLETED.
```

A robust implementation may require stronger transaction isolation, locking the parent request, or another atomic completion mechanism.

### 7.3 Response and expiration run simultaneously

Scenario:

```text
Request deadline has passed

Transaction A: Participant submits response
Transaction B: Scheduler expires request
```

Expected:

- The request must not end up in an inconsistent state.
- An expired request must not accept a response.
- A response must not be accepted after expiration.
- Participant status and request status must agree.

The current service checks the deadline and status, but the interaction between concurrent transactions requires a real integration test.

### 7.4 Completion and expiration race

Test that the system cannot produce:

```text
Request status = COMPLETED
Participant status = EXPIRED
```

or:

```text
Request status = EXPIRED
Both participants = RESPONDED
```

unless the domain explicitly permits the resulting state.

The current implementation should be tested for these outcomes.

## 8. Failure and Recovery Tests

The Action Request controller performs operations after the response transaction commits.

That creates several failure scenarios.

### 8.1 Event publishing failure

Scenario:

```text
Participant response commits
          |
          v
Event publishing fails
          |
          v
Controller returns error
```

Verify:

- Participant response remains persisted.
- Retrying does not overwrite the original decision.
- Client can retrieve the latest persisted state through a supported backend operation.
- The system has a recovery mechanism for the missing event.

### 8.2 Negotiation Continuation failure

Scenario:

```text
Both participants respond
          |
          v
Action Request becomes COMPLETED
          |
          v
Negotiation Continuation fails
```

Verify:

- The completed request remains persisted.
- The milestone/project state is not incorrectly assumed to have changed.
- The failure is logged with the Action Request ID.
- A retry or reconciliation operation can safely apply the domain outcome.
- The outcome is not applied twice.

### 8.3 Audit creation failure

Scenario:

```text
Domain transition attempted
          |
          v
Execution audit creation fails
          |
          v
Transaction rolls back
```

Verify that the project or milestone update is rolled back with the failed audit creation because both operations are inside the same transaction.

### 8.4 Cache invalidation failure

Verify:

- Committed domain state remains correct.
- Invalidation failures are logged.
- Stale cache data does not remain indefinitely.
- Reconciliation or TTL behavior is defined.

## 9. Event and Notification Tests

The Event module already has a processor-routing test, but the Action Request-specific notification flow needs deeper coverage.

### 9.1 Creation notification

Verify:

- Action Request context is retrieved.
- Project and milestone are resolved.
- Client recipients are resolved.
- Professional recipients are resolved.
- Only Action Request participants are included.
- Correct event type is created.
- Correct resource type and resource ID are assigned.

### 9.2 Response notification

Verify:

- `ACTION_REQUEST_RESPONDED` is processed.
- Both participant audiences are resolved correctly.
- The responding actor is excluded where required by the resolver's policy.
- Event metadata contains the correct Action Request and project context.

### 9.3 Expiration notification

Verify:

- Expiration job is published.
- Event Processor routes it.
- Notification factory creates Event records.
- Both intended participant audiences receive records.

**Current gap:** The expiration scheduler does not publish the expiration event. This test should fail against the current implementation until that integration is added.

### 9.4 Missing context

Verify that the resolver safely handles:

- Missing Action Request.
- Missing Negotiation.
- Missing Dispute Result.
- Missing Project.
- Missing Milestone.
- Missing Agreement.
- Missing agreement participants.

The expected behavior should be explicit and observable through logs or metrics rather than silently losing notifications.

## 10. Scheduler Tests

The Action Request expiration scheduler runs through:

```text
src/modules/execution/jobs/execution.scheduler.ts
```

Test the following:

| Scenario | Expected behavior |
|---|---|
| Scheduler starts | Runs initial cycle |
| One-hour interval | Runs subsequent cycles |
| No expired requests | Completes without error |
| One expired request | Expires that request |
| Multiple expired requests | Processes each |
| One request fails | Continues processing remaining requests |
| Repository lookup fails | Logs scheduler-level failure |
| Cycle already running | Skips overlapping cycle |
| Scheduler stops | Clears interval |

Also test multiple scheduler instances if the production deployment uses multiple backend replicas.

The current `running` flag is process-local and does not coordinate separate application instances.

## 11. Security Tests

### 11.1 Non-participant response

A user who is not an Action Request participant must not submit a decision.

Expected:

```text
You are not a participant of this action request.
```

### 11.2 Cross-project access

Create an Action Request belonging to Project A.

Attempt to respond using an unrelated authenticated user associated with Project B.

Expected:

- Request is not modified.
- No participant decision is recorded.
- No successful response event is published.

### 11.3 Authenticated identity

Verify that:

- User identity comes from `req.user.id`.
- The request body cannot override the responding user.
- The route requires authentication.

### 11.4 Invalid decisions

Reject values such as:

```json
{
  "decision": "APPROVE"
}
```

```json
{
  "decision": "CANCEL"
}
```

```json
{
  "decision": null
}
```

The accepted values must remain:

```text
CONTINUE
TERMINATE
```

## 12. Production Readiness Findings

### Critical issues

| Priority | Finding | Impact |
|---|---|---|
| Critical | No dedicated service lifecycle tests | Core workflow lacks direct regression protection |
| Critical | Post-commit event publishing | Persisted decisions can exist without corresponding events |
| Critical | Post-commit domain continuation | Completed request can exist without applied outcome |
| Critical | Concurrent participant completion is unverified | Both responses may persist while request remains pending |
| High | No public Action Request retrieval API | Frontend cannot independently refresh request state |
| High | Expiration event is not connected to scheduler | Participants may not receive expiration notifications |
| High | No dedicated Dispute Continuation | Dispute request type is not an operational workflow |
| High | Plain errors for most business failures | API error semantics are inconsistent |
| Medium | Action Request mapper is empty | API response is coupled to Prisma result |
| Medium | Action Request cache file is empty | No dedicated caching layer |
| Medium | Scheduler lock is process-local | Multiple instances can run expiration processing |
| Medium | No dedicated cancellation workflow | CANCELLED is defined but not operational |

## 13. Recommended Test Implementation Order

Do not attempt to test every possible scenario in one large test file.

Implement in this order.

### Stage A — Pure unit tests

1. Decision interpretation.
2. Creation validation.
3. Request type and domain association validation.
4. Deadline validation.
5. Participant-count validation.

### Stage B — Service integration tests

1. Request creation.
2. Participant creation.
3. First response.
4. Second response.
5. Completion.
6. Duplicate response.
7. Unauthorized participant.
8. Expiration.

### Stage C — Concurrency tests

1. Same participant submits twice.
2. Both participants respond simultaneously.
3. Response races with expiration.
4. Completion races with expiration.

### Stage D — Domain integration tests

1. Both CONTINUE.
2. One TERMINATE.
3. Both TERMINATE.
4. Milestone state transition.
5. Project state transition.
6. Audit creation.
7. Cache invalidation.
8. Failure and retry behavior.

### Stage E — Infrastructure tests

1. Event publishing.
2. Event Processor routing.
3. Recipient resolution.
4. Notification creation.
5. Expiration event publishing.
6. Scheduler execution.
7. Multi-instance scheduler behavior.

## 14. Production Readiness Checklist

### Core lifecycle

- [ ] Creation validation covered by unit tests.
- [ ] Exactly two participants verified.
- [ ] Participant authorization tested.
- [ ] Duplicate response protection tested.
- [ ] Request completion tested.
- [ ] Expiration tested.
- [ ] Cancellation policy defined or status removed.

### Transactions and consistency

- [ ] Concurrent participant responses tested.
- [ ] Response-versus-expiration race tested.
- [ ] Completion invariant guaranteed.
- [ ] Domain continuation retry strategy implemented.
- [ ] Event delivery reliability improved.
- [ ] Audit and domain transitions verified atomically.

### API and frontend

- [ ] Public retrieval contract defined.
- [ ] Structured errors implemented.
- [ ] Stable response mapper implemented.
- [ ] Frontend integration tested end to end.
- [ ] Post-commit errors handled safely.

### Events and scheduling

- [ ] Expiration event connected to scheduler.
- [ ] Event recipient resolution tested.
- [ ] Duplicate Event creation prevented durably.
- [ ] Scheduler deployment strategy defined.
- [ ] Failure monitoring and retry behavior implemented.

### Domain completion

- [ ] Negotiation Continuation tested end to end.
- [ ] Dispute Continuation implemented before being exposed.
- [ ] Execution state transitions verified.
- [ ] Execution audit semantics reviewed.

## 15. Phase 9 Conclusion

The backend has useful foundational tests for Negotiation Continuation and Event Processor routing.

However, the core Action Request service is not directly covered by a dedicated lifecycle test suite.

The most important testing gap is concurrent completion: two participants can submit decisions at nearly the same time, and the current implementation needs a PostgreSQL integration test to prove that both responses reliably result in a `COMPLETED` request.

The second major gap is post-commit reliability. Event publishing and domain continuation can fail after the participant decision has already been committed.

**Current assessment:** The Action Request module has meaningful implementation, but it is not sufficiently verified for production use as a complete two-party decision workflow.

The final phase consolidates all findings into an implementation matrix, identifies the remaining critical gaps and establishes the recommended implementation order.

###########################################################################################################

# Action Request Module — Phase 10: Final Technical Audit, Implementation Matrix and Critical Gaps

## 1. Executive Summary

The Action Request module provides a shared mechanism for collecting decisions from two participants.

Its current primary integration is Negotiation Continuation.

The implemented workflow supports:

1. Creating an Action Request internally.
2. Associating two distinct participants.
3. Recording participant decisions.
4. Preventing duplicate participant responses.
5. Completing the request after both participants respond.
6. Expiring overdue requests.
7. Interpreting Negotiation Continuation decisions.
8. Updating milestone or project state.
9. Creating execution audit records.
10. Publishing Action Request events.
11. Creating in-app notification records through the Event module.

However, the implementation has important limitations:

- Dispute Continuation is incomplete.
- No public Action Request retrieval or listing API exists.
- Generic response persistence and domain outcome processing are separate transactions.
- Event publishing happens after database commits.
- Concurrent participant completion is not sufficiently verified.
- Expiration notifications are not connected to the expiration scheduler.
- The Action Request cache and mapper files are empty.
- Dedicated Action Request lifecycle tests are missing.

**Overall assessment: Functionally implemented for the main Negotiation Continuation workflow, but not production-ready as a complete, reliable Action Request system.**

---

## 2. Final Architecture

```text
                  NEGOTIATION MODULE
                         |
                         |
               Professional accepts
                   Negotiation
                         |
                         v
                ACTION REQUEST
                         |
             +-----------+-----------+
             |                       |
             v                       v
          CLIENT                PROFESSIONAL
             |                       |
             v                       v
          Decision                Decision
             |                       |
             +-----------+-----------+
                         |
                         v
                 REQUEST COMPLETED
                         |
                         v
             NEGOTIATION CONTINUATION
                         |
               +---------+---------+
               |                   |
               v                   v
            CONTINUE            TERMINATE
               |                   |
               v                   v
           MILESTONE             PROJECT
           IN_PROGRESS      MUTUALLY_TERMINATED
               |                   |
               +---------+---------+
                         |
                         v
                  EXECUTION AUDIT
                         |
                         v
                 CACHE INVALIDATION

                         |
                         v
                   EVENT MODULE
                         |
                         v
                    REDIS/BULLMQ
                         |
                         v
                    EVENT WORKER
                         |
                         v
               NOTIFICATION FACTORY
                         |
                         v
                  EVENT RECORDS
```

The Dispute Continuation path is not operational.

---

## 3. Final Implementation Matrix

### 3.1 Core Action Request functionality

| Feature | Status | Assessment |
|---|---|---|
| Action Request model | Implemented | Database model exists |
| Participant model | Implemented | Separate participant records |
| Request type enum | Implemented | Two types defined |
| Request lifecycle enum | Implemented | PENDING, COMPLETED, EXPIRED, CANCELLED |
| Participant lifecycle enum | Implemented | PENDING, RESPONDED, EXPIRED |
| Decision enum | Implemented | CONTINUE, TERMINATE |
| Generic request creation | Implemented | Service available |
| Exactly two distinct participants | Implemented | Application validation |
| Future deadline validation | Implemented | Creation service |
| Domain association validation | Implemented | Type-specific validation |
| Participant response | Implemented | Authenticated endpoint |
| Participant authorization | Implemented | User must belong to request |
| Duplicate response protection | Implemented | Conditional update |
| Automatic completion | Implemented | After two responses |
| Request expiration service | Implemented | Transactional update |
| Pending participant expiration | Implemented | Pending participants only |
| Cancellation workflow | Not implemented | Enum only |

### 3.2 Negotiation and Execution integration

| Feature | Status | Assessment |
|---|---|---|
| Create Action Request after Negotiation acceptance | Implemented | Same transaction |
| Resolve client participant | Implemented | From project creator |
| Resolve professional participant | Implemented | From agreement participant |
| Seven-day continuation deadline | Implemented | Configured constant |
| Negotiation Continuation decision utility | Implemented | Pure decision logic |
| Both CONTINUE | Implemented | Resume milestone |
| Any TERMINATE | Implemented | Terminate active project |
| Execution audit creation | Implemented | Both outcomes |
| Cache invalidation | Implemented | Domain caches |
| Domain outcome retry/reconciliation | Not established | Reliability gap |

### 3.3 Dispute integration

| Feature | Status | Assessment |
|---|---|---|
| DISPUTE_CONTINUATION enum | Implemented | Schema definition |
| DisputeResult relation | Implemented | Optional unique relation |
| Generic creation validation | Implemented | Association validation |
| Dispute Continuation service | Not implemented | Empty source file |
| Dispute creates Action Request | Not implemented | No integration |
| Dispute decision interpretation | Not implemented | Missing |
| Dispute outcome application | Not implemented | Missing |
| Dispute execution audit integration | Not implemented | Missing |

### 3.4 API and frontend support

| Feature | Status | Assessment |
|---|---|---|
| Respond endpoint | Implemented | POST |
| Authentication | Implemented | Required |
| Zod body validation | Implemented | In controller |
| Public creation endpoint | Not exposed | Internal service creation |
| Public retrieval endpoint | Not exposed | Internal `findById()` only |
| Public listing endpoint | Not exposed | Missing |
| Pending requests endpoint | Not exposed | Missing |
| Cancellation endpoint | Not exposed | Missing |
| Dedicated response mapper | Not implemented | Empty mapper file |
| Stable public API DTO | Not implemented | Raw Prisma result returned |

### 3.5 Events and infrastructure

| Feature | Status | Assessment |
|---|---|---|
| Action Request publisher | Implemented | Three event methods |
| Creation event | Implemented | Publisher and factory |
| Response event | Implemented | Publisher and factory |
| Expiration event factory | Implemented | Factory exists |
| Event Processor routing | Implemented | Three event cases |
| Recipient resolution | Implemented | Supports both domain contexts |
| In-app Event creation | Implemented | Event service |
| BullMQ queue | Implemented | Redis-backed |
| Queue retry configuration | Implemented | Three attempts |
| Deterministic job IDs | Implemented | Bounded deduplication |
| Expiration scheduler | Implemented | Hourly cycle |
| Expiration event publishing | Not integrated | Scheduler does not publish |
| Action Request-specific cache | Not implemented | Empty cache file |
| Transactional outbox | Not implemented | Reliability gap |

### 3.6 Testing

| Feature | Status |
|---|---|
| Negotiation decision utility tests | Present |
| Negotiation integration source checks | Present |
| Event Processor routing test | Present |
| Action Request creation service tests | Missing |
| Action Request response service tests | Missing |
| Duplicate response integration tests | Missing |
| Concurrent completion tests | Missing |
| Expiration service tests | Missing |
| Scheduler integration tests | Missing |
| Full Negotiation Continuation integration tests | Missing |
| Action Request notification factory tests | Missing |
| Dispute Continuation tests | Not applicable until implemented |

---

## 4. Critical Findings

The following findings should be addressed before treating this module as production-ready.

### CRITICAL 1 — Generic response and domain outcome are separate transactions

Current behavior:

```text
Participant submits decision
          |
          v
Action Request transaction commits
          |
          v
Event publishing
          |
          v
Negotiation Continuation
          |
          v
Execution transaction
```

The participant decision can be committed even when Negotiation Continuation fails.

Example:

1. Client submits CONTINUE.
2. Professional submits CONTINUE.
3. Action Request becomes COMPLETED.
4. Event publishing succeeds.
5. Milestone transition fails.

Result:

```text
Action Request = COMPLETED
Client decision = CONTINUE
Professional decision = CONTINUE
Milestone = NEGOTIATION
```

The system has recorded the decisions but has not applied their expected business outcome.

**Required improvement:**

Introduce a reliable domain-processing mechanism.

Options include:

- Transactional outbox.
- Persisted domain-processing state.
- Retryable continuation job.
- Reconciliation worker.

The implementation must guarantee that a completed request eventually has its intended domain outcome applied or is explicitly marked as failed for intervention.

### CRITICAL 2 — Event publishing can interrupt domain processing

The response controller publishes the response event before calling Negotiation Continuation.

If publishing fails:

- Participant response remains committed.
- The controller forwards an error.
- Negotiation Continuation is not executed.

This creates a direct dependency between notification queue availability and execution business logic.

**Required improvement:**

Separate notification delivery from mandatory domain processing.

A notification failure must not prevent a completed Negotiation from reaching its correct execution state.

### CRITICAL 3 — Concurrent completion needs verification

The response service reads participant states and then decides whether to complete the request.

Two different participants can submit their responses simultaneously.

Potential sequence:

```text
Transaction A                  Transaction B
     |                              |
Read both PENDING              Read both PENDING
     |                              |
Update Client                  Update Professional
     |                              |
Read participants              Read participants
     |                              |
See Professional PENDING       See Client PENDING
     |                              |
Do not complete                Do not complete
     |                              |
Commit                         Commit
```

Potential final state:

```text
Client       = RESPONDED
Professional = RESPONDED
Request      = PENDING
```

This is a race condition that must be tested against PostgreSQL.

**Required improvement:**

Guarantee the invariant:

```text
Exactly two participants exist
AND both participants are RESPONDED
THEN request status must be COMPLETED.
```

Possible solutions:

- Lock the parent Action Request row before processing responses.
- Use appropriate transaction isolation and retry handling.
- Implement an atomic completion mechanism.
- Add reconciliation for requests with two responded participants but PENDING status.

Do not assume the existing conditional participant update alone solves this race.

### CRITICAL 4 — Expiration event is not published

The publisher, processor and factory support:

```typescript
ACTION_REQUEST_EXPIRED
```

However, the expiration scheduler only calls:

```typescript
ActionRequestService.expire(
  actionRequest.id
);
```

The expiration service does not invoke the expiration publisher.

Result:

- Request status is updated.
- Pending participants are expired.
- Expiration Event is not queued through this workflow.

**Required improvement:**

Connect expiration processing to the event system after successful expiration.

Define a system-actor policy because expiration is initiated by the scheduler, not a participant.

### CRITICAL 5 — Dispute Continuation is incomplete

The backend defines:

```typescript
ActionRequestType.DISPUTE_CONTINUATION
```

It also defines the Dispute Result relation.

But:

```text
src/modules/action-request/services/dispute-continuation.service.ts
```

is empty.

The Dispute module does not create Action Requests or invoke the Dispute Continuation service.

**Required improvement:**

Implement the complete Dispute Continuation workflow before exposing it in the frontend.

Do not treat the enum or relation as a completed business capability.

---

## 5. High-Priority Findings

### HIGH 1 — No public Action Request retrieval API

The module contains:

```typescript
ActionRequestService.findById()
```

But the router exposes only:

```http
POST /:actionRequestId/respond
```

The frontend cannot independently retrieve an Action Request by ID through this module.

**Required improvement:**

Define a participant-authorized retrieval endpoint.

Suggested route:

```http
GET /api/v1/action-requests/:actionRequestId
```

Authorization must verify that the authenticated user is a participant or otherwise has explicitly permitted access.

Do not expose participant decisions to unrelated project users.

### HIGH 2 — Business errors are inconsistent

The service uses plain `Error` for most business validation failures.

Only duplicate-response conflicts use structured `AppError`.

**Required improvement:**

Use consistent application errors for:

- Request not found.
- Request not pending.
- Deadline expired.
- User not a participant.
- Duplicate response.
- Invalid domain association.
- Invalid participant configuration.

Define stable error codes and HTTP statuses.

### HIGH 3 — No durable event-delivery guarantee

The current workflow commits the database transaction and then enqueues an event.

If queue publishing fails, the database operation remains committed.

BullMQ retries help after a job has been successfully queued. They do not guarantee that a job is created after the database transaction commits.

**Required improvement:**

Use a transactional outbox for important business events.

### HIGH 4 — No operational reconciliation

There is no established recovery process for:

- Completed requests whose Negotiation outcome was not applied.
- Expired requests whose notification was not queued.
- Requests with both participants responded but status still PENDING.

**Required improvement:**

Create a reconciliation process that detects and repairs these inconsistent states safely.

---

## 6. Medium-Priority Findings

### MEDIUM 1 — Mapper is empty

File:

```text
src/modules/action-request/mappers/action-request.mapper.ts
```

The controller returns the Prisma result directly.

This couples the API response to repository query structure.

**Improvement:**

Implement a dedicated response mapper and stable DTO.

### MEDIUM 2 — Cache file is empty

File:

```text
src/modules/action-request/cache/action-request.cache.ts
```

There is no Action Request-specific caching.

This is not automatically a performance defect because the module currently has no public read/list endpoints.

Do not add caching before defining access patterns and authorization requirements.

### MEDIUM 3 — Cancellation status has no workflow

The schema defines:

```typescript
CANCELLED
```

but the service and router do not implement cancellation.

**Improvement:**

Either implement a formal cancellation policy and workflow or remove the unused status in a controlled schema migration.

Do not expose a cancellation UI before the backend behavior exists.

### MEDIUM 4 — Scheduler lock is process-local

The scheduler uses:

```typescript
private static running = false;
```

This prevents overlapping cycles inside one process.

It does not prevent multiple backend instances from running the same scheduler simultaneously.

**Improvement:**

Use a dedicated scheduler process or distributed lock if multiple backend instances run this scheduler.

### MEDIUM 5 — Audit action naming is ambiguous

The Negotiation Continuation service uses:

```typescript
NEGOTIATION_CONTINUED
```

for both the continued and terminated outcomes.

The metadata distinguishes:

```typescript
CONTINUED
```

and:

```typescript
TERMINATED
```

**Improvement:**

Review audit action semantics so that audit consumers can distinguish the event without relying exclusively on metadata.

### MEDIUM 6 — Project update affected-row count is not verified

The termination operation uses `updateMany()` with an ACTIVE project condition.

The service does not verify that exactly one project was updated before creating the audit.

**Improvement:**

Check the affected row count and handle a state conflict explicitly.

---

## 7. Recommended Implementation Roadmap

Do not start by adding more features. Stabilize the existing workflow first.

### Phase A — Stabilize generic Action Request processing

Priority: Critical

Tasks:

1. Replace plain business errors with structured application errors.
2. Verify request type and domain association validation.
3. Verify exactly two participants.
4. Guarantee that duplicate decisions cannot overwrite one another.
5. Fix concurrent participant completion.
6. Verify request and participant state consistency.
7. Define deadline boundary behavior.

Acceptance criteria:

- One participant cannot submit twice.
- Non-participants cannot respond.
- Both participants responding always completes the request.
- An expired request cannot accept a response.
- No inconsistent participant/request lifecycle states remain.

### Phase B — Add dedicated automated tests

Priority: Critical

Tasks:

1. Creation unit tests.
2. Response service tests.
3. Expiration service tests.
4. PostgreSQL integration tests.
5. Concurrent response tests.
6. Response-versus-expiration tests.
7. Negotiation Continuation integration tests.
8. Failure and recovery tests.

Acceptance criteria:

- All core lifecycle scenarios have automated regression coverage.
- Concurrency tests run against PostgreSQL.
- Tests verify persisted database state, not only source patterns.

### Phase C — Make domain processing reliable

Priority: Critical

Tasks:

1. Persist a domain-processing state or equivalent durable work record.
2. Decouple event publishing from domain processing.
3. Add retryable Negotiation Continuation processing.
4. Make continuation idempotent.
5. Add reconciliation for completed but unapplied requests.
6. Verify project and milestone affected-row counts.
7. Preserve execution audit consistency.

Acceptance criteria:

- A completed Action Request cannot silently remain unapplied.
- Retry does not duplicate domain transitions or audits.
- Notification queue failure does not block domain processing.

### Phase D — Complete event reliability

Priority: High

Tasks:

1. Introduce transactional outbox.
2. Connect expiration publishing.
3. Define system actor for expiration events.
4. Add durable event identity.
5. Test recipient resolution.
6. Test duplicate notification prevention.
7. Add queue and worker failure monitoring.

Acceptance criteria:

- Committed business operations have durable event records awaiting delivery.
- Failed jobs can be retried.
- Duplicate jobs do not create duplicate Event records.
- Expiration notifications are actually generated.

### Phase E — Complete API and frontend contract

Priority: High

Tasks:

1. Add participant-authorized GET by ID.
2. Define response DTO.
3. Implement `ActionRequestMapper`.
4. Define structured error responses.
5. Integrate frontend retrieval and response mutation.
6. Refresh Negotiation, Milestone and Project data.
7. Handle post-commit failures safely.

Acceptance criteria:

- Frontend can retrieve the request independently.
- Only authorized users can view participant decisions.
- Response structure is stable.
- Frontend does not rely on nonexistent endpoints.

### Phase F — Implement Dispute Continuation

Priority: High, after Dispute domain rules are finalized.

Tasks:

1. Define exactly when a Dispute Result creates an Action Request.
2. Define the two participants.
3. Define decision semantics.
4. Define what happens when both choose CONTINUE.
5. Define what happens when either chooses TERMINATE.
6. Define expiration behavior.
7. Implement `DisputeContinuationService`.
8. Connect the Dispute module to Action Request creation.
9. Connect completion processing to Dispute Continuation.
10. Add dispute-specific audits and cache invalidation.
11. Add tests for every outcome.

Acceptance criteria:

- Dispute Continuation is a complete operational workflow.
- The Dispute module owns its domain outcome.
- Generic Action Request code remains domain-agnostic.

### Phase G — Production hardening

Priority: Medium

Tasks:

1. Define scheduler deployment strategy.
2. Add distributed locking if required.
3. Review unused repository methods.
4. Resolve cancellation status policy.
5. Review audit action naming.
6. Add structured logging and metrics.
7. Add operational alerts for stuck requests.
8. Verify migration and rollback behavior.

Acceptance criteria:

- No silent stuck requests.
- Scheduler behavior is predictable across instances.
- Operational failures are observable.
- Database lifecycle invariants are documented and enforced.

---

## 8. Recommended Final Architecture

The target architecture should separate decision recording, domain outcome processing and notification delivery.

```text
                 PARTICIPANT RESPONSE
                         |
                         v
                ACTION REQUEST API
                         |
                         v
                  DATABASE TX
                         |
             +-----------+-----------+
             |                       |
             v                       v
      Update Participant      Persist Outbox Event
             |                       |
             v                       |
       Check Completion              |
             |                       |
             v                       |
       Mark COMPLETED                |
             |                       |
             +-----------+-----------+
                         |
                         v
                     COMMIT
                         |
              +----------+----------+
              |                     |
              v                     v
       DOMAIN PROCESSOR        EVENT WORKER
              |                     |
              v                     v
     Negotiation/Dispute       Notification Factory
       Continuation                  |
              |                     v
              v                 Event Records
      Apply Domain Outcome
              |
              v
       Create Execution Audit
              |
              v
       Invalidate Domain Cache
              |
              v
       Mark Processing Complete
```

The Action Request module should own:

- Participant decisions.
- Request lifecycle.
- Completion.
- Expiration.

The Negotiation and Dispute modules should own:

- Domain-specific decision interpretation.
- Domain state transitions.
- Domain audit semantics.

The Event module should own:

- Notification job processing.
- Recipient resolution.
- Event persistence.

This separation keeps the shared Action Request mechanism reusable without allowing it to become tightly coupled to every domain.

---

## 9. Final Production Readiness Assessment

| Area | Assessment |
|---|---|
| Database structure | Implemented |
| Generic creation logic | Implemented |
| Participant management | Implemented |
| Decision submission | Implemented |
| Duplicate response protection | Implemented, requires concurrency verification |
| Request completion | Implemented, requires concurrency hardening |
| Expiration service | Implemented |
| Expiration scheduler | Implemented |
| Negotiation integration | Implemented |
| Execution integration | Implemented |
| Event infrastructure | Implemented |
| Notification creation | Implemented |
| Expiration notification integration | Incomplete |
| Dispute integration | Incomplete |
| Public read APIs | Incomplete |
| Stable response mapping | Incomplete |
| Dedicated lifecycle tests | Incomplete |
| Post-commit recovery | Incomplete |
| Durable event delivery | Incomplete |
| Production observability | Requires further verification |

## 10. Final Verdict

The Action Request module is not merely a CRUD implementation.

It contains meaningful business logic:

- Two-party decision collection.
- Participant authorization.
- Deadline enforcement.
- Duplicate response protection.
- Automatic completion.
- Negotiation outcome interpretation.
- Execution state transitions.
- Audit creation.
- Asynchronous notification infrastructure.
- Scheduled expiration.

However, implementation does not equal production readiness.

The largest risks are the separation between decision persistence and domain outcome application, concurrent completion, missing durable event delivery and the incomplete Dispute Continuation workflow.

### What is actually complete?

The main Negotiation Continuation workflow is implemented at the source-code level.

### What is not complete?

The overall Action Request system is not complete as a reusable, reliable two-domain decision framework.

### What should be done next?

Do not start Dispute Continuation or add more frontend features yet.

First complete **Phase A: Stabilize generic Action Request processing**, followed by dedicated PostgreSQL integration and concurrency tests.

Only after those invariants are reliable should you extend the same mechanism to Dispute Continuation.

---

## 11. Documentation Completion

| Documentation phase | Status |
|---|---|
| Phase 1 — Overview and Architecture | Complete |
| Phase 2 — Business Rules and Lifecycle | Complete |
| Phase 3 — Database Models and Relationships | Complete |
| Phase 4 — API Routes and Contracts | Complete |
| Phase 5 — Controller, Service and Repository Flow | Complete |
| Phase 6 — Domain Integration | Complete |
| Phase 7 — Redis, Events and Expiration | Complete |
| Phase 8 — Frontend Integration Requirements | Complete |
| Phase 9 — Testing and Production Readiness | Complete |
| Phase 10 — Final Technical Audit | Complete |

**End of Action Request Module Documentation.**

## 12. Durable Recovery Addendum (supersedes post-commit gap notes)

Earlier sections correctly identified that a committed decision could be lost if the post-commit domain outcome or notification failed. The current implementation closes that engineering gap with an `ACTION_REQUEST_DOMAIN_OUTCOME` outbox row written inside the same decision transaction, plus an event outbox row for the response notification. The dispatcher applies `NegotiationContinuationService.applyCompletedRequest` idempotently after commit, with retries, stale-lock reclaim, and dead-letter state.

Generic Action Request semantics remain unchanged:

- exactly two distinct participants;
- only `CONTINUE` and `TERMINATE` decisions;
- both participants must decide before completion;
- any `TERMINATE` terminates;
- unanimous `CONTINUE` continues;
- `RESOLVED` is not introduced;
- Negotiation/Dispute interpretation remains domain-owned.

The respond endpoint is duplicate-safe: an already-recorded decision returns
HTTP 200 with `message: "Action request response was already recorded."` after
the controller reloads persisted state. `domainOutcomeApplied` and
`domainOutcomePending` are derived from the persisted `ExecutionAudit`
(`NEGOTIATION_CONTINUED` keyed by `actionRequestId`), never from an in-memory
outcome. HTTP respond does not apply domain work synchronously; the durable
outbox dispatcher owns that work and reports it through those fields. A public
`GET /action-requests/:id` is not implemented. Dispute reviewer eligibility,
result publication, and Dispute continuation semantics remain business-decision
blockers and were not invented.
