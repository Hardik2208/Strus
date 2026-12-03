# Platform audit log database privilege model

This document describes how `platform_audit_logs` is protected at the database
layer, and where that protection stops. It does **not** claim cryptographic
tamper-proofing.

## Roles

| Role | Purpose | Ownership |
| --- | --- | --- |
| `strus_migrator` | Migration and DDL role. Runs `prisma migrate deploy` and owns all platform administration objects. | Owns `platform_audit_logs`, `platform_admins`, the enums and the append-only function/triggers. |
| `strus_app` | Runtime application role used by the API, worker and provisioning CLI (`DATABASE_URL`). | Owns nothing in the platform administration schema. |
| `PUBLIC` | Default PostgreSQL pseudo-role. | No privileges on `platform_audit_logs`. |

In managed PostgreSQL the object owner is the role that ran the migration. If
your provider prevents a dedicated owner role, the owner must still be a role
that the runtime application does not use. The runtime role must never be the
table owner and must never be a superuser.

## Executable role provisioning

The procedure below is executable in this repository. It assumes the target
database already exists and that an administrative connection is available.
Secrets come from the deployment secret manager and are passed as environment
variables or psql variables; they are never committed. Run the commands from
`strus-backend/`, where the SQL files live.

1. Provision the roles and schema-level grants once per environment:

   ```bash
   export STRUS_DATABASE_NAME=strus
   export STRUS_MIGRATOR_PASSWORD='...'   # from the secret manager
   export STRUS_APP_PASSWORD='...'        # from the secret manager

   psql "$ADMIN_DATABASE_URL" \
     -v migrator_user=strus_migrator \
     -v migrator_password="$STRUS_MIGRATOR_PASSWORD" \
     -v app_user=strus_app \
     -v app_password="$STRUS_APP_PASSWORD" \
     -v database_name="$STRUS_DATABASE_NAME" \
     -f scripts/db/bootstrap-platform-admin-roles.sql
   ```

   `$ADMIN_DATABASE_URL` is a superuser or database-owner connection used only
   for this step. Do not give it to the API, worker or CLI. The script issues
   `CREATE/ALTER ROLE ... PASSWORD`, so ensure the target database does not log
   full statements, or use the provider's secret-manager-integrated role
   provisioning instead.

2. Run migrations as the migration role. Set both URLs explicitly:

   ```bash
   export MIGRATION_DATABASE_URL='postgresql://strus_migrator:...@host:5432/strus?schema=public'
   export DATABASE_URL='postgresql://strus_app:...@host:5432/strus?schema=public'

   npm run db:migrate:deploy:migrator
   ```

   The wrapper refuses to run when `MIGRATION_DATABASE_URL` is missing or is
   exactly equal to `DATABASE_URL`. It never prints either URL. `prisma
   migrate deploy` is not a runtime command; the API, worker and provisioning
   CLI start without it. In a compiled deployment, the same wrapper is
   available as `node dist/scripts/migrate-deploy.js`.

3. Apply the runtime grants as the migration/owner role. `psql` does not accept
   Prisma's `?schema=public` query parameter, so use a plain URL:

   ```bash
   export PSQL_MIGRATION_URL="${MIGRATION_DATABASE_URL%%\?*}"

   psql "$PSQL_MIGRATION_URL" \
     -v app_user=strus_app \
     -f scripts/db/apply-platform-admin-runtime-grants.sql
   ```

   Re-run this file after any migration that adds tables. It grants baseline
   DML on product tables, then narrows `platform_audit_logs` and
   `platform_admins` to the privileges listed below. The baseline product-table
   grants are intentionally broad because the existing application uses Prisma
   across every module; narrowing them per module is a separate least-privilege
   exercise outside Phase 2A.

4. Verify the result. Run the first check as `strus_app` and the second as
   `strus_migrator` against a test database:

   ```bash
   export PSQL_APP_URL="${DATABASE_URL%%\?*}"
   export PSQL_MIGRATION_URL="${MIGRATION_DATABASE_URL%%\?*}"

   psql "$PSQL_APP_URL" -v ON_ERROR_STOP=1 \
     -f scripts/db/verify-platform-admin-privileges.sql

   psql "$PSQL_MIGRATION_URL" -v ON_ERROR_STOP=1 \
     -f scripts/db/verify-platform-admin-triggers-as-owner.sql
   ```

   The first script asserts ownership, privileges, trigger state,
   non-superuser status, and that the runtime role cannot disable the trigger,
   replace the function, or change `session_replication_role`. The second
   proves the trigger also rejects the owner's `UPDATE`, `DELETE` and
   `TRUNCATE`.

5. For an existing database whose platform objects were created by another
   role, perform the one-time ownership cutover as a superuser:

   ```bash
   psql "$ADMIN_DATABASE_URL" \
     -v migrator_user=strus_migrator \
     -f scripts/db/take-platform-admin-ownership.sql
   ```

## Deployment separation

| Consumer | Credential | Migrations |
| --- | --- | --- |
| API (`server`) | `DATABASE_URL` = `strus_app` | Never |
| Worker | `DATABASE_URL` = `strus_app` | Never |
| Provisioning CLI | `DATABASE_URL` = `strus_app` | Never |
| One-shot migration job | `MIGRATION_DATABASE_URL` = `strus_migrator` | `npm run db:migrate:deploy:migrator` |
| One-time role bootstrap | `ADMIN_DATABASE_URL` = superuser/owner | Bootstrap SQL only |

The runtime containers must not receive `MIGRATION_DATABASE_URL` or the
migration secret. The migration job must not receive the runtime secret. A
deployment that hands `DATABASE_URL` to `prisma migrate deploy` is using the
runtime credential for DDL and does not follow this model.

## Ownership verification

Run as `strus_app`; every row must show the migration role as owner.

```sql
SELECT relname, pg_get_userbyid(relowner) AS owner
FROM pg_class
WHERE oid IN (
  'public.platform_admins'::regclass,
  'public.platform_audit_logs'::regclass
);

SELECT typname, pg_get_userbyid(typowner) AS owner
FROM pg_type
WHERE oid IN (
  'public."PlatformAdminRole"'::regtype,
  'public."PlatformAdminStatus"'::regtype,
  'public."PlatformAuditActorType"'::regtype,
  'public."PlatformAuditSource"'::regtype,
  'public."PlatformAuditAction"'::regtype
);

SELECT proname, pg_get_userbyid(proowner) AS owner
FROM pg_proc
WHERE oid = 'public.platform_audit_logs_append_only()'::regprocedure;
```

`scripts/db/verify-platform-admin-privileges.sql` performs these checks and
fails if the runtime role owns any of them.

## Required privileges for the runtime role

```sql
-- Schema and enum usage (the runtime role only executes DML).
GRANT USAGE ON SCHEMA public TO strus_app;
GRANT USAGE ON TYPE "PlatformAuditActorType" TO strus_app;
GRANT USAGE ON TYPE "PlatformAuditSource" TO strus_app;
GRANT USAGE ON TYPE "PlatformAuditAction" TO strus_app;
GRANT USAGE ON TYPE "PlatformAdminRole" TO strus_app;
GRANT USAGE ON TYPE "PlatformAdminStatus" TO strus_app;

-- Audit log: append and read only. No update, delete or truncate.
REVOKE ALL ON TABLE "platform_audit_logs" FROM PUBLIC;
REVOKE ALL ON TABLE "platform_audit_logs" FROM strus_app;
GRANT SELECT, INSERT ON TABLE "platform_audit_logs" TO strus_app;

-- Platform administrators need normal DML for status/role transitions, but
-- never DELETE. Rows are revoked, not deleted.
REVOKE ALL ON TABLE "platform_admins" FROM PUBLIC;
REVOKE ALL ON TABLE "platform_admins" FROM strus_app;
GRANT SELECT, INSERT, UPDATE ON TABLE "platform_admins" TO strus_app;

-- Prevent the runtime role from replacing the append-only function or
-- shadowing objects in the schema.
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
REVOKE CREATE ON SCHEMA public FROM strus_app;

-- Make the denial explicit even if a broader grant exists in the environment.
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE "platform_audit_logs" FROM strus_app;
```

`platform_audit_logs` has a UUID primary key, so no sequence grant is required.

## How the runtime role is prevented from disabling protection

The append-only triggers are created by `strus_migrator`:

```sql
CREATE TRIGGER platform_audit_logs_no_update_delete
BEFORE UPDATE OR DELETE ON "platform_audit_logs"
FOR EACH ROW EXECUTE FUNCTION platform_audit_logs_append_only();

CREATE TRIGGER platform_audit_logs_no_truncate
BEFORE TRUNCATE ON "platform_audit_logs"
FOR EACH STATEMENT EXECUTE FUNCTION platform_audit_logs_append_only();
```

`strus_app` cannot weaken this because:

1. It does not own `platform_audit_logs`, and `ALTER TABLE ... DISABLE TRIGGER`
   requires table ownership.
2. It does not own `platform_audit_logs_append_only()`, so it cannot
   `CREATE OR REPLACE FUNCTION` over it.
3. `REVOKE CREATE ON SCHEMA public` prevents it from creating a same-named
   object in a schema earlier on `search_path`.
4. `TRUNCATE` requires the `TRUNCATE` table privilege or ownership; both are
   revoked.
5. `session_replication_role = replica` (which would disable triggers) is
   superuser-only. `strus_app` is not a superuser and is not granted `SET` on
   that parameter.

## Verification

### Deployment validation (run against the real database)

Run as `strus_app` and assert the expected answers:

```sql
-- Must be false: runtime role does not own the audit table.
SELECT pg_get_userbyid(relowner) = current_user
FROM pg_class WHERE oid = 'public.platform_audit_logs'::regclass;

-- Must be true / false exactly as listed.
SELECT
  has_table_privilege(current_user, 'public.platform_audit_logs', 'SELECT') AS can_select,
  has_table_privilege(current_user, 'public.platform_audit_logs', 'INSERT') AS can_insert,
  has_table_privilege(current_user, 'public.platform_audit_logs', 'UPDATE') AS can_update,
  has_table_privilege(current_user, 'public.platform_audit_logs', 'DELETE') AS can_delete,
  has_table_privilege(current_user, 'public.platform_audit_logs', 'TRUNCATE') AS can_truncate;
-- Expected: t, t, f, f, f

-- Both triggers must be enabled (tgenabled = 'O').
SELECT tgname, tgenabled
FROM pg_trigger
WHERE tgrelid = 'public.platform_audit_logs'::regclass
  AND NOT tgisinternal
ORDER BY tgname;
-- Expected: platform_audit_logs_no_truncate | O
--           platform_audit_logs_no_update_delete | O

-- Runtime role must not be a superuser.
SELECT rolsuper FROM pg_roles WHERE rolname = current_user;
-- Expected: f
```

### Integration test expectations

The DB-backed test suite (`tests/platform-admin-audit-integrity.test.ts`)
asserts the behavioral half of the contract:

- `UPDATE`, `DELETE` and `TRUNCATE` on `platform_audit_logs` are rejected.
  When the suite runs as `strus_app`, the rejection is a privilege denial
  before the trigger fires. When it runs as the owner, the rejection is
  `platform_audit_logs is append-only`. The suite accepts either evidence.
- Invalid attribution/status rows are rejected by `CHECK` constraints.
- An application-level audit failure rolls back the paired `PlatformAdmin`
  mutation.
- A database-level audit insert failure rolls back the paired
  `PlatformAdmin` mutation.

Trigger behaviour for the owner is proven separately by
`scripts/db/verify-platform-admin-triggers-as-owner.sql`. The runtime privilege
checks are proven by `scripts/db/verify-platform-admin-privileges.sql`.

If a development or test database uses an owner/superuser role as its runtime
role, the privilege assertions are not meaningful. Run those checks against a
deployed environment that uses the dedicated runtime role.

## Known limitation: the runtime role can UPDATE `platform_admins`

`strus_app` has `SELECT`, `INSERT` and `UPDATE` on `platform_admins` because the
current application performs administrator provisioning through Prisma. A
holder of the runtime database credential can therefore modify an administrator
row with direct SQL, without calling `PlatformAdminProvisioningService` and
without creating an audit row.

This is a real limitation:

- The application service guarantees that an administrator mutation and its
  audit write share one transaction **only when the supported application path
  is used**.
- The database privilege model does **not** independently enforce that pairing
  for arbitrary direct SQL.
- The append-only triggers protect audit history. They do not force an audit
  row to exist for a direct `platform_admins` update.
- `strus_app` can also `INSERT` audit rows directly. Append-only protects
  existing history from alteration and deletion; it does not prevent a
  compromised runtime credential from adding forged entries.

**Phase 2A assessment:** accepted for this phase, with conditions. The runtime
credential is already a high-value secret: whoever holds it can read and modify
most product data. Requiring the migrator or a superuser for every
administrator change would not remove that broader exposure. The current
model still prevents the runtime role from deleting administrators, deleting or
altering audit history, disabling triggers, replacing the trigger function, or
changing `session_replication_role`. The limitation must not be described as
database-enforced audit pairing.

This is not acceptable if the threat model includes a malicious holder of the
runtime credential who must not be able to change platform administrators
silently. That threat model requires a stronger design: a narrower DML role,
`SECURITY DEFINER` procedures that write both rows, or external monitoring of
`platform_admins` changes against audit rows. None of those are implemented in
Phase 2A.

Follow-ups that reduce detection gaps without changing the persistence layer:

- Alert on `platform_admins` changes that have no corresponding audit row in
  the same time window.
- Ship audit rows to external immutable storage with separate credentials.
- Add a database audit trigger that records direct `platform_admins` changes
  into a separate operator-only table if the threat model requires it.

## Protection layers, stated plainly

| Layer | What it guarantees | What it does not |
| --- | --- | --- |
| Application | Only create/read repository methods exist. Mutations and audit writes share one transaction on the supported path. Metadata is validated and bounded. | Does not stop direct SQL, and does not prevent a direct `platform_admins` update from skipping the audit row. |
| Database | FKs, `CHECK` constraints, append-only triggers, least-privilege grants, and no runtime `DELETE` on administrators or audit rows. | A database owner/superuser can disable triggers or alter grants. The runtime role has `UPDATE` on `platform_admins`, so audit pairing is not enforced for arbitrary SQL. This is a guardrail, not tamper evidence. |
| External immutable storage | Not implemented. Recommended follow-up: ship audit rows to WORM/SIEM storage with separate credentials. | Not claimed. |

If a database owner disables a trigger or drops it, that action is outside the
application and database guardrails and must be treated as a break-glass DBA
event. True tamper evidence requires external immutable copies.

A dated record of the execution against a disposable PostgreSQL 16 database is
in `docs/security/platform-admin-verification-2026-12-02.md`.
