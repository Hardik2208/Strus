-- One-time ownership cutover for an existing database.
--
-- Run this as a superuser only when the platform administration objects were
-- created by a different role than the one that will run future migrations.
-- A fresh deployment does not need this file: running Prisma migrations as
-- strus_migrator makes it the owner automatically.
--
--   psql "$ADMIN_DATABASE_URL" \
--     -v migrator_user=strus_migrator \
--     -f scripts/db/take-platform-admin-ownership.sql

\set ON_ERROR_STOP on

\if :{?migrator_user}
\else
  \echo 'migrator_user is required'
  SELECT 1 / 0;
\endif

BEGIN;

SELECT format('ALTER TABLE public.%I OWNER TO %I', relation.relname, :'migrator_user')
FROM pg_class AS relation
JOIN pg_namespace AS namespace_row
  ON namespace_row.oid = relation.relnamespace
WHERE namespace_row.nspname = 'public'
  AND relation.relname IN ('platform_admins', 'platform_audit_logs')
\gexec

SELECT format('ALTER TYPE public.%I OWNER TO %I', type_row.typname, :'migrator_user')
FROM pg_type AS type_row
JOIN pg_namespace AS namespace_row
  ON namespace_row.oid = type_row.typnamespace
WHERE namespace_row.nspname = 'public'
  AND type_row.typname IN (
    'PlatformAdminRole',
    'PlatformAdminStatus',
    'PlatformAuditActorType',
    'PlatformAuditSource',
    'PlatformAuditAction'
  )
\gexec

SELECT format(
  'ALTER FUNCTION public.%I() OWNER TO %I',
  procedure_row.proname,
  :'migrator_user'
)
FROM pg_proc AS procedure_row
JOIN pg_namespace AS namespace_row
  ON namespace_row.oid = procedure_row.pronamespace
WHERE namespace_row.nspname = 'public'
  AND procedure_row.proname = 'platform_audit_logs_append_only'
\gexec

COMMIT;

\echo 'Platform administration object ownership reassigned.'
