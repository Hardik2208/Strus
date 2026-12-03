# Dispute READ authorization follow-up

Date: 2026-11-29
Baseline: `.planning/remediation/SECURITY_REPORT.md` (line 98 records dispute read scope as `REQUIRES PRODUCT DECISION`).
Method: static evidence review only. No application code was changed; no database, deployment, or runtime HTTP verification was performed.

Status: `REQUIRES PRODUCT DECISION`

## 1. Current behavior and exact endpoints

The app mounts dispute routes at `${API_PREFIX}/disputes` (`strus-backend/src/app.ts:57`, `strus-backend/src/app.ts:71`); `API_PREFIX` defaults to `/api/v1` (`strus-backend/src/core/config/schema.ts:67-69`).

| Endpoint | Source | Current authorization flow |
|---|---|---|
| `GET /api/v1/disputes/:disputeId` | `strus-backend/src/modules/dispute/routes/dispute.routes.ts:27-31`; documented at `docs/API/dispute.md:1532-1538` | `authenticate` only; controller parses UUID, resolves owning project (`dispute.repository.ts:18-36`), returns `404` if absent, calls `ExecutionPermissionService.ensureExecutionAccess(projectId, req.user.id)`, then reads cache/service (`dispute.controller.ts:237-300`). |
| `GET /api/v1/disputes/milestones/:milestoneId` | `strus-backend/src/modules/dispute/routes/dispute.routes.ts:37-41`; documented at `docs/API/dispute.md:1616-1622` | `authenticate` only; controller parses UUID and bounded pagination, resolves project (`dispute.repository.ts:38-52`), returns `404` if absent, calls the same `ensureExecutionAccess`, then reads cache/service (`dispute.controller.ts:324-401`). |

There is no dispute-party, milestone-assignment, reviewer, or role-specific guard on either route. The documented contract is explicitly project-wide: "Both dispute retrieval endpoints require execution access" (`docs/API/dispute.md:917-941`), and "Authorized project member retrieves dispute — Allowed if execution-access policy permits" (`docs/API/dispute.md:4650-4659`). Creation is client-only by contrast (`dispute.controller.ts:90-120`).

`ensureExecutionAccess` is implemented through `getExecutionViewerScope` (`strus-backend/src/modules/execution/services/execution-permission.service.ts:111-195`):

1. `ProjectPermissionService.ensureProjectExists` verifies only that the project exists (`project-permission.service.ts:255-272`); it does **not** apply `ensureProjectAccess` (`project-permission.service.ts:43-99`).
2. The project client (`createdById === userId`) is allowed (`execution-permission.service.ts:125-133`).
3. A workspace `OWNER` or `ADMIN` member is allowed (`execution-permission.service.ts:135-154`; `execution-access.ts:3-10`).
4. Otherwise, any user with an `ACCEPTED` agreement participant row for the project is allowed (`execution-permission.service.ts:156-181`; `execution.repository.ts:459-474`). Assignment to the specific milestone is not checked.
5. Everyone else receives `403 Access denied` (`execution-permission.service.ts:165-171`). Missing project/dispute/milestone yields `404`; anonymous requests are stopped by `authenticate` (`dispute.routes.ts:27-41`; error contract at `docs/API/dispute.md:1605-1612`).

Critically, `getExecutionViewerScope` computes a viewer scope with `canViewAll` and `participantId` (`execution-permission.service.ts:173-181`; `milestone-progression.ts:25-51`), but `ensureExecutionAccess` returns only the project and discards that scope (`execution-permission.service.ts:184-195`). Dispute reads therefore do not use the milestone-scoped `canReadMilestone` helper (`milestone-progression.ts:42-51`).

## 2. Data currently exposed

Both endpoints return the same scalar dispute shape (`strus-backend/src/modules/dispute/interfaces/dispute-response.interface.ts:10-40`; mapper `dispute.mapper.ts:15-63`; list wrapper `dispute-list-response.interface.ts:9-21`; frontend mirror `strus-frontend/src/features/resolution/types/dispute.types.ts:13-36`):

- `id`, `milestoneId`, `createdById`;
- `origin`, `status`;
- free-text `reason` and optional free-text `requestedResolution` (documented bounds 10-2,000 and up to 2,000 characters at `docs/API/dispute.md:949-963`);
- `holdStartedAt`, `holdDurationSeconds`, `negotiationCount`, `resolvedAt`, `closedAt`, `createdAt`, `updatedAt`;
- the milestone endpoint also returns `total`, `page`, `limit`, `totalPages` (`dispute.service.ts:84-132`).

The list response is cached as-is, and the frontend displays `reason` and `requestedResolution` to any viewer of the panel (`strus-frontend/src/features/resolution/components/MilestoneResolutionPanel.tsx:574-621`), with detail fields at lines 638-676.

`DisputeRepository.findDetails` over-fetches `createdBy.profile`, milestone project fields, and `agreementParticipant.user.profile` (`dispute.repository.ts:147-274`), but the mapper emits none of those profile objects today (`dispute.mapper.ts:19-63`). They are a latent over-fetch, not current response exposure. `DisputeRepository.findAll` is an unfiltered helper (`dispute.repository.ts:300-339`) with no call site found in the dispute module during this audit.

## 3. Cache paths affected

| Redis path | Source | Notes |
|---|---|---|
| `dispute:<disputeId>` | `dispute.cache.ts:180-192`, `198-233` | Full `DisputeResponse`; 300-second TTL (`dispute.cache.ts:12-13`); invalidated by `invalidateDispute` (`dispute.cache.ts:239-249`). |
| `disputes:<milestoneId>:<page>:<limit>` | `dispute.cache.ts:21-39`, `45-86` | Full paginated list; 300-second TTL; invalidated by scan of `disputes:<milestoneId>:*` (`dispute.cache.ts:92-130`). |
| Bulk patterns `disputes:*`, `dispute:*` | `dispute.cache.ts:136-174` | `invalidateAll` definition exists; no backend call site found in this review. |
| Creation invalidation | `dispute.controller.ts:189-202` | After DB commit, invalidates milestone list and detail keys. |

Authorization currently runs before either cache lookup (`dispute.controller.ts:244-266`, `339-363`), so a cache hit cannot bypass the existing project-level check. However, keys contain no user, party, or scope component. If reads are narrowed, the narrower check must also run before cache access (or the key must encode the authorized scope), otherwise the same cached payload can be served to a newly passing viewer. The documented cache regression expectation is at `docs/API/dispute.md:4661-4672`.

## 4. Possible exposure scenarios (static analysis, not runtime proof)

1. **Cross-milestone professional read.** An accepted professional assigned to milestone A passes project-level execution access and can use either endpoint for milestone B's dispute, including its `reason` and `requestedResolution`. The UI filters visible milestones for professionals (`strus-frontend/src/features/execution/pages/ProjectExecutionTab.tsx:108-121`), but the API does not apply that filter. Negotiation reads, by contrast, enforce `isNegotiationParty` before cache/service access (`negotiation.controller.ts:89-112`, `200-221`; `negotiation-party.ts:6-18`), and the baseline records that fix at `SECURITY_REPORT.md:95`.
2. **Non-party workspace administrator read.** An OWNER/ADMIN who is neither project client nor assigned professional is allowed by `execution-permission.service.ts:135-154` and can read all project disputes. The dispute plan explicitly warns not to assume every administrator has access to every dispute (`docs/API/dispute.md:5864-5880`).
3. **Direct-ID access bypassing UI gating.** `dispute-access.ts:42-52` only governs the client-only creation button. `MilestoneResolutionPanel` is mounted through the execution card for any execution viewer (`MilestoneDeliveryPanel.tsx:39-43`, `360-363`; `MilestoneExecutionCard.tsx:215-219`; `ProjectExecutionTab.tsx:248`). A known UUID can be submitted directly to either GET endpoint regardless of which milestones the UI renders.
4. **Soft-deleted milestone data.** Project resolution and milestone dispute lookup do not filter `deletedAt` (`dispute.repository.ts:38-52`, `280-294`), while the comparable negotiation party lookup does (`negotiation-helper.repository.ts:288-298`). A dispute tied to a hidden/soft-deleted milestone can therefore still resolve project access and be returned.
5. **Cache scope after a future policy change.** Because cached values are resource-keyed only, adding party-level checks after the cache read (or reusing these keys across scopes) would expose the cached free-text payload to users the new policy excludes.
6. **Latent broad future query.** `DisputeRepository.findAll` has no project/party predicate (`dispute.repository.ts:300-339`). It is not wired to a read endpoint now; wiring it without a scope would widen exposure beyond the two documented endpoints.

## 5. Available policy choices (options only; none adopted here)

These choices are visible in the current code and docs and require an owner decision; they are not recommendations or implemented rules.

- **Keep status quo:** any principal passing project execution access (client, workspace OWNER/ADMIN, or any ACCEPTED project participant) may read full dispute details for any milestone in the project. This matches `docs/API/dispute.md:917-941` and `:4656`.
- **Party-only reads:** permit the project client and the professional assigned to that milestone, mirroring the negotiated-party rule (`negotiation-party.ts:6-18`) and the baseline's negotiation remediation (`SECURITY_REPORT.md:95`). The owner must explicitly decide whether workspace OWNER/ADMIN or future reviewers are also parties.
- **Tiered visibility:** allow broad execution-access viewers to see existence/status/hold metadata but restrict `reason`, `requestedResolution`, or full detail to parties and/or an authorized reviewer. This would require a new DTO/mapper contract and a decision on which fields and lifecycle states are restricted.
- **Reviewer-defined access:** define an explicit reviewer role or assignment mechanism before granting read access. `docs/API/dispute.md:5864-5880` states that the exact reviewer role and assignment rules must be defined and that administrator status must not be assumed sufficient.

## 6. Required product decision before changing authorization

The product owner must issue one authoritative rule covering **both** read endpoints and the shared response/cache contract:

1. **Principal scope:** is read access project-wide execution access (current), milestone-party only, or a tiered scope?
2. **Included roles:** are workspace OWNER/ADMIN members allowed? Are future dispute reviewers allowed, and if so, by what assignment source?
3. **Field/lifecycle granularity:** may every authorized reader receive the full `DisputeResponse` (especially `reason` and `requestedResolution`), or only selected metadata, and does the rule change by dispute status?

Until that decision is recorded, narrowing the code would invent a visibility rule that conflicts with the documented project-wide contract (`docs/API/dispute.md:919`, `:4656`), and widening or keeping it leaves the scenarios in section 4 unresolved. No authorization change was made in this audit.
