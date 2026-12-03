-- Platform administration foundation.
--
-- This migration is additive: it creates new enums, tables, indexes and
-- constraints. It does not alter users, disputes, action requests, execution
-- or any other existing domain table.
--
-- Database privilege model (see docs/security/platform-admin-audit-privileges.md):
--   * migration/owner role: creates these objects and owns platform_audit_logs.
--   * runtime application role: SELECT, INSERT on platform_audit_logs only.
--     UPDATE, DELETE and TRUNCATE must be revoked.
--   * append-only triggers below reject UPDATE/DELETE/TRUNCATE for every role,
--     including the owner, unless a DBA explicitly disables them (break-glass).

-- CreateEnum
CREATE TYPE "PlatformAdminRole" AS ENUM ('PLATFORM_SUPER_ADMIN', 'PLATFORM_ADMIN', 'PLATFORM_REVIEWER');

-- CreateEnum
CREATE TYPE "PlatformAdminStatus" AS ENUM ('ACTIVE', 'SUSPENDED', 'REVOKED');

-- CreateEnum
CREATE TYPE "PlatformAuditActorType" AS ENUM ('PLATFORM_ADMIN', 'CLI_OPERATOR', 'SYSTEM');

-- CreateEnum
CREATE TYPE "PlatformAuditSource" AS ENUM ('ADMIN_API', 'PROVISIONING_CLI', 'SYSTEM_JOB');

-- CreateEnum
CREATE TYPE "PlatformAuditAction" AS ENUM (
  'ADMIN_BOOTSTRAPPED',
  'ADMIN_PROVISIONED',
  'ADMIN_ROLE_CHANGED',
  'ADMIN_SUSPENDED',
  'ADMIN_RESTORED',
  'ADMIN_REVOKED',
  'ADMIN_REGRANTED'
);

-- CreateTable
CREATE TABLE "platform_admins" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" "PlatformAdminRole" NOT NULL,
    "status" "PlatformAdminStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_by_id" UUID,
    "suspended_at" TIMESTAMP(3),
    "revoked_at" TIMESTAMP(3),
    "last_role_changed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "platform_admins_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "platform_audit_logs" (
    "id" UUID NOT NULL,
    "actor_type" "PlatformAuditActorType" NOT NULL,
    "actor_admin_id" UUID,
    "declared_operator" VARCHAR(128),
    "source" "PlatformAuditSource" NOT NULL,
    "target_admin_id" UUID,
    "target_user_id" UUID,
    "action" "PlatformAuditAction" NOT NULL,
    "metadata" JSONB,
    "request_id" UUID,
    "ip_address" VARCHAR(45),
    "user_agent" VARCHAR(512),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "platform_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "platform_admins_user_id_key" ON "platform_admins"("user_id");

-- CreateIndex
CREATE INDEX "platform_admins_role_status_idx" ON "platform_admins"("role", "status");

-- CreateIndex
CREATE INDEX "platform_admins_status_idx" ON "platform_admins"("status");

-- CreateIndex
CREATE INDEX "platform_audit_logs_created_at_idx" ON "platform_audit_logs"("created_at" DESC);

-- CreateIndex
CREATE INDEX "platform_audit_logs_actor_type_created_at_idx" ON "platform_audit_logs"("actor_type", "created_at" DESC);

-- CreateIndex
CREATE INDEX "platform_audit_logs_source_created_at_idx" ON "platform_audit_logs"("source", "created_at" DESC);

-- CreateIndex
CREATE INDEX "platform_audit_logs_actor_admin_id_created_at_idx" ON "platform_audit_logs"("actor_admin_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "platform_audit_logs_target_admin_id_created_at_idx" ON "platform_audit_logs"("target_admin_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "platform_audit_logs_target_user_id_idx" ON "platform_audit_logs"("target_user_id");

-- CreateIndex
CREATE INDEX "platform_audit_logs_action_idx" ON "platform_audit_logs"("action");

-- AddForeignKey
ALTER TABLE "platform_admins" ADD CONSTRAINT "platform_admins_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "platform_admins" ADD CONSTRAINT "platform_admins_created_by_id_fkey"
  FOREIGN KEY ("created_by_id") REFERENCES "platform_admins"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "platform_audit_logs" ADD CONSTRAINT "platform_audit_logs_actor_admin_id_fkey"
  FOREIGN KEY ("actor_admin_id") REFERENCES "platform_admins"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "platform_audit_logs" ADD CONSTRAINT "platform_audit_logs_target_admin_id_fkey"
  FOREIGN KEY ("target_admin_id") REFERENCES "platform_admins"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- PlatformAdmin status/timestamp consistency
ALTER TABLE "platform_admins" ADD CONSTRAINT "platform_admins_status_timestamps_check" CHECK (
  ("status" = 'ACTIVE'    AND "suspended_at" IS NULL     AND "revoked_at" IS NULL)
  OR ("status" = 'SUSPENDED' AND "suspended_at" IS NOT NULL AND "revoked_at" IS NULL)
  OR ("status" = 'REVOKED'   AND "suspended_at" IS NULL     AND "revoked_at" IS NOT NULL)
);

-- Audit actor attribution consistency
ALTER TABLE "platform_audit_logs" ADD CONSTRAINT "platform_audit_logs_actor_check" CHECK (
  ("actor_type" = 'PLATFORM_ADMIN' AND "actor_admin_id" IS NOT NULL AND "declared_operator" IS NULL)
  OR ("actor_type" = 'CLI_OPERATOR' AND "actor_admin_id" IS NULL AND "declared_operator" IS NOT NULL)
  OR ("actor_type" = 'SYSTEM' AND "actor_admin_id" IS NULL AND "declared_operator" IS NULL)
);

ALTER TABLE "platform_audit_logs" ADD CONSTRAINT "platform_audit_logs_source_check" CHECK (
  ("actor_type" = 'PLATFORM_ADMIN' AND "source" = 'ADMIN_API')
  OR ("actor_type" = 'CLI_OPERATOR' AND "source" = 'PROVISIONING_CLI')
  OR ("actor_type" = 'SYSTEM' AND "source" = 'SYSTEM_JOB')
);

-- Operator handles must be pseudonymous labels, never emails or free text.
ALTER TABLE "platform_audit_logs" ADD CONSTRAINT "platform_audit_logs_operator_check" CHECK (
  "declared_operator" IS NULL
  OR "declared_operator" ~ '^[a-z0-9][a-z0-9._:-]{0,127}$'
);

-- Metadata is a bounded flat object.
ALTER TABLE "platform_audit_logs" ADD CONSTRAINT "platform_audit_logs_metadata_check" CHECK (
  "metadata" IS NULL
  OR (jsonb_typeof("metadata") = 'object' AND pg_column_size("metadata") <= 8192)
);

-- Append-only enforcement. This is a database-level guard, not cryptographic
-- tamper-proofing. A database superuser can disable the trigger; true tamper
-- evidence requires shipping audit rows to external immutable storage.
CREATE OR REPLACE FUNCTION platform_audit_logs_append_only()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'platform_audit_logs is append-only';
END;
$$;

CREATE TRIGGER platform_audit_logs_no_update_delete
BEFORE UPDATE OR DELETE ON "platform_audit_logs"
FOR EACH ROW EXECUTE FUNCTION platform_audit_logs_append_only();

CREATE TRIGGER platform_audit_logs_no_truncate
BEFORE TRUNCATE ON "platform_audit_logs"
FOR EACH STATEMENT EXECUTE FUNCTION platform_audit_logs_append_only();
