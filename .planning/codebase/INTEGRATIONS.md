# External Integrations

**Analysis Date:** 2026-11-27

## APIs & External Services

**Internal REST API:**
- Backend exposes `/api/v1/*` from `strus-backend/src/app.ts` (health, auth, users, workspaces, project, agreement, execution, dashboard, communication, events, negotiation, disputes, action requests).
- Frontend consumes REST with Axios in `strus-frontend/src/lib/api/api-client.ts`; base URL comes from `VITE_API_BASE_URL` in `strus-frontend/src/lib/config/env.ts`.
- Live API behavior is documented in `docs/API/*.md` (start with `docs/API/authentication.md`, `docs/API/communication.md`, `docs/API/userProfile.md`, `docs/API/workspace.md`).

**File Storage / Media:**
- Cloudinary SDK `cloudinary` ^2.10.0 — binary uploads and deletion.
  - Config: `strus-backend/src/core/storage/cloudinary.ts`.
  - Adapter: `strus-backend/src/core/storage/cloudinary.service.ts` (`upload_stream`, `destroy`).
  - Consumers: avatars (`strus-backend/src/modules/users/services/avatar.service.ts`), project assets (`strus-backend/src/modules/execution/services/project-asset.service.ts`), submissions (`strus-backend/src/modules/execution/services/submission.service.ts`), message attachments (`strus-backend/src/modules/communication/services/message-attachment.service.ts`).
  - Contract: backend-mediated uploads only; frontend never uploads directly (`docs/API/userProfile.md`, `docs/API/communication.md`).
  - Auth env names: `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` (`strus-backend/src/core/config/schema.ts`).

**Identity Provider:**
- Google Identity via `google-auth-library` ^10.9.0 — verifies client ID tokens; `strus-backend/src/modules/auth/oauth/google.service.ts`.
- OAuth2Client with client id/secret/callback is created in `strus-backend/src/modules/auth/oauth/google.client.ts`; login route is `POST /auth/google` in `strus-backend/src/modules/auth/oauth/google.routes.ts`.
- Env names: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL` (backend), `VITE_GOOGLE_CLIENT_ID` (frontend).

**Email / SMTP:**
- Nodemailer ^9.0.3 — verification OTP delivery and SMTP startup check (`strus-backend/src/modules/auth/utils/mail.util.ts`, `strus-backend/src/modules/auth/services/email.service.ts`).
- Env names: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `EMAIL_VERIFICATION_OTP_EXPIRY_MINUTES`.

**Payments / Escrow:**
- Razorpay is part of Graphify-recorded architecture intent as the payment/escrow gateway boundary (`graphify-out/GRAPH_REPORT.md`, Graphify-retained `docs/Architecture/BA-002.md` and `docs/Architecture/BA-013.md`; those source files are deleted in the working tree).
- No Razorpay SDK, env var, webhook, or API call exists in the live source or `strus-backend/src/core/config/schema.ts`. Treat it as a documented boundary, not an implemented integration.

## Data Storage

**Databases:**
- PostgreSQL via Prisma ^7.8.0 with `PrismaPg` adapter and `pg` `Pool` — `strus-backend/src/core/database/prisma.ts`.
- Connection env: `DATABASE_URL`; migration workflow documented in `strus-backend/README.md` and `README.md`.
- Local/prod Compose services: `docker-compose.yml`, `docker-compose.prod.yml`; dev uses `prisma db push`, prod uses a separate `migrate` service running `prisma migrate deploy`.

**File Storage:**
- Cloudinary for binaries; PostgreSQL stores URL/public ID/metadata (see `docs/API/userProfile.md`, `docs/API/communication.md`).

**Caching:**
- Redis via `redis` client for cache-aside reads, signup/login-attempt/password-reset keys and OTP flows (`strus-backend/src/core/cache/redis.ts`, `strus-backend/src/modules/auth/constants/redis.keys.ts`, `strus-backend/src/modules/auth/services/registration-cache.service.ts`, `strus-backend/src/modules/auth/cache/forgot-password-cache.service.ts`).
- Env: `REDIS_URL`. Redis is documented as a read/performance layer, not source of truth (`docs/API/userProfile.md`, `docs/API/agreement.md`).

**Queues / Jobs:**
- BullMQ via an `ioredis` connection with `maxRetriesPerRequest: null` (`strus-backend/src/core/queues/bull.ts`).
- Queue `event-processing` / job `create-event`: `strus-backend/src/core/queues/queue.constants.ts`, `strus-backend/src/core/queues/queues/event.queue.ts`.
- Worker: `strus-backend/src/core/queues/workers/event.worker.ts`; separate script `npm run worker` in `strus-backend/package.json`.
- Periodic scheduler uses an in-process hourly `setInterval` (`strus-backend/src/modules/execution/jobs/execution.scheduler.ts`).

**Realtime:**
- Socket.IO server attached to the Node HTTP server in `strus-backend/src/server.ts` and `strus-backend/src/core/socket/socket.ts`.
- Frontend client with token auth, websocket/polling transports, and event dedupe in `strus-frontend/src/core/realtime/socket-manager.ts`.
- Realtime behavior is documented in `docs/API/communication.md`, `docs/API/agreement.md`, `docs/API/workspace.md`.

## Authentication & Identity

**Auth Provider:**
- Custom JWT + refresh-token sessions with `jsonwebtoken` and `bcrypt` (`strus-backend/src/modules/auth/utils/jwt.util.ts`, `strus-backend/src/modules/auth/services/session.service.ts`, `strus-backend/src/modules/auth/utils/password.util.ts`).
- Google OAuth ID-token login (`strus-backend/src/modules/auth/oauth/google.service.ts`) and email OTP verification (`strus-backend/src/modules/auth/services/email.service.ts`).
- JWT secrets and cookie/security env names are in `strus-backend/src/core/config/schema.ts`: `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `JWT_RESET_SECRET`, `JWT_ACCESS_EXPIRES_IN`, `JWT_REFRESH_EXPIRES_IN`, `COOKIE_SECRET`.
- CORS allows `FRONTEND_URL` with credentials (`strus-backend/src/core/plugins/cors.ts`); Socket.IO CORS is configured with `origin: "*"` (`strus-backend/src/core/socket/socket.ts`).

## Monitoring & Observability

**Error Tracking:**
- No external APM/error-tracking service detected (no Sentry/Datadog-style SDK in manifests).

**Logs:**
- Pino for structured logs; `pino-pretty` in development (`strus-backend/src/core/logger/logger.ts`).
- Health endpoint `GET /api/v1/health` in `strus-backend/src/routes/health.routes.ts`.

## CI/CD & Deployment

**Hosting:**
- Backend Docker image from `strus-backend/Dockerfile` (`node:22-alpine`).
- Dev/prod orchestration from `docker-compose.yml` and `docker-compose.prod.yml`; see `README.md`.
- Graphify records Cloudflare/Nginx-era deployment intent in `graphify-out/GRAPH_REPORT.md`; no live Nginx config or frontend production image is present.

**CI Pipeline:**
- No `.github/workflows/*` or other CI config detected in the working tree.

## Environment Configuration

**Required env vars:**
- Backend: `NODE_ENV`, `HOST`, `PORT`, `APP_NAME`, `APP_URL`, `API_PREFIX`, `DATABASE_URL`, `REDIS_URL`, `JWT_*`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL`, `SMTP_*`, `BCRYPT_ROUNDS`, `COOKIE_SECRET`, `FRONTEND_URL`, `CLOUDINARY_*` (`strus-backend/src/core/config/schema.ts`).
- Frontend: `VITE_API_BASE_URL`, `VITE_GOOGLE_CLIENT_ID` (`strus-frontend/src/lib/config/env.ts`).
- Compose env injection and service health checks: `docker-compose.yml`, `docker-compose.prod.yml`.

**Secrets location:**
- Local `.env` files exist at `strus-backend/.env`, `strus-frontend/.env`; `strus-backend/.env.example` exists. Contents are not quoted here.
- No in-repo secret-manager client detected; Graphify-retained deployment docs mention external secret managers, but no implementation is present in the working tree.

## Webhooks & Callbacks

**Incoming:**
- No webhook receiver endpoints detected.
- `GOOGLE_CALLBACK_URL` is configured for the OAuth client (`strus-backend/src/modules/auth/oauth/google.client.ts`), but the active login endpoint consumes a client-provided ID token; no browser callback route was found.

**Outgoing:**
- Outbound provider calls: Cloudinary upload/delete, Google token verification, SMTP email delivery.
- No outgoing webhook dispatcher detected; realtime updates use Socket.IO, not HTTP webhooks.

**Reference note:**
- Authoritative context lives in `docs/API/` (present) and Graphify-retained `docs/Architecture/BA-*.md`, `docs/Canonical-Domain-Model/`, and `docs/Database Design/` (deleted in working tree). Query `graphify-out/GRAPH_REPORT.md` and the Graphify index first, then read scoped lines from `docs/API/`. Do not restore the deleted docs.

---

*Integration audit: 2026-11-27*
