-- Phase 2C: user management administration.
--
-- Additive only. Existing audit rows and administrator actions are untouched.
-- New values are appended to PlatformAuditAction; no value is renamed or
-- removed. The users index supports the stable, server-side user listing order.
--
-- Append-only triggers on platform_audit_logs remain in force.

-- AlterEnum
ALTER TYPE "PlatformAuditAction" ADD VALUE 'USER_SUSPENDED';
ALTER TYPE "PlatformAuditAction" ADD VALUE 'USER_REACTIVATED';

-- CreateIndex
CREATE INDEX "users_created_at_id_idx" ON "users"("created_at" DESC, "id" DESC);
