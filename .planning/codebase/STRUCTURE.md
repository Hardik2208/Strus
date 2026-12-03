# Codebase Structure

**Analysis Date:** 2026-11-27

> **Scope:** Navigation record for the existing layout only. Authoritative documentation remains `docs/Architecture/`, `docs/Canonical-Domain-Model/`, `docs/Database Design/`, `docs/API/`, and `graphify-out/GRAPH_REPORT.md`. The architecture/domain/database docs are deleted in the working tree but retained in Git/Graphify; `docs/API/` remains present. Use `graphify query`, `graphify path`, and `graphify section` for deeper relationships, then read scoped lines directly. Do not restore the deleted docs.

## Directory Layout

```text
Strus/
├── strus-backend/            # Express + Prisma API
│   ├── src/app.ts            # Express app composition and /api/v1 mounts
│   ├── src/server.ts         # Redis, queues, HTTP server, Socket.IO, scheduler bootstrap
│   ├── src/core/             # Cross-cutting infrastructure (no domain rules)
│   ├── src/modules/          # Domain modules, each self-contained by layer
│   ├── src/routes/           # Global routes outside domain modules (health)
│   ├── src/types/            # Express request augmentation
│   ├── src/generated/prisma/ # Generated Prisma client/enums
│   ├── prisma/               # schema.prisma and migrations
│   ├── Dockerfile, package.json, tsconfig.json, prisma.config.ts
│   └── .env                  # Environment configuration (do not read/quote)
├── strus-frontend/           # React + Vite SPA
│   ├── index.html            # HTML entry, theme bootstrap, GIS script
│   ├── src/main.tsx          # React root mount
│   ├── src/App.tsx           # Provider/route/guard composition
│   ├── src/app/              # App-level layouts and route guards
│   ├── src/features/         # Domain-aligned UI modules
│   ├── src/components/       # Shared UI components
│   ├── src/core/             # Realtime + theme singletons
│   ├── src/lib/              # API client, auth tokens, config, device helpers
│   ├── src/styles/           # Global styles
│   ├── vite.config.ts, tsconfig*.json, package.json, .oxlintrc.json
│   └── patch-*.cjs, scratch.*, test-api.*  # Repo-local helper scripts
├── docs/                     # Authoritative architecture/domain/database/API docs
├── graphify-out/             # Knowledge graph and GRAPH_REPORT.md (reuse, do not rebuild here)
├── .planning/codebase/       # GSD codebase maps (this document)
├── docker-compose.yml, docker-compose.prod.yml
└── AGENTS.md, README.md
```

## Directory Purposes

**`strus-backend/src/core/`:**
- Purpose: Shared infrastructure and cross-cutting concerns.
- Contains: `cache/`, `config/`, `database/`, `email/`, `errors/`, `logger/`, `middleware/`, `plugins/`, `queues/`, `rate-limit/`, `socket/`, `storage/`, `utils/`, `validation/`.
- Key files: `strus-backend/src/core/database/prisma.ts`, `strus-backend/src/core/config/env.ts`, `strus-backend/src/core/middleware/error.middleware.ts`, `strus-backend/src/core/socket/socket.ts`, `strus-backend/src/core/storage/cloudinary.service.ts`.

**`strus-backend/src/modules/`:**
- Purpose: One directory per domain module with local routes, controllers, services, repositories, DTOs, validators, mappers, caches, types/interfaces, and module-specific extras.
- Contains: `action-request/`, `agreement/`, `auth/`, `communication/`, `dashboard/`, `dispute/`, `event/`, `execution/`, `negotiation/`, `project/`, `users/`, `workspace/`.
- Key files: `strus-backend/src/modules/project/index.ts`, `strus-backend/src/modules/project/routes/project.routes.ts`, `strus-backend/src/modules/execution/services/submission-review.service.ts`, `strus-backend/src/modules/event/processor/event.processor.ts`.
- Layer convention: `routes/` → `controllers/` → `services/` → `repositories/`; helpers such as `validators/`, `mappers/`, `cache/` stay inside the module.

**`strus-backend/prisma/`:**
- Purpose: Schema and migration history; authoritative data model documentation lives in `docs/Database Design/`.
- Key files: `strus-backend/prisma/schema.prisma`, `strus-backend/prisma/migrations/`, `strus-backend/prisma/migrations/migration_lock.toml`.

**`strus-frontend/src/app/`:**
- Purpose: Application shell rather than a domain.
- Contains: `layouts/` (`DashboardLayout.tsx`, `SettingsLayout.tsx`), `routes/` (`ProtectedRoute.tsx`, `PublicRoute.tsx`, `ProfileGuard.tsx`, `ProfileSetupGuard.tsx`).
- Key files: `strus-frontend/src/app/layouts/DashboardLayout.tsx`, `strus-frontend/src/app/routes/ProtectedRoute.tsx`.

**`strus-frontend/src/features/`:**
- Purpose: Domain-aligned frontend code; folder names mirror backend modules where applicable.
- Contains per feature: `api/`, `components/`, `hooks/`, `pages/`, `services/`, `types/`, `schemas/`, `store/`, `utils/` as needed.
- Key files: `strus-frontend/src/features/project/api/project.service.ts`, `strus-frontend/src/features/workspace/pages/`, `strus-frontend/src/features/auth/store/`, `strus-frontend/src/features/events/services/event.service.ts`.

**`strus-frontend/src/lib/` and `strus-frontend/src/core/`:**
- Purpose: Cross-feature clients and singletons.
- Key files: `strus-frontend/src/lib/api/api-client.ts`, `strus-frontend/src/lib/api/api-error.ts`, `strus-frontend/src/lib/api/query-client.ts`, `strus-frontend/src/lib/auth/token-manager.ts`, `strus-frontend/src/core/realtime/socket-manager.ts`, `strus-frontend/src/core/theme/theme.store.ts`.

**`docs/` and `graphify-out/`:**
- Purpose: Authoritative docs (`docs/API/` present; `docs/Architecture/`, `docs/Canonical-Domain-Model/`, `docs/Database Design/`, `docs/Business-Rules/br.md` deleted in working tree but retained in Git/Graphify) and the existing knowledge graph (`graphify-out/GRAPH_REPORT.md`, `graphify-out/graph.json`).
- Generated: Graphify outputs are generated; docs are source material.
- Handling: Do not modify graph outputs or authoritative docs as part of codebase mapping.

## Key File Locations

**Entry Points:**
- `strus-backend/src/server.ts`: process bootstrap (Redis, queues, HTTP server, Socket.IO, scheduler).
- `strus-backend/src/app.ts`: Express app, middleware order, `/api/v1` route mounts.
- `strus-frontend/index.html`: HTML entry with theme bootstrap and Google Identity script.
- `strus-frontend/src/main.tsx`: React root.
- `strus-frontend/src/App.tsx`: providers, auth hydration, route table.

**Configuration:**
- `strus-backend/src/core/config/env.ts`, `strus-backend/src/core/config/schema.ts`, `strus-backend/tsconfig.json`, `strus-backend/package.json`.
- `strus-frontend/src/lib/config/env.ts`, `strus-frontend/vite.config.ts`, `strus-frontend/tsconfig.app.json`, `strus-frontend/.oxlintrc.json`.
- `docker-compose.yml`, `docker-compose.prod.yml`, `strus-backend/Dockerfile`.
- Backend and frontend `.env` files exist; they contain environment configuration and are never read or quoted.

**Core Logic:**
- Domain orchestration: `strus-backend/src/modules/*/services/`.
- Persistence queries: `strus-backend/src/modules/*/repositories/`.
- HTTP adapters: `strus-backend/src/modules/*/routes/` and `strus-backend/src/modules/*/controllers/`.
- Cross-domain events: `strus-backend/src/modules/event/`.
- Background work: `strus-backend/src/modules/execution/jobs/`, `strus-backend/src/core/queues/`.

**Testing:**
- No `*.test.*` or `*.spec.*` files under `strus-backend/src/` or `strus-frontend/src/`.
- Repo-local ad hoc scripts: `strus-frontend/test-api.js`, `strus-frontend/test-api.mjs`, `strus-backend/verify-phase2-assets.ts`.
- `docs/Architecture/BA-016.md` (Graphify-indexed) covers end-to-end workflow testing.

## Naming Conventions

**Files:**
- Backend layers use singular dot-separated names: `project.routes.ts`, `project.controller.ts`, `project.service.ts`, `project.repository.ts`, `project.mapper.ts`, `list-projects.dto.ts`, `project.validator.ts`.
- Cross-cutting infrastructure uses `*.middleware.ts`, `*.service.ts`, `*.config.ts`, `*.util.ts`, `index.ts` barrels.
- Frontend follows feature-first folders with `PascalCase.tsx` components/pages and `camelCase.ts`/`*.service.ts` for clients, hooks, and types.

**Directories:**
- Backend: `src/modules/<domain>/<layer>/`.
- Frontend: `src/features/<domain>/<concern>/`.
- Identifiers: PascalCase for classes/types (`ProjectService`, `ProjectRepository`, `Project`), camelCase for functions and instances (`projectService`, `apiClient`, `socketManager`).

## Where to Add New Code

**New backend endpoint (observed placement):**
- Route: `strus-backend/src/modules/<domain>/routes/<domain>.routes.ts`; mount in `strus-backend/src/app.ts` only when introducing a new domain.
- Controller/service/repository: matching `controllers/`, `services/`, `repositories/` directories inside the same module.
- Request/response shapes: module `dtos/`, `validators/`, `mappers/`; schema changes belong in `strus-backend/prisma/schema.prisma` with documentation in `docs/Database Design/`.

**New frontend feature or screen:**
- Feature code: `strus-frontend/src/features/<domain>/` with `pages/`, `components/`, `hooks/`, `api/`, `types/`.
- App-level shell or guard: `strus-frontend/src/app/layouts/` or `strus-frontend/src/app/routes/`.
- Route registration: `strus-frontend/src/App.tsx`.

**Utilities:**
- Shared backend helpers: `strus-backend/src/core/utils/`, `strus-backend/src/core/validation/`.
- Shared frontend clients: `strus-frontend/src/lib/`, realtime/theme singletons: `strus-frontend/src/core/`.

## Special Directories

**`strus-backend/src/generated/prisma/`:**
- Purpose: Generated Prisma client and enums imported throughout backend modules.
- Generated: Yes.
- Committed: Yes (tracked in the repository).

**`strus-backend/dist/`, `strus-frontend/dist/`:**
- Purpose: Build outputs.
- Generated: Yes.
- Committed: No (build artifacts).

**`graphify-out/`:**
- Purpose: Persistent graph, community report, and query surface for codebase questions.
- Generated: Yes (GRAPH_REPORT.md records build commit `0c6ace1a`).
- Committed: Yes; Graphify files may be dirty from hooks and are not part of application changes.

---

*Structure analysis: 2026-11-27*
