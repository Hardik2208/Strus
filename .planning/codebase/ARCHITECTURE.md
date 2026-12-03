<!-- refreshed: 2026-11-27 -->
# Architecture

**Analysis Date:** 2026-11-27

> **Scope:** This file is a navigation/context record of the existing architecture. The authoritative sources are `docs/Architecture/` (modular monolith, layering, request lifecycle, module isolation, events), `docs/Canonical-Domain-Model/`, `docs/Database Design/`, `docs/API/`, and `graphify-out/GRAPH_REPORT.md` plus the Graphify index. The architecture/domain/database docs are deleted in the working tree but retained in Git/Graphify; `docs/API/` remains present. Query Graphify first, then read scoped lines directly. Do not treat this summary as a design change or restore the deleted docs.

## System Overview

```text
┌─────────────────────────────────────────────────────────────┐
│  Browser: React 19 + Vite SPA  (`strus-frontend/`)           │
│  `src/main.tsx` → `src/App.tsx` → routes/guards/layouts      │
│  `src/features/*` (pages, hooks, api, types)                 │
└───────────────┬──────────────────────────┬──────────────────┘
                │ REST (axios)             │ Socket.IO
                ▼                          ▼
┌─────────────────────────────────────────────────────────────┐
│  Express API + Socket.IO (`strus-backend/src/`)              │
│  `src/app.ts` → module routes → controllers                │
│  → services → repositories → Prisma                         │
│  `src/core/*`: middleware, plugins, cache, queues, socket    │
└───────────────┬──────────────────────────┬──────────────────┘
                ▼                          ▼
┌─────────────────────────────────────────────────────────────┐
│  PostgreSQL (authoritative) · Redis (cache/queues/presence)  │
│  BullMQ workers · Cloudinary adapters · transactional email  │
│  `strus-backend/prisma/schema.prisma`, `src/core/database/`   │
└─────────────────────────────────────────────────────────────┘
```

## Component Responsibilities

| Component | Responsibility | File |
|-----------|----------------|------|
| Browser bootstrap | Mounts React app, global CSS | `strus-frontend/src/main.tsx` |
| Router shell | Route table, auth gates, QueryClient/Toaster providers, auth hydration | `strus-frontend/src/App.tsx` |
| Frontend feature modules | Domain-aligned UI: `pages/`, `components/`, `hooks/`, `api/`, `types/` | `strus-frontend/src/features/project/`, `strus-frontend/src/features/workspace/` |
| Shared UI/layout | Dashboard/settings shells, reusable UI components | `strus-frontend/src/app/layouts/DashboardLayout.tsx`, `strus-frontend/src/components/ui/` |
| API client | Axios instance, auth header, token refresh, FormData handling | `strus-frontend/src/lib/api/api-client.ts` |
| Realtime client | Socket.IO connection, subscriptions, dedupe | `strus-frontend/src/core/realtime/socket-manager.ts` |
| Process bootstrap | Redis, BullMQ, HTTP server, Socket.IO, scheduler startup | `strus-backend/src/server.ts` |
| HTTP composition | Global middleware, `/api/v1/*` mounts, 404/error handlers | `strus-backend/src/app.ts` |
| Domain modules | Routes → controllers → services → repositories, plus DTOs, validators, mappers, caches | `strus-backend/src/modules/` |
| Cross-cutting infrastructure | Config, Prisma, Redis, queues, sockets, storage, email, logging, errors, validation | `strus-backend/src/core/` |
| Event subsystem | Publishers, processor, resolvers, factories, notification/email dispatch | `strus-backend/src/modules/event/` |
| Schema | Prisma models and migrations | `strus-backend/prisma/schema.prisma`, `strus-backend/prisma/migrations/` |

## Pattern Overview

**Overall:** Modular monolith in one runtime, with isolated domain modules and layered request handling (see `docs/Architecture/BA-002.md` via Graphify).

**Key Characteristics:**
- Four layers: presentation (routes/controllers), application (use-case services), domain (business rules/validators), infrastructure (repositories, Prisma, Redis, queues, adapters).
- PostgreSQL is the source of truth; REST and Socket.IO are delivery layers (`docs/API/agreement.md`, Graphify).
- Modules communicate through services or events, never another module's repository (`docs/Architecture/BA-003.md`; observed cross-module service imports in `strus-backend/src/modules/project/services/project.service.ts:13-16`).
- External services (Cloudinary, Razorpay, mail) are reached through adapters (`docs/Architecture/BA-002.md`, `docs/Architecture/BA-004.md`; `strus-backend/src/core/storage/cloudinary.service.ts`).
- Transactions have one owner per business operation; no nested transactions or partial commits (`docs/Architecture/BA-004.md`; tx passed from controller at `strus-backend/src/modules/project/controllers/project.controller.ts:44-52` into service and repository).

## Layers

**HTTP/route layer:**
- Purpose: Map URL/method to middleware chain and controller handler; DTO/Joi/Zod-style schema validation is referenced from module DTOs.
- Location: `strus-backend/src/modules/*/routes/` (e.g. `strus-backend/src/modules/project/routes/project.routes.ts:13-17`) and `strus-backend/src/routes/health.routes.ts`.
- Depends on: auth middleware (`strus-backend/src/modules/auth/middleware/auth.middleware.ts`), controllers, DTO schemas.
- Used by: `strus-backend/src/app.ts:47-59` mounts each module router under `/api/v1`.

**Controller layer:**
- Purpose: HTTP adapter — read params/body/user, open transaction, call service, publish events/socket notifications, serialize response, forward errors to `next`.
- Location: `strus-backend/src/modules/*/controllers/` (e.g. `strus-backend/src/modules/project/controllers/project.controller.ts:21`, `strus-backend/src/modules/dispute/controllers/dispute.controller.ts`).
- Depends on: services, mappers, caches, event publishers, `core/socket`, generated Prisma enums.
- Used by: route handlers only.

**Service layer:**
- Purpose: Use cases and business rules; permission checks, validators, orchestration of repositories and other modules' services.
- Location: `strus-backend/src/modules/*/services/` (e.g. `strus-backend/src/modules/project/services/project.service.ts:18`, `strus-backend/src/modules/execution/services/submission-review.service.ts`).
- Depends on: own repositories/validators, selected peer services, `core/errors`, Prisma transaction client.
- Used by: controllers, jobs, event processors.

**Repository layer:**
- Purpose: Prisma query encapsulation; accepts `Prisma.TransactionClient` where transactional.
- Location: `strus-backend/src/modules/*/repositories/` (e.g. `strus-backend/src/modules/project/repositories/project.repository.ts:14-21`).
- Depends on: `strus-backend/src/core/database/prisma.ts:13`, `strus-backend/src/generated/prisma/`.
- Used by: services in the same module; domain helpers such as `strus-backend/src/modules/dispute/repositories/dispute-helper.repository.ts` remain inside their module.

**Cross-cutting infrastructure:**
- `strus-backend/src/core/plugins/` (helmet, CORS, compression), `strus-backend/src/core/middleware/` (request id, logging, 404, errors), `strus-backend/src/core/rate-limit/`, `strus-backend/src/core/cache/`, `strus-backend/src/core/queues/`, `strus-backend/src/core/socket/`, `strus-backend/src/core/storage/`, `strus-backend/src/core/email/`.

## Data Flow

### Primary Request Path (project creation)

1. Feature API call: `strus-frontend/src/features/project/api/project.service.ts:26-28` posts to `/project/workspaces/:workspaceId/projects`.
2. Shared Axios client attaches bearer token / refresh handling: `strus-frontend/src/lib/api/api-client.ts:7,26-44,151`.
3. Express composition and mounted routers: `strus-backend/src/app.ts:31-63` (security plugins, parsers, request id/logging, `/api/v1` mounts, error tail).
4. Route match with `authenticate`: `strus-backend/src/modules/project/routes/project.routes.ts:13-17`.
5. Controller reads `req.user`/`req.params`/`req.body`, opens `prisma.$transaction`, calls service, publishes event: `strus-backend/src/modules/project/controllers/project.controller.ts:26-60`.
6. Service enforces permissions and validation, calls repository: `strus-backend/src/modules/project/services/project.service.ts:23-41`.
7. Repository performs Prisma write: `strus-backend/src/modules/project/repositories/project.repository.ts:15-22`.
8. Response is mapped/cached and socket events are emitted via `strus-backend/src/core/socket/socket-events.ts`; errors land in `strus-backend/src/core/middleware/error.middleware.ts`.

### Realtime Flow

1. Server attaches Socket.IO to the HTTP server: `strus-backend/src/server.ts:34-43`.
2. Domain socket handlers register events: `strus-backend/src/core/socket/communication.socket.ts`, `strus-backend/src/core/socket/negotiation.socket.ts`, `strus-backend/src/core/socket/submission-review.socket.ts`.
3. Browser client connects with token and deduplicates events: `strus-frontend/src/core/realtime/socket-manager.ts:8-45`.

### Background/Event Flow

1. `strus-backend/src/server.ts:15-49` connects Redis, initializes BullMQ queues/workers, starts `EventScheduler`.
2. Scheduled/queued work lives in `strus-backend/src/modules/execution/jobs/` and `strus-backend/src/core/queues/`.
3. Domain publishers (`strus-backend/src/modules/event/publishers/`) feed `strus-backend/src/modules/event/processor/event.processor.ts:17-21`, then notification/email dispatchers under `strus-backend/src/modules/event/services/`.

**State Management:**
- Frontend: React Query cache via `strus-frontend/src/lib/api/query-client.ts:3`; auth/session state via Zustand under `strus-frontend/src/features/auth/store/`; token persistence via `strus-frontend/src/lib/auth/token-manager.ts`.
- Backend: stateless request handlers; authoritative state in PostgreSQL via Prisma; transient state in Redis (`strus-backend/src/core/cache/`), queues, and Socket.IO presence.

## Key Abstractions

**Domain module boundary:**
- Purpose: Own routes/controllers/services/repositories/DTOs/validators/mappers/caches for one domain.
- Examples: `strus-backend/src/modules/workspace/`, `strus-backend/src/modules/agreement/`, `strus-backend/src/modules/execution/`, `strus-backend/src/modules/event/`.
- Pattern: Static classes with module-local imports; `index.ts` re-exports the router (e.g. `strus-backend/src/modules/project/index.ts`, `strus-backend/src/modules/action-request/index.ts`).

**Static controller / service / repository classes:**
- Purpose: Dependency-light entry points; services receive `Prisma.TransactionClient` instead of owning connections.
- Examples: `ProjectController` at `strus-backend/src/modules/project/controllers/project.controller.ts:21`, `ProjectService` at `strus-backend/src/modules/project/services/project.service.ts:18`, `ProjectRepository` at `strus-backend/src/modules/project/repositories/project.repository.ts:14`.

**DTO + validator + mapper triad:**
- Purpose: Shape/external response separation (`*.dto.ts`, `validators/`, `mappers/` in each module).
- Examples: `strus-backend/src/modules/project/dtos/list-projects.dto.ts:27`, `strus-backend/src/modules/project/validators/project.validator.ts`, `strus-backend/src/modules/project/mappers/project.mapper.ts`.

**Event module:**
- Purpose: Cross-domain notifications without direct repository coupling.
- Examples: `strus-backend/src/modules/event/publishers/project.publisher.ts`, `strus-backend/src/modules/event/factories/`, `strus-backend/src/modules/event/resolvers/`, `strus-backend/src/modules/event/services/notification-dispatcher.service.ts:11`.

## Entry Points

**Backend HTTP process:**
- Location: `strus-backend/src/server.ts:15` (`bootstrap`), `strus-backend/src/app.ts:31` (`app`).
- Triggers: Node process start (containerized via `strus-backend/Dockerfile`, `docker-compose.yml`, `docker-compose.prod.yml`).
- Responsibilities: Infrastructure startup, HTTP app composition, route mounting.

**Frontend SPA:**
- Location: `strus-frontend/index.html` (`#root`, `/src/main.tsx`), `strus-frontend/src/main.tsx:6`, `strus-frontend/src/App.tsx:81`.
- Triggers: Browser navigation; Vite build/dev via `strus-frontend/vite.config.ts`.
- Responsibilities: Provider setup, auth hydration, route/guard/layout composition.

## Architectural Constraints

- **Threading:** Single Node event loop; async I/O. Background work runs through BullMQ workers initialized in `strus-backend/src/core/queues/index.ts`; periodic work through `strus-backend/src/modules/execution/jobs/execution.scheduler.ts`.
- **Global state:** `prisma` singleton in `strus-backend/src/core/database/prisma.ts:13`; `apiClient` singleton in `strus-frontend/src/lib/api/api-client.ts:7`; `SocketManager` instance in `strus-frontend/src/core/realtime/socket-manager.ts:8`; module-level refresh subscriber list in `strus-frontend/src/lib/api/api-client.ts:14-24`.
- **Import style:** Backend source uses TypeScript with `.js` ESM import specifiers (e.g. `strus-backend/src/app.ts:3-9`) and generated Prisma client/enums under `strus-backend/src/generated/prisma/`.
- **Domain isolation:** Cross-module access goes through peer services or event publishers (`docs/Architecture/BA-003.md`); module repositories stay module-local.
- **Circular imports / stale graph:** Not assessed here; use `graphify-out/GRAPH_REPORT.md` and `graphify path` for relationship checks.

## Anti-Patterns

### Reaching into another module's repository

**What happens:** A service imports `../other-module/repositories/...` to fetch or mutate another domain's data.
**Why it's wrong:** It bypasses that domain's business rules and transaction ownership, contrary to `docs/Architecture/BA-003.md`.
**Do this instead:** Call the peer service or publish a domain event, as in `strus-backend/src/modules/project/services/project.service.ts:13-16` and `strus-backend/src/modules/project/controllers/project.controller.ts:54`.

### Bypassing the transaction owner

**What happens:** A controller or job opens overlapping `prisma.$transaction` calls and passes an outer client into nested work.
**Why it's wrong:** Nested transactions and partial commits are excluded by `docs/Architecture/BA-004.md`.
**Do this instead:** Create one transaction at the use-case boundary and pass `tx` through service and repository (`strus-backend/src/modules/project/controllers/project.controller.ts:44-52` → `strus-backend/src/modules/project/services/project.service.ts:23-28` → `strus-backend/src/modules/project/repositories/project.repository.ts:15-21`).

## Error Handling

**Strategy:** Typed application errors in `strus-backend/src/core/errors/` with centralized Express middleware.

**Patterns:**
- Controllers wrap handler bodies in `try/catch` and delegate to `next` (`strus-backend/src/modules/project/controllers/project.controller.ts:35`).
- `notFoundMiddleware` and `errorMiddleware` are the final `app.use` entries (`strus-backend/src/app.ts:61-63`).
- Frontend maps Axios failures through `strus-frontend/src/lib/api/api-error.ts` and `ApiSuccess`/`ApiFailure` response envelopes.

## Cross-Cutting Concerns

**Logging:** `strus-backend/src/core/logger/` plus request correlation via `strus-backend/src/core/middleware/requestId.middleware.ts` and `requestLogger.middleware.ts`.
**Validation:** Module DTO schemas under `strus-backend/src/modules/*/dtos/`, validators under `strus-backend/src/modules/*/validators/`, shared helper at `strus-backend/src/core/validation/validate.ts`.
**Authentication:** `authenticate` middleware in `strus-backend/src/modules/auth/middleware/auth.middleware.ts`; request user typed in `strus-backend/src/types/express.d.ts:13`; frontend guards in `strus-frontend/src/app/routes/`.
**Rate limiting / plugins:** `strus-backend/src/core/rate-limit/` and `strus-backend/src/core/plugins/`.

---

*Architecture analysis: 2026-11-27*
