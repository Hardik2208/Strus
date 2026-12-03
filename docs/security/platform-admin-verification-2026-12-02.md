# Phase 2A platform administration verification record

Date: 2026-12-02
Scope: Platform administration foundation only. No product workflow, dispute,
execution, submission, negotiation or Action Request code was involved.

## Environment

Verification ran against a disposable, isolated PostgreSQL 16 container and a
disposable Redis 7 container. Both were created for this run, listened only on
`127.0.0.1` on non-default ports, used generated passwords held outside the
repository, and were removed afterwards. The configured development/production
database was not used and no migration was applied to it.

- Database: PostgreSQL 16, fresh empty database.
- Roles: `strus_migrator` (migration/owner), `strus_app` (runtime), plus the
  container's `postgres` administrator used only for role bootstrap.
- Migration applied: all nine migrations, including
  `20261202120000_add_platform_admin`, using
  `npm run db:migrate:deploy:migrator`.
- Runtime tests connected as `strus_app`.

## Commands executed

```bash
# 1. Roles and schema grants (administrator connection, one time)
psql "$ADMIN_DATABASE_URL" \
  -v migrator_user=strus_migrator \
  -v migrator_password="$STRUS_MIGRATOR_PASSWORD" \
  -v app_user=strus_app \
  -v app_password="$STRUS_APP_PASSWORD" \
  -v database_name="$STRUS_DATABASE_NAME" \
  -f scripts/db/bootstrap-platform-admin-roles.sql

# 2. Migrations with the dedicated credential
DATABASE_URL="$APP_DATABASE_URL" \
MIGRATION_DATABASE_URL="$MIGRATOR_DATABASE_URL" \
  npm run db:migrate:deploy:migrator

# 3. Runtime grants
psql "$PSQL_MIGRATION_URL" \
  -v app_user=strus_app \
  -f scripts/db/apply-platform-admin-runtime-grants.sql

# 4. Runtime privilege and denial checks
psql "$PSQL_APP_URL" -v ON_ERROR_STOP=1 \
  -f scripts/db/verify-platform-admin-privileges.sql

# 5. Owner trigger checks
psql "$PSQL_MIGRATION_URL" -v ON_ERROR_STOP=1 \
  -f scripts/db/verify-platform-admin-triggers-as-owner.sql

# 6. Integration suites as the runtime role
STRUS_ADMIN_INTEGRATION=1 \
DATABASE_URL="$APP_DATABASE_URL" \
REDIS_URL="$REDIS_URL" \
  npx tsx --test \
    tests/platform-admin-policy.test.ts \
    tests/platform-admin-audit-integrity.test.ts \
    tests/platform-admin-provisioning.test.ts \
    tests/platform-admin-authorization.test.ts
```

## Ownership results

Run as `strus_app`:

| Object | Owner |
| --- | --- |
| `platform_admins` | `strus_migrator` |
| `platform_audit_logs` | `strus_migrator` |
| `PlatformAdminRole` | `strus_migrator` |
| `PlatformAdminStatus` | `strus_migrator` |
| `PlatformAuditActorType` | `strus_migrator` |
| `PlatformAuditSource` | `strus_migrator` |
| `PlatformAuditAction` | `strus_migrator` |
| `platform_audit_logs_append_only()` | `strus_migrator` |

`current_user` was `strus_app`. `rolsuper` was `f`.

## Privilege results

Run as `strus_app`:

| Table | SELECT | INSERT | UPDATE | DELETE | TRUNCATE |
| --- | --- | --- | --- | --- | --- |
| `platform_audit_logs` | yes | yes | no | no | no |
| `platform_admins` | yes | yes | yes | no | no |

Both append-only triggers existed and were enabled (`tgenabled = 'O'`).

The runtime-role denial checks passed:

- `ALTER TABLE ... DISABLE TRIGGER` was denied.
- `CREATE OR REPLACE FUNCTION platform_audit_logs_append_only()` was denied.
- `set_config('session_replication_role', 'replica', ...)` was denied.
- Direct `UPDATE`, `DELETE` and `TRUNCATE` on `platform_audit_logs` were denied.
- `_prisma_migrations` denied both `SELECT` and `INSERT` to `strus_app`.

Run as `strus_migrator`, the owner trigger checks passed: `UPDATE`, `DELETE`
and `TRUNCATE` on `platform_audit_logs` each raised
`platform_audit_logs is append-only`. The check ran inside a transaction and
was rolled back.

## Migration separation results

| Check | Result |
| --- | --- |
| `MIGRATION_DATABASE_URL` missing | Refused, exit 1 |
| `MIGRATION_DATABASE_URL` equal to `DATABASE_URL` | Refused, exit 1 |
| `npx prisma migrate deploy` with the `strus_app` URL | Failed: `permission denied for table _prisma_migrations` |
| `npx prisma migrate deploy` with the `strus_migrator` URL | Applied all nine migrations successfully |

## Integration test results

| Suite | Tests | Passed | Failed | Skipped |
| --- | --- | --- | --- | --- |
| `platform-admin-policy.test.ts` | 19 | 19 | 0 | 0 |
| `platform-admin-audit-integrity.test.ts` | 10 | 10 | 0 | 0 |
| `platform-admin-provisioning.test.ts` | 10 | 10 | 0 | 0 |
| `platform-admin-authorization.test.ts` | 9 | 9 | 0 | 0 |
| **Total** | **48** | **48** | **0** | **0** |

The audit suite now includes a direct database-level rollback check: an
administrator insert followed by an audit insert that violates
`platform_audit_logs_actor_check` leaves no administrator row.

## Known limitation demonstrated

Run as `strus_app`, inside a transaction that was rolled back:

```text
UPDATE 1
 audit_before | audit_after | no_audit_row_written
--------------+-------------+----------------------
           26 |          26 | t
```

A direct `UPDATE platform_admins` succeeded and wrote no audit row. This is the
documented Phase 2A limitation: application-level pairing is guaranteed only on
the supported `PlatformAdminProvisioningService` path. The database does not
independently enforce it for arbitrary SQL because the runtime role has
`UPDATE` on `platform_admins`.

The runtime role can also `INSERT` audit rows directly. Append-only prevents
alteration or deletion of existing audit history, not the creation of forged
entries by a compromised runtime credential.

## Issues found and fixed during verification

1. `PlatformAdminRepository.lockGovernance` used `$queryRaw` with
   `pg_advisory_xact_lock`, which returns `void`. Prisma could not deserialize
   the column, so every provisioning mutation failed. Fixed by casting the
   result to `text`.
2. The authorization test generated the same email for the fixture owner and
   the workspace `OWNER` member. Fixed by using distinct labels.
3. The audit-integrity tests assumed a privileged role for trigger error
   messages. They now accept either the append-only trigger message or a
   privilege denial, because the least-privilege runtime role is denied before
   the trigger fires. Owner-level trigger behavior is proven separately.
4. The provisioning retention test now accepts `permission denied` for
   `platform_admins.DELETE` as well as a foreign-key failure; both prove that
   the row is retained.

## Not verified

- Role provisioning on the actual managed PostgreSQL provider, including
  whether its administrator role can create roles and whether `public` schema
  ownership matches the documented model.
- Actual production ownership and grants. The verification used a fresh local
  database where `strus_migrator` created every object.
- Secrets management, credential rotation and deployment job isolation in the
  real deployment system.
- External immutable audit storage (WORM/SIEM). Not implemented.
- Detection of a malicious holder of the runtime credential who updates
  `platform_admins` directly and skips the audit row.
- The full application test suite under `strus_app`. Only the four Phase 2A
  suites were run against the least-privilege role.
- Dispute administration, ruling catalogue, `DISPUTE_TERMINATED`, user
  restriction management, approval workflows and the admin frontend.
