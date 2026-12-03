# Strus

## Local development

From the repository root:

```bash
docker compose up --build
```

`docker-compose.yml` is the development stack. It bind-mounts the backend
source and runs `prisma generate`, `prisma db push`, and the development
server. The `db push` step is a local schema synchronization convenience and
must not be used in production.

### Admin console

`strus-admin` is a separate Vite application and is not part of the Compose
stack. Run it independently:

```bash
cd strus-admin
cp .env.example .env
npm install
npm run dev
```

It listens on `http://localhost:5174` and talks to the same backend. Add
`ADMIN_FRONTEND_URL=http://localhost:5174` to `strus-backend/.env` for CORS.
See `strus-admin/README.md` for scope, authentication and deployment notes.

## Production / staging

Use the production override:

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d
```

The override adds a one-shot `migrate` service that runs
`prisma migrate deploy` before the backend starts. The backend startup command
does not mutate the database schema; `prisma db push` remains a dev-only
convenience and is never used to migrate production data.

### Migration and deployment note

Baseline an existing database from a backup and check status with
`npm run db:migrate:status` from `strus-backend`. Production migrations must be
rehearsed against a restored copy first, including the existing-data upgrade
path, rollback/forward recovery, and `_prisma_migrations` reconciliation;
reconcile that table only outside dev and never to hide a failed migration.

See `strus-backend/README.md` for migration and adoption procedures.

## Health checks

Health routes are mounted at `${API_PREFIX}/health` (`/api/v1/health` by
default) and require no authentication:

| Route | Purpose | Dependencies checked |
|-------|---------|----------------------|
| `GET /api/v1/health`, `GET /api/v1/health/live`, `GET /api/v1/health/health` | Liveness (legacy aliases included) | None |
| `GET /api/v1/health/ready` | Readiness | PostgreSQL (`SELECT 1`) and Redis (`ping`), each with a 2s timeout |

Readiness returns `200` with `checks: { database: "up", redis: "up" }` when both
required dependencies respond, and `503` with `status: "not_ready"` otherwise.
Optional providers (SMTP, Google, Cloudinary) are deliberately excluded. Use
`/live` for process restarts and `/ready` for traffic admission.
