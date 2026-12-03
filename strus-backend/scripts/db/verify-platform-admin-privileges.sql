-- Verify the runtime role's platform-administration privileges.
--
-- Run this connected as the runtime role (strus_app):
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
--     -f scripts/db/verify-platform-admin-privileges.sql
--
-- The script raises an exception if any expectation fails. It also proves the
-- runtime role cannot weaken the append-only protection. Trigger behaviour for
-- the owner is proven separately by
-- verify-platform-admin-triggers-as-owner.sql.

\set ON_ERROR_STOP on

\echo ''
\echo '== Runtime role identity =='
SELECT
  current_user AS runtime_role,
  current_database() AS database,
  (SELECT rolsuper FROM pg_roles WHERE rolname = current_user) AS is_superuser;

\echo '== Ownership (expected: migration role, never the runtime role) =='
SELECT
  relation.relname AS object,
  pg_get_userbyid(relation.relowner) AS owner
FROM pg_class AS relation
WHERE relation.oid IN (
  'public.platform_admins'::regclass,
  'public.platform_audit_logs'::regclass
)
ORDER BY relation.relname;

SELECT
  type_row.typname AS object,
  pg_get_userbyid(type_row.typowner) AS owner
FROM pg_type AS type_row
WHERE type_row.oid IN (
  'public."PlatformAdminRole"'::regtype,
  'public."PlatformAdminStatus"'::regtype,
  'public."PlatformAuditActorType"'::regtype,
  'public."PlatformAuditSource"'::regtype,
  'public."PlatformAuditAction"'::regtype
)
ORDER BY type_row.typname;

SELECT
  procedure_row.proname AS object,
  pg_get_userbyid(procedure_row.proowner) AS owner
FROM pg_proc AS procedure_row
WHERE procedure_row.oid =
  'public.platform_audit_logs_append_only()'::regprocedure;

\echo '== Effective privileges =='
SELECT
  has_table_privilege(current_user, 'public.platform_audit_logs', 'SELECT') AS audit_select,
  has_table_privilege(current_user, 'public.platform_audit_logs', 'INSERT') AS audit_insert,
  has_table_privilege(current_user, 'public.platform_audit_logs', 'UPDATE') AS audit_update,
  has_table_privilege(current_user, 'public.platform_audit_logs', 'DELETE') AS audit_delete,
  has_table_privilege(current_user, 'public.platform_audit_logs', 'TRUNCATE') AS audit_truncate,
  has_table_privilege(current_user, 'public.platform_admins', 'SELECT') AS admin_select,
  has_table_privilege(current_user, 'public.platform_admins', 'INSERT') AS admin_insert,
  has_table_privilege(current_user, 'public.platform_admins', 'UPDATE') AS admin_update,
  has_table_privilege(current_user, 'public.platform_admins', 'DELETE') AS admin_delete,
  has_table_privilege(current_user, 'public.platform_admins', 'TRUNCATE') AS admin_truncate;

\echo '== Append-only triggers =='
SELECT
  trigger_row.tgname,
  trigger_row.tgenabled::text AS enabled
FROM pg_trigger AS trigger_row
WHERE trigger_row.tgrelid = 'public.platform_audit_logs'::regclass
  AND NOT trigger_row.tgisinternal
ORDER BY trigger_row.tgname;

DO $verify$
DECLARE
  runtime_role text := current_user;
  object_owner text;
BEGIN
  IF (SELECT rolsuper FROM pg_roles WHERE rolname = runtime_role) THEN
    RAISE EXCEPTION 'runtime role % is a superuser', runtime_role;
  END IF;

  SELECT pg_get_userbyid(relowner) INTO object_owner
  FROM pg_class WHERE oid = 'public.platform_audit_logs'::regclass;
  IF object_owner = runtime_role THEN
    RAISE EXCEPTION 'runtime role owns platform_audit_logs';
  END IF;

  SELECT pg_get_userbyid(relowner) INTO object_owner
  FROM pg_class WHERE oid = 'public.platform_admins'::regclass;
  IF object_owner = runtime_role THEN
    RAISE EXCEPTION 'runtime role owns platform_admins';
  END IF;

  SELECT pg_get_userbyid(proowner) INTO object_owner
  FROM pg_proc WHERE oid =
    'public.platform_audit_logs_append_only()'::regprocedure;
  IF object_owner = runtime_role THEN
    RAISE EXCEPTION 'runtime role owns the append-only function';
  END IF;

  IF NOT has_table_privilege(runtime_role, 'public.platform_audit_logs', 'SELECT') THEN
    RAISE EXCEPTION 'runtime role cannot SELECT platform_audit_logs';
  END IF;
  IF NOT has_table_privilege(runtime_role, 'public.platform_audit_logs', 'INSERT') THEN
    RAISE EXCEPTION 'runtime role cannot INSERT platform_audit_logs';
  END IF;
  IF has_table_privilege(runtime_role, 'public.platform_audit_logs', 'UPDATE') THEN
    RAISE EXCEPTION 'runtime role can UPDATE platform_audit_logs';
  END IF;
  IF has_table_privilege(runtime_role, 'public.platform_audit_logs', 'DELETE') THEN
    RAISE EXCEPTION 'runtime role can DELETE platform_audit_logs';
  END IF;
  IF has_table_privilege(runtime_role, 'public.platform_audit_logs', 'TRUNCATE') THEN
    RAISE EXCEPTION 'runtime role can TRUNCATE platform_audit_logs';
  END IF;

  IF NOT has_table_privilege(runtime_role, 'public.platform_admins', 'SELECT') THEN
    RAISE EXCEPTION 'runtime role cannot SELECT platform_admins';
  END IF;
  IF NOT has_table_privilege(runtime_role, 'public.platform_admins', 'INSERT') THEN
    RAISE EXCEPTION 'runtime role cannot INSERT platform_admins';
  END IF;
  IF NOT has_table_privilege(runtime_role, 'public.platform_admins', 'UPDATE') THEN
    RAISE EXCEPTION 'runtime role cannot UPDATE platform_admins';
  END IF;
  IF has_table_privilege(runtime_role, 'public.platform_admins', 'DELETE') THEN
    RAISE EXCEPTION 'runtime role can DELETE platform_admins';
  END IF;
  IF has_table_privilege(runtime_role, 'public.platform_admins', 'TRUNCATE') THEN
    RAISE EXCEPTION 'runtime role can TRUNCATE platform_admins';
  END IF;

  IF (
    SELECT count(*)
    FROM pg_trigger
    WHERE tgrelid = 'public.platform_audit_logs'::regclass
      AND NOT tgisinternal
      AND tgenabled = 'O'
  ) <> 2 THEN
    RAISE EXCEPTION 'append-only triggers are missing or disabled';
  END IF;

  RAISE NOTICE 'Ownership and privilege assertions passed.';
END
$verify$;

\echo '== Runtime role cannot weaken append-only protection =='
DO $verify$
BEGIN
  BEGIN
    EXECUTE 'ALTER TABLE public.platform_audit_logs DISABLE TRIGGER platform_audit_logs_no_update_delete';
    RAISE EXCEPTION 'runtime role disabled an append-only trigger';
  EXCEPTION
    WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    EXECUTE $sql$
      CREATE OR REPLACE FUNCTION public.platform_audit_logs_append_only()
      RETURNS trigger LANGUAGE plpgsql AS $body$
      BEGIN RAISE EXCEPTION 'tampered'; END;
      $body$
    $sql$;
    RAISE EXCEPTION 'runtime role replaced the append-only function';
  EXCEPTION
    WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM set_config('session_replication_role', 'replica', true);
    RAISE EXCEPTION 'runtime role set session_replication_role';
  EXCEPTION
    WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    UPDATE public.platform_audit_logs
    SET action = 'ADMIN_PROVISIONED'
    WHERE false;
    RAISE EXCEPTION 'runtime role can UPDATE platform_audit_logs';
  EXCEPTION
    WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    DELETE FROM public.platform_audit_logs WHERE false;
    RAISE EXCEPTION 'runtime role can DELETE platform_audit_logs';
  EXCEPTION
    WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    TRUNCATE TABLE public.platform_audit_logs;
    RAISE EXCEPTION 'runtime role can TRUNCATE platform_audit_logs';
  EXCEPTION
    WHEN insufficient_privilege THEN NULL;
  END;

  RAISE NOTICE 'All runtime-role denial checks passed.';
END
$verify$;

\echo ''
\echo 'Runtime privilege verification completed successfully.'
