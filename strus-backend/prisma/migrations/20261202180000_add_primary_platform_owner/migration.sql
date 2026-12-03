-- Phase 2E: primary platform owner designation and protection.
--
-- Additive only. Existing platform administrator rows keep their role and
-- status and receive is_primary_owner = false. No existing row is selected as
-- the owner automatically. An operator must explicitly designate an existing,
-- active PLATFORM_SUPER_ADMIN through the provisioning CLI.
--
-- Database guarantees:
--   * At most one row can be the primary owner (partial unique index).
--   * A designated owner cannot be demoted, suspended, revoked, deleted or
--     have its user identity changed by an ordinary UPDATE/DELETE.
--   * is_primary_owner can only be set true while the transaction carries the
--     explicit designation setting used by the trusted CLI path.
--   * Audit append-only triggers from the Phase 2A migration remain in force.

-- AlterEnum
ALTER TYPE "PlatformAuditAction" ADD VALUE 'ADMIN_OWNER_DESIGNATED';

-- AlterTable
ALTER TABLE "platform_admins"
  ADD COLUMN "is_primary_owner" BOOLEAN NOT NULL DEFAULT false;

-- At most one designated primary owner. The index also serves lookups by the
-- (already rare) owner flag.
CREATE UNIQUE INDEX "platform_admins_single_primary_owner_key"
  ON "platform_admins" ("is_primary_owner")
  WHERE "is_primary_owner" = true;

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

CREATE TRIGGER platform_admins_protect_primary_owner
BEFORE INSERT OR UPDATE OR DELETE ON "platform_admins"
FOR EACH ROW EXECUTE FUNCTION platform_admins_protect_primary_owner();
