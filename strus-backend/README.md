# Strus Backend

Backend service for Strus.

## Tech Stack

- Node.js
- Fastify
- TypeScript
- PostgreSQL
- Prisma
- Redis

## Development

```bash
npm install
npm run dev
```

The root `docker-compose.yml` is a local development stack. Its backend
command runs `prisma generate`, then `prisma db push`, then the dev server.
That `db push` step is a development-only schema synchronization convenience;
it does not create migration records and must not be used in production.

## Database migrations

The committed migration history is the source of truth for all non-local
environments.

```bash
npm run db:generate        # regenerate the Prisma client
npm run db:migrate:status  # inspect applied/pending migrations
npm run db:migrate:deploy  # apply pending migrations (production/staging)
```

Create a forward-only migration for every schema change:

```bash
npx prisma migrate dev --name <descriptive_name>
```

Do not edit, rename, delete, or reorder existing migration directories.

For any non-local rollout, baseline from a backup: restore a rehearsal copy,
run `npm run db:migrate:status`, and rehearse the existing-data upgrade path
plus rollback/forward recovery before touching the real database. Any
`_prisma_migrations` reconciliation (`npm run db:migrate:resolve`) belongs to
that rehearsal process outside dev; never use it to suppress a failed
migration.

### Existing databases adopted into Prisma Migrate

An existing database whose schema already matches `prisma/schema.prisma` can
be adopted without replaying DDL:

1. Back up the database and restore a separate rehearsal copy.
2. Verify the rehearsal copy matches the schema and preserves its data.
3. On the rehearsal copy only, mark the already-represented migrations applied:

   ```bash
   npm run db:migrate:status
   npm run db:migrate:resolve -- --applied <migration_name>
   ```

4. Re-run `npm run db:migrate:status` and confirm the database is up to date.
5. Repeat on the real database only after explicit approval.

Never mark a migration applied merely to suppress an error.

## Production

Use the production override from the repository root:

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d
```

The `migrate` service runs `prisma migrate deploy` and exits. The backend
starts only after that service completes successfully, and its startup command
does not run `prisma db push` or any other schema-mutating command.

## Environment validation

Environment variables are parsed at startup and invalid values stop the
process. Placeholder secrets (`replace-with...`, `your-...`, `placeholder`,
`xxx`, `dummy`, `example`, or 16+ zeroes) are rejected for secrets, URLs must
use the expected scheme (`http(s)`, `postgresql://`/`postgres://`,
`redis://`/`rediss://`), and `API_PREFIX` must start with `/`, have no trailing
slash, and contain no query string. `API_PREFIX` defaults to `/api/v1` and is
used for every backend route mount, including health checks.
`SHADOW_DATABASE_URL` is optional and only used by Prisma for local migration
diffing. `CLOUDINARY_AUTH_TOKEN_KEY` is optional, must be 32 hexadecimal
characters when set, and an all-zero key is rejected; signed delivery URLs
fail closed when it is unset. SMTP, Google, and Cloudinary credentials are
validated at boot but are not contacted by the readiness check.

## CORS and browser origins

The HTTP API and Socket.IO share one explicit origin allowlist:

| Variable | Purpose |
| --- | --- |
| `FRONTEND_URL` | Main Strus application origin (required) |
| `ADMIN_FRONTEND_URL` | Independently deployed admin console origin (optional) |

Local development:

```env
FRONTEND_URL=http://localhost:5173
ADMIN_FRONTEND_URL=http://localhost:5174
```

Production, using separate deployed domains:

```env
FRONTEND_URL=https://app.example.com
ADMIN_FRONTEND_URL=https://admin.example.com
```

Use scheme plus host (and port in development) only. Do not include a path,
trailing slash, wildcard, or comma-separated list. Both origins are allowed
simultaneously; requests from any other browser origin receive no
`Access-Control-Allow-Origin` header and are blocked by the browser. The
backend never reflects arbitrary origins.

Allowed methods are `GET`, `HEAD`, `POST`, `PUT`, `PATCH`, `DELETE` and
`OPTIONS`. Allowed request headers are `Content-Type` and `Authorization`.
Preflight responses are cached for 10 minutes. Authentication uses bearer
tokens in the `Authorization` header rather than cookies, so
`Access-Control-Allow-Credentials` is not enabled. Socket.IO uses the same
allowlist, methods and headers instead of a wildcard or its own separate
configuration.
