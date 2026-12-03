# Communication Integration Findings Inventory

Scope: backend, frontend, API contract, tests, and documentation for the Communication Module. This is an implementation inventory, not a production-readiness claim.

Specification source: `docs/API/communication.md`. The uploaded `communication(5).md` is not present in the workspace. Where the document conflicts with the live backend or with explicit product rules, the live backend contract and explicit product rules are authoritative.

Status legend: `FIXED`, `CONFIRMED`, `UNVERIFIED`, `NOT APPLICABLE`.

## A. Contract and schema

| ID | Finding | Status | Evidence / resolution |
|---|---|---|---|
| C-01 | Backend prefix is `/api/v1/communication`; canonical socket events are `communication:message:sent`, `:updated`, `:deleted`, `:read`; room is `conversation:${conversationId}`. | CONFIRMED | `app.ts`, `core/socket/socket-events.ts`, `core/socket/communication.socket.ts`. No rename. |
| C-02 | Reply request field is `replyToMessageId`; response field is `replyTo`; message timestamp is `updatedAt`, not `editedAt`. | FIXED | Backend DTO/mapper and frontend types/service/hooks use the canonical names. Documentation was corrected. |
| C-03 | Cursor pagination is numeric (sequence) on both request and response. | FIXED | `get-conversation-messages.dto.ts` coerces an integer cursor and uses `COMMUNICATION_CONSTANTS.PAGINATION.DEFAULT_LIMIT` (20); controller nests `pagination.nextCursor` as `number | null`; frontend sends a numeric cursor; stale doc default corrected to 20. |
| C-04 | Send-message Zod schema existed but was not parsed by the controller. | FIXED | `message.controller.ts` parses `sendMessageSchema.parse({ conversationId: req.params.conversationId, ...req.body })`. |
| C-05 | Attachment response fields did not match Prisma columns and exposed a permanent URL. | FIXED | `toMessageAttachmentResponse` maps real columns and omits URL; frontend fetches an authorized signed URL through the new endpoint. |
| C-06 | No per-message read table exists; read state is derived from `ConversationParticipant.lastReadSequence` / `lastReadAt`. | CONFIRMED | `schema.prisma`, `conversation-participant.repository.ts`, `message.repository.ts`. No migration introduced. |
| C-07 | Documentation contained stale/overbroad claims (project attachments, 10/40 MB limits, `editedAt`, unique public IDs, production-ready language). | FIXED | `docs/API/communication.md` now has an authoritative contract section and corrected rules/statuses. |

## B. Backend authorization and business rules

| ID | Finding | Status | Evidence / resolution |
|---|---|---|---|
| B-01 | Workspace moderation: OWNER may delete other members' messages; ADMIN may delete MEMBER messages only; otherwise own message only. | FIXED | `message.service.ts` calls pure `canDeleteMessage`; backend regression test covers the hierarchy. |
| B-02 | Project moderation: CLIENT (project creator) may delete own and PROFESSIONAL messages; PROFESSIONAL may delete own only. | FIXED | `message-moderation.ts` loads `project.createdById`; regression test covers both directions. |
| B-03 | Project attachments must be rejected; workspace allows at most 5 files, 5 MB per file, 25 MB total, no archives. | FIXED | Service rejects project uploads before upload; middleware enforces extension/MIME/magic-byte and byte limits; pure size-policy tests added. |
| B-04 | Reply target must exist, be in the same conversation, and not be deleted. | FIXED | `isReplyTargetValid` is used before any Cloudinary upload; regression test added. |
| B-05 | Read pointer must never decrease; read event should only emit when DB state actually advances. | FIXED | `buildReadAdvanceWhere` drives an atomic conditional `updateMany`; socket event is skipped when `count === 0`; regression test added. |
| B-06 | Project conversation READ_ONLY transitions could leave stale Redis metadata for up to TTL. | FIXED | `ProjectConversationService.invalidateConversationCache` is called post-commit in the project controller. |
| B-07 | Socket room eviction on workspace member removal / agreement participant removal already exists via `leave-conversation-rooms.ts`. | CONFIRMED | `workspace.controller.ts`, `agreement-participant.controller.ts`. No duplicate mechanism added. |
| B-08 | Authorization must remain authoritative on cache hits; Redis is cache-aside only. | CONFIRMED | Conversation cache stores shared metadata only; membership/read state is recomputed from PostgreSQL. |

## C. Socket.IO and realtime

| ID | Finding | Status | Evidence / resolution |
|---|---|---|---|
| S-01 | Frontend project realtime hook did not invalidate project conversation metadata or read-receipt queries on sent/read events. | FIXED | `useProjectCommunicationRealtime.ts` patches conversation state and invalidates receipt queries. |
| S-02 | Read events only invalidated conversation metadata; they did not update unread state or receipt queries. | FIXED | Both realtime hooks apply `applyOwnReadEventToConversation` and invalidate receipt queries for other users. |
| S-03 | Reconnection rejoin/invalidation is present, but server does not replay missed events. | FIXED (client recovery) | Both hooks rejoin and invalidate on `connected`. Server replay is explicitly out of scope and documented as a limitation. |
| S-04 | Join failures are logged server-side with no client ack. | UNVERIFIED | No server replay/ack contract added; documented as a limitation. |
| S-05 | Socket.IO CORS used a wildcard origin while HTTP CORS was restricted to `FRONTEND_URL`. | FIXED | `core/socket/socket.ts` now uses `env.FRONTEND_URL`, matching `core/plugins/cors.ts`; token/socket authentication remains required. |

## D. Frontend integration

| ID | Finding | Status | Evidence / resolution |
|---|---|---|---|
| F-01 | Frontend used string cursor while backend expects numeric cursor. | FIXED | `communication.service.ts` and infinite-query page params use `number | undefined`. |
| F-02 | Frontend omitted `type`, never sent `replyToMessageId`, and had no reply UI/rendering. | FIXED | Service appends `type=USER`, sends `replyToMessageId`, and both tabs/rendered messages support replies. |
| F-03 | No automatic read-marking call site, read receipts, or unread indicators. | FIXED | `useMarkConversationRead`, receipt query/UI, sequence-based unread indicators, and at-bottom auto-mark added. |
| F-04 | Project tab hardcoded `currentRole="MEMBER"` and allowed attachments. | FIXED | Role is derived from `project.createdById`; project composer has no attachment controls and sends no files. |
| F-05 | Workspace attachment limits were 10 MB/40 MB instead of 5 MB/25 MB. | FIXED | Shared frontend policy is 5 files / 5 MB each / 25 MB total; tests cover boundary behavior. |
| F-06 | Workspace role cache key did not include the resolved role and could serve stale role data after role changes. | FIXED | `workspaceMemberRolesKey(workspaceId, memberRole)` includes the propagated role. |
| F-07 | Uploaded attachments used a permanent URL that may no longer be public for authenticated Cloudinary assets. | FIXED (static) | `MessageAttachmentItem` calls the authorized signed-URL endpoint and offers retry/error UI. Live Cloudinary delivery remains UNVERIFIED. |
| F-08 | Frontend UX moderation must mirror backend rules but must never be treated as authorization. | FIXED | Pure UX helper mirrors backend policy; all mutations rely on backend authority and surface error/retry states. |

## E. Tests and verification

| ID | Finding | Status | Evidence / resolution |
|---|---|---|---|
| T-01 | Backend had only `canReadConversationHistory` communication-related assertions. | FIXED | `tests/communication-remediation.test.ts` adds ten pure/framework-level communication tests and `tests/cloudinary-access.test.ts` adds two signed-delivery tests; full backend suite is 88/88 passing. |
| T-02 | Frontend had no communication-specific tests. | FIXED | `strus-frontend/tests/communication-frontend.test.ts` adds eleven pure helper tests using `tsx --test`; full frontend suite is 29/29 passing. |
| T-03 | DB/Redis/Cloudinary/live Socket.IO integration has no isolated harness in this workspace. | UNVERIFIED | Reported as `UNVERIFIED` / `NOT EXECUTED`; no production data or services touched. |
| T-04 | Typecheck/build/test success does not prove production readiness. | CONFIRMED | Final report separates static checks from unverified live behavior. |

## F. Out of scope / not introduced

- No DMs, groups, channels, or manual conversation creation.
- No new read-receipt table or per-message read records.
- No schema migration, production migration, secret rotation, deploy, staging, or commit.
- No new third-party library.
- No destructive Cloudinary action.
- No invented server replay/ack socket contract.
