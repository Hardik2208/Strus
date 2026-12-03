# Approval Required

Changes below require explicit user approval before implementation. No item in this file was applied during the audit.

## Standing approval gates

| ID | Item | Reason | Current Status |
|----|------|--------|----------------|
| A-001 | Prisma schema changes | Strictly prohibited without approval | BLOCKED |
| A-002 | New or modified migrations | Task 006 migration must remain unchanged; production adoption not authorized | BLOCKED |
| A-003 | Database relationship/constraint changes | Business/data integrity impact | BLOCKED |
| A-004 | Destructive SQL or database resets | Data loss risk | BLOCKED |
| A-005 | Established business-rule changes | Product semantics | BLOCKED |
| A-006 | API contract changes | Frontend/backend compatibility | BLOCKED |
| A-007 | Authentication/session semantic changes | Security/product behavior | BLOCKED |
| A-008 | Major architecture redesign | Explicitly out of scope | BLOCKED |
| A-009 | New infrastructure or paid services | Cost/operations impact | BLOCKED |
| A-010 | Production credentials or deployment | Explicitly prohibited | BLOCKED |
| A-011 | Customer-data-affecting changes | Data safety | BLOCKED |
| A-012 | Removal/replacement of domain modules | Architecture/product impact | BLOCKED |
| A-013 | WS-02, AP-01, EXEC-03, EVT-01, EVT-02, A-07 | Previously deferred high-risk items | BLOCKED |
| A-014 | Broader state-machine race conflict semantics | Product decision required on whether losing racers receive 409 vs. silent success | BLOCKED for broader policy; narrow conditional guards applied with 409 |

## Finding-level approval gates

| Finding ID | Item | Why approval is required | Current Status |
|------------|------|--------------------------|----------------|
| AUD4-03 | Reset token survives resend | Changes password-reset session semantics | BLOCKED |
| AUD4-04 | Same-second refresh token duplicate | Requires session/schema decision | BLOCKED |
| AUD4-05 | JWT issuer/audience binding (HS256 pin already applied) | Token-rollout contract change; existing 30-day refresh sessions would be invalidated | PARTIAL — residual gate BLOCKED |
| AUD4-06 | Uniform auth status/code/message (bcrypt timing already applied) | API contract and frontend coordination | PARTIAL — residual gate BLOCKED |
| AUD4-07 | Logout/refresh race | Session invalidation semantics | BLOCKED |
| DB-001 | Production DB configuration unsafe | Deployment/data safety | BLOCKED |
| DB-002 | Task 006 migration not deploy-safe | Migration adoption decision | BLOCKED; migration unchanged |
| DB-003 | Schema/relationship/constraint gap | Requires schema change | BLOCKED |
| DB-004 | Customer-data/backfill impact | Data safety | BLOCKED |
| INF-001 | Default credentials, dev runtime, `env_file`, backend port (published DB/Redis ports removed) | Production deployment config | PARTIAL — residual gate BLOCKED |
| INF-002 | Infrastructure/container changes | Operations impact | BLOCKED |
| INF-003 | Sanitized env template | FIXED safely: placeholder-only examples added; real env files/credentials untouched | FIXED |
| INF-004 | Backup/restore/observability gaps | Operations decision | BLOCKED |
| INF-005 | Redis/queue durability config | Infrastructure reliability decision | BLOCKED |
| INF-006 | Production secret handling | Credential policy | BLOCKED |
| AUD-01 | MEMBER-scoped project search behavior | Product semantics | BLOCKED |
| AUD-04 | Personal workspace removal/leave semantics | Product behavior | BLOCKED |
| AUD-06 | Role/remove/leave audit visibility | Product behavior | BLOCKED (cache side fixed under AUD-08) |
| AUD-07 | Workspace invitation listing | No longer gated: OWNER-only/PENDING-only fix applied | FIXED |
| AUD-09 | Invitation terminal-transition races | No longer gated: conditional CAS claims applied | FIXED |
| AUD-12 | Workspace lifecycle behavior | Product/schema decision | BLOCKED |
| DE-001 | Execution access for workspace roles | No longer gated: documented participant-scoped fix applied | FIXED |
| DE-003 | Pending reviews client scoping | No longer gated: documented client scoping applied | FIXED |
| DE-005 | Negotiation expiry notifications | Event recipient semantics | BLOCKED |
| CEJ-03 | Durable idempotency key / transactional outbox | Bounded queue dedupe applied; durable key still needs schema decision | PARTIAL — residual gate BLOCKED |
| CEJ-04 | Project chat attachments / 5 MB rule | Product/client behavior change | BLOCKED |
| CEJ-05 | Read-only chat history visibility | No longer gated: documented read guard applied | FIXED |
| CEJ-06 | Workspace delete vs. retained conversations | Schema/lifecycle decision | BLOCKED |
| CEJ-07 | Transactional outbox / DB-event atomicity | Major architecture | BLOCKED |
| CEJ-09 | Expiry event notifications | Event recipient semantics and duplicate-event risk | BLOCKED |
| FE-NEW-04 | Notification mark-read/write endpoints | No backend `/events/:id/read` or `/events/read-all` contract exists; read-only UI is in place | PARTIAL — write path BLOCKED |

## Notes

- PARTIAL items have a bounded source-level fix applied and an explicit residual gate: AUD4-05, AUD4-06, INF-001, CEJ-03, and FE-NEW-04. No schema, migration, credential, deployment, or customer-data change is included in those partial fixes.
- DE-004 conditional guards were applied only to existing transitions; no new terminal state or alternate retry behavior was introduced. The negotiation expiry milestone update now uses the same expected `NEGOTIATION` source status as accept/decline.
- DE-001, DE-003, CEJ-05, AUD-07, AUD-09, and BR-058 were re-investigated individually under the current directive and are now FIXED: each fix enforces a rule already documented in `docs/API/*.md` and the deleted business-rule source, with no contract or schema change. This supersedes the earlier decision to revert those patches.
- INF-003 was resolved with sanitized templates only. No real `.env`, tracked frontend `.env`, compose `env_file`, credential, or secret value was modified.
