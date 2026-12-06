# Strus Backend — Operational Runbook

This runbook describes how to operate the Strus backend: required
configuration, health semantics, worker lifecycle, dependency outage behavior,
logging, backup/restore, migrations, dead-letter recovery, and rollback.

It documents only infrastructure that exists in this repository. There is no
Kubernetes, Prometheus, or external monitoring stack configured here.

---

## 1. Processes

| Process | Entrypoint | Purpose |
| --- | --- | --- |
| API | `npm start` (`dist/server.js`) | HTTP API, Socket.IO, in-process outbox dispatcher, schedulers |
| Worker | `npm run worker` (`src/core/queues/workers/outbox.worker.ts`) | Standalone outbox dispatcher + legacy BullMQ event worker |
| Migration | `npm run db:migrate:deploy` | One-shot schema migration (run before the API starts) |

The API and worker are separate processes. Both may run multiple instances.
The outbox dispatcher is safe to run concurrently because it claims work with
`FOR UPDATE SKIP LOCKED`.

---

## 2. Required environment variables

All values are validated at startup by `src/core/config/schema.ts`. The process
exits if any required value is missing or malformed.

### Always required

| Variable | Notes |
| --- | --- |
| `NODE_ENV` | `development`, `test`, or `production` |
| `HOST`, `PORT` | Bind address and port |
| `APP_NAME`, `APP_URL` | Display name and public URL |
| `API_PREFIX` | Defaults to `/api/v1` |
| `DATABASE_URL` | PostgreSQL connection string (runtime role) |
| `REDIS_URL` | Redis connection string |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `JWT_RESET_SECRET` | ≥ 32 chars |
| `JWT_ACCESS_EXPIRES_IN`, `JWT_REFRESH_EXPIRES_IN` | e.g. `15m`, `30d` |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL` | Google OAuth |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Email |
| `BCRYPT_ROUNDS` | 10–16 |
| `COOKIE_SECRET` | ≥ 32 chars |
| `FRONTEND_URL` | CORS allowlist origin |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Storage |

### Optional

| Variable | Default | Notes |
| --- | --- | --- |
| `ADMIN_FRONTEND_URL` | — | Added to the CORS allowlist when the admin console is deployed |
| `CLOUDINARY_AUTH_TOKEN_KEY` | — | 32 hex chars; **required in production** for signed delivery URLs. Generate with `openssl rand -hex 16`. Startup fails in production when missing. |
| `SHADOW_DATABASE_URL` | — | Only for `prisma migrate dev` |
| `DATABASE_POOL_MAX` | `20` | Per-instance pool size |
| `DATABASE_POOL_MIN` | `5` | Idle connections |
| `DATABASE_POOL_IDLE_TIMEOUT` | `30000` | ms |
| `DATABASE_POOL_CONNECTION_TIMEOUT` | `5000` | ms |
| `MIGRATION_DATABASE_URL` | — | Dedicated migration role; required by `db:migrate:deploy:migrator` |

### Environment differences

| Concern | Local | Staging / Production |
| --- | --- | --- |
| Database | Docker Compose `postgres` service | Managed PostgreSQL; runtime role ≠ owner |
| Redis | Docker Compose `redis` service | Managed Redis |
| Migrations | `prisma db push` (dev only) | `npm run db:migrate:deploy:migrator` with `MIGRATION_DATABASE_URL` |
| Pool size | Default 20 | Divide the connection budget across instances |
| Secrets | `.env` file | Secret manager; never committed |

---

## 3. Health endpoint semantics

| Endpoint | Meaning | Status codes |
| --- | --- | --- |
| `GET /api/v1/health/live` | Liveness: the process is alive | `200` always |
| `GET /api/v1/health` | Backwards-compatible liveness | `200` always |
| `GET /api/v1/health/ready` | Readiness: PostgreSQL and Redis are reachable | `200` ready, `503` not ready |

Readiness checks run `SELECT 1` against PostgreSQL and `PING` against Redis
concurrently with a 2-second timeout. The response contains only `up`/`down`
per dependency — never connection strings or internal errors.

Use `/live` for container liveness probes and `/ready` for load-balancer
readiness. Do not route traffic to an instance whose `/ready` returns `503`.

---

## 4. Worker startup and shutdown

Start the worker with `npm run worker` (or `node dist/core/queues/workers/outbox.worker.js`
in production). It:

1. Connects Redis.
2. Starts the legacy BullMQ event worker (drain-only).
3. Starts the durable outbox dispatcher (1.5s tick).
4. On `SIGINT`/`SIGTERM`: stops the dispatcher, closes the worker, closes Redis,
   then exits.

The worker is idempotent. Restarting it is safe; in-flight outbox rows are
reclaimed after the 5-minute stale `PROCESSING` window.

### Worker metrics

`GET /api/v1/admin/workers/metrics` (platform administrator only) returns:

```json
{
  "queue": { "waiting": 0, "active": 0, "completed": 0, "failed": 0, "delayed": 0 },
  "worker": {
    "state": "ready",
    "lastSuccessAt": "2026-12-06T12:00:00.000Z",
    "lastFailureAt": null,
    "completed": 0,
    "failed": 0,
    "retries": 0
  }
}
```

Queue counts come from BullMQ (Redis). Worker state and counters are written to
Redis by the worker, so they survive worker restarts. No user IDs, secrets, or
message content are exposed.

---

## 5. Dependency outage behavior

### PostgreSQL unavailable

- `/ready` returns `503` with `database: "down"`.
- Authenticated requests fail because sessions and data are read from PostgreSQL.
- The outbox dispatcher cannot claim work; it logs the failure and retries on
  the next tick.
- Recovery is automatic once PostgreSQL returns.

### Redis unavailable

- `/ready` returns `503` with `redis: "down"`.
- Cache reads/writes fail closed: cache helpers log and fall through to
  PostgreSQL, so authorization and data reads remain correct.
- Rate limiting and Socket.IO pub/sub degrade. The API still serves requests.
- The outbox dispatcher continues (it uses PostgreSQL, not Redis).
- Recovery is automatic once Redis returns.

PostgreSQL is always authoritative. Redis is never the source of truth for
authentication, authorization, or session validity.

---

## 6. Logging and correlation fields

Logs are structured JSON (Pino). In development they are pretty-printed.

### Request log fields

| Field | Meaning |
| --- | --- |
| `requestId` | Correlation id, also returned in the `x-request-id` response header |
| `method` | HTTP method |
| `route` | Route template (e.g. `/api/v1/users/:userId`), not the raw URL |
| `status` | HTTP status code |
| `durationMs` | Total request duration |
| `dbQueryCount` | Number of Prisma operations in the request |
| `dbDurationMs` | Aggregate Prisma time |
| `redisOpCount` | Number of Redis commands in the request |
| `redisDurationMs` | Aggregate Redis time |
| `errorClass` | `AppError`, `ZodError`, `MulterError`, `BodyParserError`, `UnknownError` |
| `errorCode` | Application error code |

### Error logs

Error logs include `requestId`, `errorClass`, `errorCode`, and (for `AppError`)
`statusCode`, `message`, `details`, and `stack`.

### Worker logs

Worker logs include `component` (`event-worker`, `redis`, `bullmq`),
`operation`, `jobId`, `jobName`, and `err`.

### Redaction

Logs never include authorization headers, cookies, tokens, passwords, signed
URLs, or private message contents. Do not add such fields.

---

## 7. Backup and restore

### Backup

1. Take a PostgreSQL logical backup:
   ```bash
   pg_dump "$DATABASE_URL" --format=custom --file=strus-$(date +%F).dump
   ```
2. Store the dump in the environment's encrypted backup location.
3. Redis holds only caches and ephemeral coordination state; it does not need a
   backup. Losing Redis is recoverable (caches repopulate, sessions live in
   PostgreSQL).

### Restore

1. Restore into a **separate rehearsal database** first:
   ```bash
   pg_restore --clean --if-exists --dbname="$REHEARSAL_DATABASE_URL" strus-YYYY-MM-DD.dump
   ```
2. Run `npm run db:migrate:status` against the rehearsal copy.
3. Verify application smoke tests against the rehearsal copy.
4. Only then restore into production during a maintenance window.

---

## 8. Migration procedure

1. Back up the database (section 7).
2. Rehearse on a restored copy.
3. Apply migrations with the dedicated migration role:
   ```bash
   DATABASE_URL="$APP_DATABASE_URL" \
   MIGRATION_DATABASE_URL="$MIGRATOR_DATABASE_URL" \
     npm run db:migrate:deploy:migrator
   ```
4. Verify `npm run db:migrate:status` reports no pending migrations.
5. Deploy the API and worker.

Never use `prisma db push` outside local development. Never edit, rename, or
reorder committed migrations.

---

## 9. Dead-letter recovery

Durable event work lives in `outbox_messages`:

| Status | Meaning |
| --- | --- |
| `PENDING` | Waiting to be claimed |
| `PROCESSING` | Claimed by a worker (reclaimed after 5 minutes if stale) |
| `COMPLETED` | Delivered |
| `FAILED` | Transient failure; retried with exponential backoff |
| `DEAD` | Exhausted `maxAttempts`; requires operator action |

### Inspect dead letters

```sql
SELECT id, kind, aggregate_type, aggregate_id, attempts, max_attempts, last_error, created_at
FROM outbox_messages
WHERE status = 'DEAD'
ORDER BY created_at DESC;
```

### Recover a dead letter

After fixing the root cause, reset the row for another attempt. The safe,
auditable path is the replay script (dry-run by default):

```bash
# Inventory only
npx tsx scripts/replay-dead-outbox.ts

# Replay every DEAD message
npx tsx scripts/replay-dead-outbox.ts --execute --confirm

# Replay a single message
npx tsx scripts/replay-dead-outbox.ts --id <uuid> --execute --confirm
```

The script resets `status = 'PENDING'`, `attempts = 0`, and
`next_attempt_at = NOW()`; it never deletes rows. The equivalent SQL is:

```sql
UPDATE outbox_messages
SET status = 'PENDING', attempts = 0, next_attempt_at = NOW()
WHERE id = '<id>';
```

The dispatcher will pick it up on the next tick. Processing is idempotent
(`dedupeKey` is unique and notification delivery uses `skipDuplicates`), so a
replay cannot create duplicate user-visible notifications.

---

## 9a. Legacy private-asset migration

Legacy avatars and message attachments were uploaded as public Cloudinary
assets. The API no longer returns their permanent URLs, but the assets remain
publicly reachable until they are re-uploaded as authenticated resources.

Both scripts are **dry-run by default** and require `--execute --confirm`:

```bash
# Inventory (safe)
npx tsx scripts/migrate-legacy-avatars.ts
npx tsx scripts/migrate-legacy-message-attachments.ts

# Execute after reviewing the inventory and obtaining approval
npx tsx scripts/migrate-legacy-avatars.ts --execute --confirm
npx tsx scripts/migrate-legacy-message-attachments.ts --execute --confirm
```

Each script:

1. Re-uploads the asset as an authenticated Cloudinary resource.
2. Verifies the new asset exists and a signed URL can be generated.
3. Updates the database row only after verification.
4. Deletes the old public asset only after the database update commits.
5. Records per-row failures and exits non-zero; re-running is safe.

`CLOUDINARY_AUTH_TOKEN_KEY` must be set before execution, otherwise signed-URL
verification fails closed. Do not run these against production without a
reviewed dry-run and explicit operator approval.

---

## 9b. Primary owner designation

The platform administrator API is restricted to the single designated primary
owner. Designation is a trusted CLI operation that must connect as the
migration role (`strus_migrator`); the runtime role cannot designate an owner.

```bash
MIGRATION_DATABASE_URL="$MIGRATOR_DATABASE_URL" \
  npm run platform:admin -- designate \
  --email owner@example.com \
  --operator oncall-sre \
  --reason "initial platform owner" \
  --confirm
```

Prerequisites:

- The target user must already be an active `PLATFORM_SUPER_ADMIN`.
- `MIGRATION_DATABASE_URL` must connect as `strus_migrator`.
- The database trigger rejects designation from any other role.

The primary owner is permanent: it cannot be demoted, suspended, revoked,
replaced or deleted through ordinary SQL or the API. Reassigning ownership
requires a documented break-glass database operation.

---

## 10. Deployment rollback

1. Stop routing traffic to the new instances (readiness will fail if they are
   unhealthy).
2. Redeploy the previous application image. The API and worker are stateless;
   rolling back the image is safe.
3. **Do not roll back migrations automatically.** Migrations are forward-only.
   If a migration must be undone, restore from the pre-migration backup
   (section 7) or write a new forward migration.
4. Verify `/api/v1/health/ready` returns `200` and the worker metrics show
   `state: "ready"`.

### Rollback of the legacy BullMQ event queue

The BullMQ event queue has no producers (the outbox is authoritative). The
worker drains any historical jobs. Removing the queue is a future cleanup and
requires confirming the queue is empty first.
