import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";

import { prisma } from "../src/core/database/prisma.js";
import {
  PlatformAdminRole,
  PlatformAdminStatus,
  PlatformAuditAction,
  PlatformAuditActorType,
  PlatformAuditSource,
} from "../src/generated/prisma/enums.js";
import type { PlatformAdmin } from "../src/generated/prisma/client.js";
import { PlatformAuditService } from "../src/modules/admin/services/platform-audit.service.js";

const integrationEnabled = process.env.STRUS_ADMIN_INTEGRATION === "1";

async function createAdminFixture(
  suffix: string,
  label: string,
): Promise<{ admin: PlatformAdmin; userId: string }> {
  const user = await prisma.user.create({
    data: {
      email: `admin-audit-${label}-${suffix}@example.com`,
    },
  });

  const admin = await prisma.platformAdmin.create({
    data: {
      userId: user.id,
      role: PlatformAdminRole.PLATFORM_REVIEWER,
      status: PlatformAdminStatus.ACTIVE,
    },
  });

  return { admin, userId: user.id };
}

async function writeAuditEntry(target: {
  admin: PlatformAdmin;
  userId: string;
}): Promise<string> {
  return prisma.$transaction(async (tx) => {
    const entry = await PlatformAuditService.record(tx, {
      actorType: PlatformAuditActorType.CLI_OPERATOR,
      actorAdminId: null,
      declaredOperator: "audit-integrity-test",
      source: PlatformAuditSource.PROVISIONING_CLI,
      targetAdminId: target.admin.id,
      targetUserId: target.userId,
      action: PlatformAuditAction.ADMIN_PROVISIONED,
      metadata: { reason: "audit integrity fixture" },
    });

    return entry.id;
  });
}

function assertConstraint(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);

  assert.match(message, /check constraint|violates/);

  return true;
}

test(
  "platform audit log is append-only and enforces attribution",
  { skip: !integrationEnabled },
  async (t) => {
    const suffix = randomUUID().replace(/-/g, "").slice(0, 12);
    const fixture = await createAdminFixture(suffix, "fixture");
    const auditId = await writeAuditEntry(fixture);

    await t.test(
      "both append-only triggers exist and are enabled",
      async () => {
        const triggers = await prisma.$queryRaw<
          Array<{ tgname: string; tgenabled: string }>
        >`
          SELECT tgname, tgenabled::text AS tgenabled
          FROM pg_trigger
          WHERE tgrelid = 'platform_audit_logs'::regclass
            AND NOT tgisinternal
          ORDER BY tgname
        `;

        const byName = new Map(
          triggers.map((trigger) => [trigger.tgname, trigger.tgenabled]),
        );

        assert.equal(byName.get("platform_audit_logs_no_update_delete"), "O");
        assert.equal(byName.get("platform_audit_logs_no_truncate"), "O");
      },
    );

    // The least-privilege runtime role is denied by the privilege check
    // before the trigger fires. The trigger itself is proven separately as
    // the table owner by scripts/db/verify-platform-admin-triggers-as-owner.sql.
    const appendOnlyOrPrivilegeDenied = /append-only|permission denied/i;

    await t.test("UPDATE is rejected", async () => {
      await assert.rejects(
        prisma.$executeRaw`
          UPDATE "platform_audit_logs"
          SET "action" = 'ADMIN_PROVISIONED'
          WHERE "id" = ${auditId}::uuid
        `,
        appendOnlyOrPrivilegeDenied,
      );
    });

    await t.test("DELETE is rejected", async () => {
      await assert.rejects(
        prisma.$executeRaw`
          DELETE FROM "platform_audit_logs"
          WHERE "id" = ${auditId}::uuid
        `,
        appendOnlyOrPrivilegeDenied,
      );
    });

    await t.test("TRUNCATE is rejected", async () => {
      await assert.rejects(
        prisma.$transaction(async (tx) => {
          await tx.$executeRawUnsafe('TRUNCATE TABLE "platform_audit_logs"');
        }),
        appendOnlyOrPrivilegeDenied,
      );
    });

    await t.test(
      "invalid audit attribution is rejected by CHECK constraints",
      async () => {
        const base = {
          action: PlatformAuditAction.ADMIN_PROVISIONED,
          metadata: { reason: "invalid attribution" },
          targetAdminId: fixture.admin.id,
          targetUserId: fixture.userId,
        };

        await assert.rejects(
          prisma.platformAuditLog.create({
            data: {
              ...base,
              actorType: PlatformAuditActorType.PLATFORM_ADMIN,
              actorAdminId: null,
              source: PlatformAuditSource.ADMIN_API,
            },
          }),
          assertConstraint,
        );

        await assert.rejects(
          prisma.platformAuditLog.create({
            data: {
              ...base,
              actorType: PlatformAuditActorType.CLI_OPERATOR,
              declaredOperator: null,
              source: PlatformAuditSource.PROVISIONING_CLI,
            },
          }),
          assertConstraint,
        );

        await assert.rejects(
          prisma.platformAuditLog.create({
            data: {
              ...base,
              actorType: PlatformAuditActorType.CLI_OPERATOR,
              actorAdminId: fixture.admin.id,
              declaredOperator: "cli-operator",
              source: PlatformAuditSource.PROVISIONING_CLI,
            },
          }),
          assertConstraint,
        );

        await assert.rejects(
          prisma.platformAuditLog.create({
            data: {
              ...base,
              actorType: PlatformAuditActorType.PLATFORM_ADMIN,
              actorAdminId: fixture.admin.id,
              source: PlatformAuditSource.PROVISIONING_CLI,
            },
          }),
          assertConstraint,
        );

        await assert.rejects(
          prisma.platformAuditLog.create({
            data: {
              ...base,
              actorType: PlatformAuditActorType.CLI_OPERATOR,
              declaredOperator: "Not An Operator@Example.com",
              source: PlatformAuditSource.PROVISIONING_CLI,
            },
          }),
          assertConstraint,
        );
      },
    );

    await t.test(
      "invalid PlatformAdmin status/timestamp combinations are rejected",
      async () => {
        const user = await prisma.user.create({
          data: {
            email: `admin-audit-status-${suffix}@example.com`,
          },
        });

        for (const data of [
          {
            role: PlatformAdminRole.PLATFORM_ADMIN,
            status: PlatformAdminStatus.ACTIVE,
            suspendedAt: new Date(),
          },
          {
            role: PlatformAdminRole.PLATFORM_ADMIN,
            status: PlatformAdminStatus.SUSPENDED,
          },
          {
            role: PlatformAdminRole.PLATFORM_ADMIN,
            status: PlatformAdminStatus.REVOKED,
          },
          {
            role: PlatformAdminRole.PLATFORM_ADMIN,
            status: PlatformAdminStatus.REVOKED,
            revokedAt: new Date(),
            suspendedAt: new Date(),
          },
        ]) {
          await assert.rejects(
            prisma.platformAdmin.create({
              data: {
                userId: user.id,
                ...data,
              },
            }),
            assertConstraint,
          );
        }
      },
    );

    await t.test("metadata must be a bounded JSON object", async () => {
      const base = {
        actorType: PlatformAuditActorType.CLI_OPERATOR,
        declaredOperator: "audit-integrity-test",
        source: PlatformAuditSource.PROVISIONING_CLI,
        action: PlatformAuditAction.ADMIN_PROVISIONED,
        targetAdminId: fixture.admin.id,
        targetUserId: fixture.userId,
      };

      await assert.rejects(
        prisma.platformAuditLog.create({
          data: {
            ...base,
            metadata: "not-an-object",
          },
        }),
        assertConstraint,
      );

      await assert.rejects(
        prisma.platformAuditLog.create({
          data: {
            ...base,
            metadata: { reason: "x".repeat(9000) },
          },
        }),
        assertConstraint,
      );

      const valid = await prisma.platformAuditLog.create({
        data: {
          ...base,
          metadata: { reason: "valid payload" },
        },
      });

      assert.deepEqual(valid.metadata, {
        reason: "valid payload",
      });
    });

    await t.test(
      "an audit failure rolls back the paired administrator mutation",
      async () => {
        const user = await prisma.user.create({
          data: {
            email: `admin-audit-rollback-${suffix}@example.com`,
          },
        });

        await assert.rejects(
          prisma.$transaction(async (tx) => {
            await tx.platformAdmin.create({
              data: {
                userId: user.id,
                role: PlatformAdminRole.PLATFORM_REVIEWER,
                status: PlatformAdminStatus.ACTIVE,
              },
            });

            await PlatformAuditService.record(tx, {
              actorType: PlatformAuditActorType.CLI_OPERATOR,
              declaredOperator: "audit-integrity-test",
              source: PlatformAuditSource.PROVISIONING_CLI,
              targetUserId: user.id,
              action: PlatformAuditAction.ADMIN_PROVISIONED,
              metadata: { reason: "" },
            });
          }),
          /metadata is invalid/,
        );

        const row = await prisma.platformAdmin.findUnique({
          where: { userId: user.id },
        });

        assert.equal(row, null);
      },
    );

    await t.test(
      "a database-level audit insert failure rolls back the administrator mutation",
      async () => {
        const user = await prisma.user.create({
          data: {
            email: `admin-audit-db-rollback-${suffix}@example.com`,
          },
        });

        await assert.rejects(
          prisma.$transaction(async (tx) => {
            await tx.platformAdmin.create({
              data: {
                userId: user.id,
                role: PlatformAdminRole.PLATFORM_REVIEWER,
                status: PlatformAdminStatus.ACTIVE,
              },
            });

            // Violates platform_audit_logs_actor_check: a PLATFORM_ADMIN
            // actor must carry an actorAdminId.
            await tx.platformAuditLog.create({
              data: {
                actorType: PlatformAuditActorType.PLATFORM_ADMIN,
                actorAdminId: null,
                source: PlatformAuditSource.ADMIN_API,
                targetUserId: user.id,
                action: PlatformAuditAction.ADMIN_PROVISIONED,
              },
            });
          }),
          assertConstraint,
        );

        const row = await prisma.platformAdmin.findUnique({
          where: { userId: user.id },
        });

        assert.equal(row, null);
      },
    );
  },
);
