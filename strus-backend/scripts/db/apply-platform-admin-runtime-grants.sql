-- Apply runtime privileges after migrations have completed.
--
-- Run this as the migration/owner role:
--
--   psql "$MIGRATION_DATABASE_URL" \
--     -v app_user=strus_app \
--     -f scripts/db/apply-platform-admin-runtime-grants.sql
--
-- The baseline grants let the runtime role operate the existing product
-- tables. The platform administration tables are then narrowed explicitly.
-- Re-run this file after every migration that adds tables.

\set ON_ERROR_STOP on

\if :{?app_user}
\else
  \echo 'app_user is required'
  SELECT 1 / 0;
\endif

-- Baseline DML for product tables and sequences. Schema-level USAGE and
-- CREATE denial are applied by bootstrap-platform-admin-roles.sql, which must
-- run as a role that can modify the public schema.


GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO :"app_user";
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO :"app_user";

-- The Prisma migration ledger is operational metadata, not application data.
REVOKE ALL ON TABLE public."_prisma_migrations" FROM :"app_user";

-- Audit log: append and read only.
REVOKE ALL ON TABLE public.platform_audit_logs FROM PUBLIC;
REVOKE ALL ON TABLE public.platform_audit_logs FROM :"app_user";
GRANT SELECT, INSERT ON TABLE public.platform_audit_logs TO :"app_user";

-- Administrators: DML for status/role transitions, never DELETE. Rows are
-- revoked, not deleted. See the known limitation in
-- docs/security/platform-admin-audit-privileges.md: this UPDATE privilege is
-- required by the current Prisma-based provisioning path and does not by
-- itself enforce audit pairing.
--
-- is_primary_owner is excluded from the runtime UPDATE grant: only the
-- trusted migration/owner role may designate the primary owner. This is
-- defense in depth on top of the trigger's current_user check.
REVOKE ALL ON TABLE public.platform_admins FROM PUBLIC;
REVOKE ALL ON TABLE public.platform_admins FROM :"app_user";
GRANT SELECT, INSERT ON TABLE public.platform_admins TO :"app_user";
GRANT UPDATE (role, status, suspended_at, revoked_at, last_role_changed_at, created_by_id) ON TABLE public.platform_admins TO :"app_user";

-- Explicit denials even if a broader grant exists in the environment.
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE public.platform_audit_logs FROM :"app_user";
REVOKE DELETE, TRUNCATE ON TABLE public.platform_admins FROM :"app_user";

-- The runtime role may use the platform enums. The migration role owns them,
-- so this file must run as the migration/owner role after migrations.
SELECT format(
  'GRANT USAGE ON TYPE public.%I TO %I',
  type_row.typname,
  :'app_user'
)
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

\echo 'Platform administration runtime grants applied.'
