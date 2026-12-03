-- Phase 2E: secure primary owner designation authorization.
--
-- The previous trigger (20261202180000_add_primary_platform_owner) authorized
-- is_primary_owner designation solely through the custom GUC
-- strus.primary_owner_designation. Custom PostgreSQL GUCs can be set by ANY
-- role via SET/SET LOCAL, and the runtime role holds UPDATE on platform_admins,
-- so the GUC is not an authorization boundary.
--
-- This migration replaces the trigger function so that designation (setting
-- is_primary_owner = true on a row that was not previously the owner) requires
-- current_user = 'strus_migrator', the dedicated migration/owner role. The
-- runtime application role (strus_app) can never designate, replace, demote,
-- suspend, revoke or delete the primary owner through ordinary SQL.
--
-- Additive only: creates a new migration that redefines the trigger function.
-- No data is modified.

CREATE OR REPLACE FUNCTION platform_admins_protect_primary_owner()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  designation_enabled text;
BEGIN
  designation_enabled :=
    current_setting('strus.primary_owner_designation', true);

  IF TG_OP = 'INSERT' THEN
    IF NEW."is_primary_owner" THEN
      -- Designation requires the trusted migration role. The GUC is kept as a
      -- belt-and-suspenders check only; it is not an authorization boundary.
      IF current_user <> 'strus_migrator' THEN
        RAISE EXCEPTION
          'The primary platform owner can only be designated through the trusted provisioning path';
      END IF;

      IF COALESCE(designation_enabled, '') <> 'on' THEN
        RAISE EXCEPTION
          'The primary platform owner can only be designated through the trusted provisioning path';
      END IF;

      IF NEW."role" <> 'PLATFORM_SUPER_ADMIN'
         OR NEW."status" <> 'ACTIVE' THEN
        RAISE EXCEPTION
          'The primary platform owner must be an active platform super administrator';
      END IF;
    END IF;

    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF OLD."is_primary_owner" THEN
      RAISE EXCEPTION
        'The primary platform owner cannot be deleted';
    END IF;

    RETURN OLD;
  END IF;

  -- UPDATE
  IF OLD."is_primary_owner" THEN
    IF NEW."is_primary_owner" IS DISTINCT FROM true
       OR NEW."user_id" IS DISTINCT FROM OLD."user_id"
       OR NEW."role" IS DISTINCT FROM OLD."role"
       OR NEW."status" IS DISTINCT FROM OLD."status"
       OR NEW."id" IS DISTINCT FROM OLD."id" THEN
      RAISE EXCEPTION
        'The primary platform owner cannot be demoted, suspended, revoked, replaced or deleted';
    END IF;
  END IF;

  IF NEW."is_primary_owner" AND NOT OLD."is_primary_owner" THEN
    -- Transitioning to primary owner requires the trusted migration role.
    IF current_user <> 'strus_migrator' THEN
      RAISE EXCEPTION
        'The primary platform owner can only be designated through the trusted provisioning path';
    END IF;

    IF COALESCE(designation_enabled, '') <> 'on' THEN
      RAISE EXCEPTION
        'The primary platform owner can only be designated through the trusted provisioning path';
    END IF;

    IF NEW."role" <> 'PLATFORM_SUPER_ADMIN'
       OR NEW."status" <> 'ACTIVE' THEN
      RAISE EXCEPTION
        'The primary platform owner must be an active platform super administrator';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;
