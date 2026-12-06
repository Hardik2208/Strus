/**
 * Test helper: trusted primary-owner designation.
 *
 * The database trigger only permits `is_primary_owner = true` when the
 * connection's `current_user` is the dedicated migration role
 * (`strus_migrator`). Tests must exercise the real trusted path rather than
 * bypassing the trigger with superuser SQL.
 *
 * This helper:
 *   1. Ensures the `strus_migrator` role exists in the disposable test
 *      database (role creation is test infrastructure, not a trigger bypass).
 *   2. Grants it the DML privileges the designation transaction needs.
 *   3. Returns a Prisma client connected as `strus_migrator`.
 *
 * The designation itself still runs through
 * `PlatformAdminProvisioningService.designatePrimaryOwner`, so the trigger,
 * the singleton constraint, and the audit trail are all exercised.
 */

import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

import { prisma } from "../../src/core/database/prisma.js";
import { PrismaClient } from "../../src/generated/prisma/client.js";
import { PlatformAdminProvisioningService } from "../../src/modules/admin/services/platform-admin-provisioning.service.js";

const MIGRATOR_ROLE = "strus_migrator";
const MIGRATOR_PASSWORD = "strus_migrator_test_password";

function migratorConnectionString(): string {
  const base = process.env.DATABASE_URL;

  if (!base) {
    throw new Error("DATABASE_URL is required for the migrator test helper.");
  }

  // Replace the userinfo segment with the migrator credentials.
  return base.replace(
    /\/\/[^@/]+@/,
    `//${MIGRATOR_ROLE}:${MIGRATOR_PASSWORD}@`
  );
}

/**
 * Create the migrator role and grant it the privileges the designation
 * transaction requires. Idempotent and safe to call from every test file.
 */
export async function ensureMigratorRole(): Promise<void> {
  await prisma.$executeRawUnsafe(`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_roles WHERE rolname = '${MIGRATOR_ROLE}'
      ) THEN
        CREATE ROLE ${MIGRATOR_ROLE}
          LOGIN PASSWORD '${MIGRATOR_PASSWORD}'
          NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
      END IF;
    END
    $$;
  `);

  await prisma.$executeRawUnsafe(
    `GRANT CONNECT ON DATABASE ${currentDatabase()} TO ${MIGRATOR_ROLE}`
  );
  await prisma.$executeRawUnsafe(
    `GRANT USAGE ON SCHEMA public TO ${MIGRATOR_ROLE}`
  );
  await prisma.$executeRawUnsafe(
    `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${MIGRATOR_ROLE}`
  );
  await prisma.$executeRawUnsafe(
    `GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${MIGRATOR_ROLE}`
  );
}

function currentDatabase(): string {
  const base = process.env.DATABASE_URL ?? "";
  const match = base.match(/\/([^/?]+)(?:\?|$)/);
  return match?.[1] ?? "strus";
}

/**
 * A Prisma client connected as the trusted migration role. Callers must
 * disconnect it when finished.
 */
export function createMigratorPrisma(): PrismaClient {
  const pool = new Pool({ connectionString: migratorConnectionString() });
  const adapter = new PrismaPg(pool);
  return new PrismaClient({ adapter });
}

export interface PrimaryOwner {
  userId: string;
  adminId: string;
}

/**
 * Return the permanent primary owner, creating and designating one through
 * the trusted migration-role path if none exists.
 *
 * The trigger makes the primary owner permanent, so repeat runs reuse the
 * existing designation rather than attempting a second one.
 */
export async function ensurePrimaryOwner(
  operator = "test-operator"
): Promise<PrimaryOwner> {
  const existing = await prisma.platformAdmin.findFirst({
    where: { isPrimaryOwner: true },
    select: { id: true, userId: true },
  });

  if (existing) {
    return { userId: existing.userId, adminId: existing.id };
  }

  const suffix = Math.random().toString(36).slice(2, 14);
  const user = await prisma.user.create({
    data: { email: `primary-owner-${suffix}@example.com` },
  });

  const admin = await prisma.platformAdmin.create({
    data: {
      userId: user.id,
      role: "PLATFORM_SUPER_ADMIN",
      status: "ACTIVE",
    },
  });

  await ensureMigratorRole();
  const migrator = createMigratorPrisma();

  try {
    await PlatformAdminProvisioningService.designatePrimaryOwner(
      {
        userId: user.id,
        operator,
        reason: "Test primary owner designation.",
      },
      migrator
    );
  } finally {
    await migrator.$disconnect();
  }

  return { userId: user.id, adminId: admin.id };
}
