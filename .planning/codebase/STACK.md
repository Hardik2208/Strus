# Technology Stack

**Analysis Date:** 2026-11-27

## Languages

**Primary:**
- TypeScript ^6.0.3 (backend) and ~6.0.2 (frontend) — all application code; see `strus-backend/package.json` and `strus-frontend/package.json`.
- Node.js 22+ — runtime declared by `strus-backend/package.json` engines and `strus-backend/Dockerfile` (`node:22-alpine`).

**Secondary:**
- JavaScript — Vite config and local tooling (`strus-frontend/vite.config.ts`, `strus-frontend/scratch.cjs`).
- JSON/YAML — manifests and Compose deployment config (`strus-backend/package.json`, `docker-compose.yml`, `docker-compose.prod.yml`).

## Runtime

**Environment:**
- Backend: Node.js >=22.0.0, ESM (`"type": "module"`), entry `strus-backend/src/server.ts`, production `dist/server.js` via `npm start`.
- Frontend: Vite dev server and static build (`vite`, `vite build`) from `strus-frontend/package.json`.
- Local infrastructure: Docker Compose stack with PostgreSQL, Redis, and backend services in `docker-compose.yml`.

**Package Manager:**
- npm — README and scripts use npm (`README.md`, `strus-backend/README.md`).
- Lockfiles: `strus-backend/package-lock.json`, `strus-frontend/package-lock.json` (present).

## Frameworks

**Core:**
- Express ^5.2.1 — **active HTTP framework**: `const app = express()` in `strus-backend/src/app.ts`; routers under `/api/v1`.
- Fastify ^5.9.0 — declared in `strus-backend/package.json` and named in `strus-backend/README.md`, but no `fastify` import exists in `strus-backend/src`; use Express patterns when changing the live app.
- React ^19.2.8 + Vite ^8.2.0 — frontend runtime/build; `strus-frontend/package.json`, `strus-frontend/vite.config.ts`.
- Socket.IO ^4.8.3 (backend/frontend) — realtime transport; see `INTEGRATIONS.md`.

**Testing:**
- Not detected — no test script, test runner config, or `*.test.*` / `*.spec.*` files found in `strus-backend` or `strus-frontend`.

**Build/Dev:**
- Backend: `tsx watch src/server.ts`, `tsc`, ESLint, Prettier (`strus-backend/package.json`).
- Frontend: `vite`, `tsc -b && vite build`, Oxlint (`strus-frontend/package.json`).
- Containers: `strus-backend/Dockerfile`, `docker-compose.yml`, `docker-compose.prod.yml`.

## Key Dependencies

**Critical:**
- `@prisma/client` / `prisma` ^7.8.0 + `@prisma/adapter-pg` ^7.8.0 + `pg` ^8.22.0 — PostgreSQL data access (`strus-backend/src/core/database/prisma.ts`).
- `redis` ^6.1.0 and `ioredis` ^5.11.1 — cache/session keys and BullMQ connection (`strus-backend/src/core/cache/redis.ts`, `strus-backend/src/core/queues/bull.ts`).
- `bullmq` ^5.81.2 — event queue/worker (`strus-backend/src/core/queues/queues/event.queue.ts`, `strus-backend/src/core/queues/workers/event.worker.ts`).
- `express` ^5.2.1 — HTTP routing and middleware (`strus-backend/src/app.ts`).
- `socket.io` ^4.8.3 / `socket.io-client` ^4.8.3 — backend events and frontend realtime client (`strus-backend/src/core/socket/socket.ts`, `strus-frontend/src/core/realtime/socket-manager.ts`).
- `zod` ^4.4.3 — environment and request validation (`strus-backend/src/core/config/schema.ts`).
- `axios` ^1.19.0, `@tanstack/react-query` ^5.102.1, `zustand` ^5.0.15, `react-router-dom` ^7.18.2 — frontend API state, routing, and client state (`strus-frontend/package.json`).

**Infrastructure:**
- `helmet`, `cors`, `compression`, `cookie-parser`, `morgan` — HTTP middleware packages in `strus-backend/package.json`; active middleware wiring in `strus-backend/src/app.ts` and `strus-backend/src/core/plugins/`.
- `jsonwebtoken`, `bcrypt`, `google-auth-library`, `nodemailer` — authentication and provider integrations; see `INTEGRATIONS.md`.
- `cloudinary`, `multer`, `file-type` — file upload pipeline; see `INTEGRATIONS.md`.
- `pino` / `pino-pretty` — structured logs (`strus-backend/src/core/logger/logger.ts`).
- `node-cron` ^4.6.0 is declared, but no `node-cron` import was found; the active scheduler uses `setInterval` in `strus-backend/src/modules/execution/jobs/execution.scheduler.ts`.

## Configuration

**Environment:**
- Backend loads `.env` via `dotenv` and validates with Zod in `strus-backend/src/core/config/env.ts` and `strus-backend/src/core/config/schema.ts`.
- Frontend uses `import.meta.env` in `strus-frontend/src/lib/config/env.ts` (`VITE_API_BASE_URL`, `VITE_GOOGLE_CLIENT_ID`).
- `.env` files are present in `strus-backend/` and `strus-frontend/`; `strus-backend/.env.example` is present. Values are intentionally not quoted here.
- Compose injects environment into backend/migrate services; see `docker-compose.yml` and `docker-compose.prod.yml`.

**Build:**
- `strus-frontend/vite.config.ts`, frontend `tsconfig*.json`, `strus-backend/tsconfig.json`, `strus-backend/package.json`, `strus-backend/Dockerfile`.

## Platform Requirements

**Development:**
- Node.js 22+, npm, Docker/Docker Compose for PostgreSQL and Redis.
- Start from root with `docker compose up --build` (`README.md`), or run packages separately with `npm run dev`.

**Production:**
- Backend is containerized; `docker-compose.prod.yml` adds a one-shot `migrate` service running `prisma migrate deploy` before backend startup (`strus-backend/README.md`).
- No frontend production Dockerfile, CI workflow, or live Nginx config was found in the working tree.
- Graphify-recorded topology notes Cloudflare (future) → Nginx → Docker → Fastify; live `strus-backend/src/app.ts` uses Express. See `graphify-out/GRAPH_REPORT.md` for recorded architecture context.

**Authoritative references:**
- Workflow/navigation: `AGENTS.md`, `graphify-out/GRAPH_REPORT.md`.
- Manifests/READMEs: `README.md`, `strus-backend/README.md`, `strus-frontend/README.md`, `strus-backend/package.json`, `strus-frontend/package.json`.
- Live API contracts: `docs/API/*.md`.

---

*Stack analysis: 2026-11-27*
