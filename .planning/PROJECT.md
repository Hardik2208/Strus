# Strus

## What This Is

Strus is an existing multi-module software platform with a separate Node.js/Express/TypeScript backend and React/Vite frontend. It already has established domain rules, API contracts, a PostgreSQL/Prisma data model, Redis/BullMQ asynchronous work, and Socket.IO real-time communication.

This GSD context is for an existing codebase. It describes and indexes what already exists; it does not create a new architecture, roadmap, or product design.

## Core Value

Preserve and improve a secure, reliable Strus platform without breaking established domain rules, API contracts, module boundaries, or database schema.

## Requirements

### Validated

- ✓ Existing backend/frontend separation with established module boundaries — existing
- ✓ Backend `routes → controllers → services → repositories` layering across domain modules — existing
- ✓ Documented domain rules in `docs/Business-Rules/br.md` and canonical model in `docs/Canonical-Domain-Model/` — existing in Git/Graphify, deleted in working tree; do not restore
- ✓ Documented API contracts in `docs/API/` — existing
- ✓ Documented database design in `docs/Database Design/` — existing in Git/Graphify, deleted in working tree; do not restore
- ✓ Graphify knowledge graph at `graphify-out/graph.json` for architecture navigation — existing
- ✓ Security/reliability remediation Tasks 001–006 implemented but uncommitted — current working state

### Active

- [ ] Run the full engineering audit and remediation program now authorized by the user
- [ ] Preserve all uncommitted Tasks 001–006 changes, including deleted documentation files
- [ ] Fix only confirmed, safely addressable defects without schema/migration/business-rule changes

### Out of Scope

- New application architecture or redesign — Strus already has one
- New roadmap, requirements, research, or phase plans — not requested for this context initialization
- Schema changes, migrations, live database writes, or destructive database commands — require separate explicit approval
- Restoring the deleted architecture/domain/database documentation files — existing uncommitted work must be preserved
- Schema/migration changes or established business-rule changes without explicit approval
- Git commits, staging, resets, stashes, pushes, deployments, or `git add .` — prohibited for this work
- Duplicate architecture/domain/API/database documentation — existing docs and Graphify are authoritative

## Context

Authoritative existing sources:

- Repository overview: `README.md`, `strus-backend/README.md`, `strus-frontend/README.md`
- Project instructions and Graphify query rules: `AGENTS.md`
- Architecture: `docs/Architecture/BA-001.md` through `docs/Architecture/BA-018.md` — deleted in working tree; content retained in Graphify
- Business rules: `docs/Business-Rules/br.md` — deleted in working tree; content retained in Graphify
- Canonical domain model: `docs/Canonical-Domain-Model/CDM-001.md` through `CDM-012.md` — deleted in working tree; content retained in Graphify
- Database design: `docs/Database Design/DDS-000.md` and `DDS-001A.md` through `DDS-001J.md` — deleted in working tree; content retained in Graphify
- API contracts: `docs/API/*.md`
- Code knowledge graph and report: `graphify-out/graph.json`, `graphify-out/GRAPH_REPORT.md`
- GSD navigation context: `.planning/codebase/*.md`

Technical environment: Node.js, Express, TypeScript, PostgreSQL, Prisma, Redis, BullMQ, Socket.IO, React, Vite, Docker Compose. The backend and frontend are separate application areas within one working tree.

Current remediation state: Tasks 001–006 of the security/reliability remediation program are implemented but uncommitted. A new complete audit and remediation program is now active under the latest user instruction. All existing uncommitted changes, including deleted documentation files, must be preserved.

## Constraints

- **Brownfield**: Do not scaffold, redesign, or recreate existing application architecture — use existing docs and Graphify.
- **Codebase access**: When `graphify-out/graph.json` exists, query Graphify before first grep/search/source read; use `graphify path`, `graphify explain`, and `graphify section` for scoped context.
- **Data safety**: Do not modify `schema.prisma`, migrations, live database state, or run destructive database commands.
- **Git safety**: Do not commit, stage, reset, stash, push, deploy, or discard existing work.
- **Documentation**: Do not duplicate equivalent architecture, domain, database, or API documentation.
- **Quality**: Preserve strict TypeScript safety, existing business rules, authorization, monetary precision, timestamps, and API contracts.
- **Remediation gates**: Schema/migration changes and broader state-machine/conflict-response decisions require explicit approval.

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Use adapted `/gsd-map-codebase` as the brownfield workflow | Installed GSD identifies this as the existing-project path | ✓ Good |
| Do not run `/gsd-new-project` | It would scaffold new-project artifacts not requested | ✓ Good |
| Treat existing docs and Graphify as authoritative | Avoids duplicate or conflicting architecture documentation | ✓ Good |
| Keep GSD planning local-only (`commit_docs: false`) | Preserves the prohibition on staging/committing | ✓ Good |
| Start full remediation program | Latest user instruction supersedes prior deferral | — Pending |
| Require explicit approval for schema, migration, and business-rule changes | Safety boundary for existing production-shaped system | — Pending |

## Evolution

This document evolves at phase transitions and milestone boundaries.

After each phase transition:
1. Requirements invalidated? → Move to Out of Scope with reason
2. Requirements validated? → Move to Validated with phase reference
3. New requirements emerged? → Add to Active
4. Decisions to log? → Add to Key Decisions
5. "What This Is" still accurate? → Update if drifted

After each milestone:
1. Full review of all sections
2. Core Value check — still the right priority?
3. Audit Out of Scope — reasons still valid?
4. Update Context with current state

---
*Last updated: 2026-11-27 after brownfield GSD context initialization*
