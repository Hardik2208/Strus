-- Prove the append-only triggers also reject the table owner.
--
-- Run this as the migration/owner role against a test database:
--
--   psql "$MIGRATION_DATABASE_URL" -v ON_ERROR_STOP=1 \
--     -f scripts/db/verify-platform-admin-triggers-as-owner.sql
--
-- The whole file runs in one transaction and rolls back, including the fixture
-- audit row. Do not run this against production: it intentionally attempts
-- UPDATE, DELETE and TRUNCATE on the audit table.

\set ON_ERROR_STOP on

BEGIN;

CREATE TEMP TABLE _verify_audit_fixture (id uuid) ON COMMIT DROP;

WITH inserted AS (
  INSERT INTO public.platform_audit_logs (
    id,
    actor_type,
    source,
    action,
    metadata
  )
  VALUES (
    gen_random_uuid(),
    'SYSTEM',
    'SYSTEM_JOB',
    'ADMIN_PROVISIONED',
    '{"reason":"trigger verification"}'::jsonb
  )
  RETURNING id
)
INSERT INTO _verify_audit_fixture (id)
SELECT id FROM inserted;

DO $verify$
DECLARE
  fixture_id uuid;
BEGIN
  SELECT id INTO fixture_id FROM _verify_audit_fixture;

  BEGIN
    UPDATE public.platform_audit_logs
    SET action = 'ADMIN_PROVISIONED'
    WHERE id = fixture_id;
    RAISE EXCEPTION 'UPDATE was not rejected';
  EXCEPTION
    WHEN OTHERS THEN
      IF SQLERRM NOT LIKE '%append-only%' THEN
        RAISE;
      END IF;
  END;

  BEGIN
    DELETE FROM public.platform_audit_logs WHERE id = fixture_id;
    RAISE EXCEPTION 'DELETE was not rejected';
  EXCEPTION
    WHEN OTHERS THEN
      IF SQLERRM NOT LIKE '%append-only%' THEN
        RAISE;
      END IF;
  END;

  BEGIN
    TRUNCATE TABLE public.platform_audit_logs;
    RAISE EXCEPTION 'TRUNCATE was not rejected';
  EXCEPTION
    WHEN OTHERS THEN
      IF SQLERRM NOT LIKE '%append-only%' THEN
        RAISE;
      END IF;
  END;

  RAISE NOTICE 'Append-only triggers rejected UPDATE, DELETE and TRUNCATE for the owner.';
END
$verify$;

ROLLBACK;
