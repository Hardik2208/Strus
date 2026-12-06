import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";

import { AppError } from "../src/core/errors/AppError.js";
import { ErrorCode } from "../src/core/errors/ErrorCodes.js";
import { prisma } from "../src/core/database/prisma.js";
import {
  PlatformAdminRole,
  PlatformAdminStatus,
  PlatformAuditAction,
  PlatformAuditActorType,
  PlatformAuditSource,
  UserStatus,
} from "../src/generated/prisma/enums.js";
import type { PlatformAdmin, User } from "../src/generated/prisma/client.js";
import { PlatformAdminProvisioningService } from "../src/modules/admin/services/platform-admin-provisioning.service.js";
import { ensurePrimaryOwner } from "./helpers/migrator.js";

const integrationEnabled = process.env.STRUS_ADMIN_INTEGRATION === "1";

const OPERATOR = "provisioning-test";

function cliActor(operator = OPERATOR) {
  return { type: "CLI_OPERATOR" as const, operator };
}

function assertCode(error: unknown, code: ErrorCode): boolean {
  assert.ok(error instanceof AppError);
  assert.equal(error.code, code);
  return true;
}

async function createUser(
  suffix: string,
  label: string,
  data: { status?: UserStatus; deletedAt?: Date } = {},
): Promise<User> {
  return prisma.user.create({
    data: {
      email: `admin-provision-${label}-${suffix}@example.com`,
      ...data,
    },
  });
}

/**
 * Test-only arrangement. Revoking every active super administrator through
 * direct SQL would violate the product invariant, so this helper performs the
 * reset directly to reach a known starting point. Product code never does this.
 *
 * The permanent primary owner is excluded: the database trigger forbids
 * changing its status, and it is not part of the "ordinary super admin" pool
 * this reset targets.
 */
async function resetActiveSuperAdmins(): Promise<void> {
  await prisma.platformAdmin.updateMany({
    where: {
      role: PlatformAdminRole.PLATFORM_SUPER_ADMIN,
      status: PlatformAdminStatus.ACTIVE,
      isPrimaryOwner: false,
    },
    data: {
      status: PlatformAdminStatus.REVOKED,
      revokedAt: new Date(),
      suspendedAt: null,
    },
  });
}

async function createAdminRow(
  userId: string,
  role: PlatformAdminRole,
  status: PlatformAdminStatus = PlatformAdminStatus.ACTIVE,
): Promise<PlatformAdmin> {
  return prisma.platformAdmin.create({
    data: {
      userId,
      role,
      status,
      ...(status === PlatformAdminStatus.SUSPENDED
        ? { suspendedAt: new Date() }
        : {}),
      ...(status === PlatformAdminStatus.REVOKED
        ? { revokedAt: new Date() }
        : {}),
    },
  });
}

async function auditRowsForUser(userId: string) {
  return prisma.platformAuditLog.findMany({
    where: { targetUserId: userId },
    orderBy: { createdAt: "asc" },
  });
}

test(
  "platform administrator provisioning and actor attribution",
  { skip: !integrationEnabled },
  async (t) => {
    const suffix = randomUUID().replace(/-/g, "").slice(0, 12);

    await t.test(
      "bootstrap works only with zero active super admins and records an unverified CLI actor",
      async () => {
        await resetActiveSuperAdmins();

        const user = await createUser(suffix, "bootstrap");
        const admin = await PlatformAdminProvisioningService.bootstrap({
          userId: user.id,
          operator: OPERATOR,
          reason: "initial platform owner",
        });

        assert.equal(admin.role, PlatformAdminRole.PLATFORM_SUPER_ADMIN);
        assert.equal(admin.status, PlatformAdminStatus.ACTIVE);
        assert.equal(admin.createdById, null);

        const audit = await auditRowsForUser(user.id);

        assert.equal(audit.length, 1);
        assert.equal(audit[0]?.action, PlatformAuditAction.ADMIN_BOOTSTRAPPED);
        assert.equal(audit[0]?.actorType, PlatformAuditActorType.CLI_OPERATOR);
        assert.equal(audit[0]?.actorAdminId, null);
        assert.equal(audit[0]?.declaredOperator, OPERATOR);
        assert.equal(audit[0]?.source, PlatformAuditSource.PROVISIONING_CLI);
        assert.equal(audit[0]?.targetAdminId, admin.id);
        assert.equal(audit[0]?.targetUserId, user.id);

        const secondUser = await createUser(suffix, "bootstrap-second");

        await assert.rejects(
          PlatformAdminProvisioningService.bootstrap({
            userId: secondUser.id,
            operator: OPERATOR,
            reason: "second bootstrap",
          }),
          (error: unknown) =>
            assertCode(error, ErrorCode.PLATFORM_PROVISIONING_REFUSED),
        );

        const deletedUser = await createUser(suffix, "bootstrap-deleted", {
          deletedAt: new Date(),
        });

        await assert.rejects(
          PlatformAdminProvisioningService.bootstrap({
            userId: deletedUser.id,
            operator: OPERATOR,
            reason: "deleted user",
          }),
          (error: unknown) =>
            assertCode(error, ErrorCode.PLATFORM_USER_NOT_ELIGIBLE),
        );

        const suspendedUser = await createUser(suffix, "bootstrap-suspended", {
          status: UserStatus.SUSPENDED,
        });

        await assert.rejects(
          PlatformAdminProvisioningService.bootstrap({
            userId: suspendedUser.id,
            operator: OPERATOR,
            reason: "suspended user",
          }),
          (error: unknown) =>
            assertCode(error, ErrorCode.PLATFORM_USER_NOT_ELIGIBLE),
        );

        await assert.rejects(
          PlatformAdminProvisioningService.bootstrap({
            userId: randomUUID(),
            operator: OPERATOR,
            reason: "missing user",
          }),
          (error: unknown) =>
            assertCode(error, ErrorCode.PLATFORM_USER_NOT_ELIGIBLE),
        );
      },
    );

    await t.test(
      "CLI operator handles must be pseudonymous, never emails",
      async () => {
        await resetActiveSuperAdmins();

        const user = await createUser(suffix, "operator-email");

        await assert.rejects(
          PlatformAdminProvisioningService.bootstrap({
            userId: user.id,
            operator: "owner@strus.com",
            reason: "invalid operator",
          }),
          (error: unknown) =>
            assertCode(error, ErrorCode.PLATFORM_PROVISIONING_REFUSED),
        );

        const row = await prisma.platformAdmin.findUnique({
          where: { userId: user.id },
        });

        assert.equal(row, null);
      },
    );

    await t.test(
      "system actors cannot provision administrators in this phase",
      async () => {
        await resetActiveSuperAdmins();

        const user = await createUser(suffix, "system-actor");

        await assert.rejects(
          PlatformAdminProvisioningService.provision({
            userId: user.id,
            role: PlatformAdminRole.PLATFORM_REVIEWER,
            actor: { type: "SYSTEM" },
            reason: "system provisioning",
          }),
          (error: unknown) =>
            assertCode(error, ErrorCode.PLATFORM_ACCESS_DENIED),
        );

        const row = await prisma.platformAdmin.findUnique({
          where: { userId: user.id },
        });

        assert.equal(row, null);
      },
    );

    await t.test(
      "CLI provisioning supports every role and always leaves createdById null",
      async () => {
        await resetActiveSuperAdmins();

        const bootstrapUser = await createUser(suffix, "provision-bootstrap");

        await PlatformAdminProvisioningService.bootstrap({
          userId: bootstrapUser.id,
          operator: OPERATOR,
          reason: "governance bootstrap",
        });

        for (const role of Object.values(PlatformAdminRole)) {
          const user = await createUser(
            suffix,
            `provision-${role.toLowerCase()}`,
          );

          const admin = await PlatformAdminProvisioningService.provision({
            userId: user.id,
            role,
            actor: cliActor(),
            reason: `provision ${role}`,
          });

          assert.equal(admin.role, role);
          assert.equal(admin.status, PlatformAdminStatus.ACTIVE);
          assert.equal(admin.createdById, null);

          const audit = await auditRowsForUser(user.id);

          assert.equal(audit.length, 1);
          assert.equal(audit[0]?.action, PlatformAuditAction.ADMIN_PROVISIONED);
          assert.equal(
            audit[0]?.actorType,
            PlatformAuditActorType.CLI_OPERATOR,
          );
          assert.equal(audit[0]?.actorAdminId, null);
          assert.equal(audit[0]?.declaredOperator, OPERATOR);
        }
      },
    );

    await t.test(
      "the last active super administrator is protected on every transition",
      async () => {
        await resetActiveSuperAdmins();

        const firstUser = await createUser(suffix, "last-super-first");

        const first = await PlatformAdminProvisioningService.bootstrap({
          userId: firstUser.id,
          operator: OPERATOR,
          reason: "single super",
        });

        await assert.rejects(
          PlatformAdminProvisioningService.changeRole({
            userId: firstUser.id,
            role: PlatformAdminRole.PLATFORM_ADMIN,
            actor: cliActor(),
            reason: "demote last super",
          }),
          (error: unknown) =>
            assertCode(error, ErrorCode.PLATFORM_LAST_SUPER_ADMIN),
        );

        await assert.rejects(
          PlatformAdminProvisioningService.suspend({
            userId: firstUser.id,
            actor: cliActor(),
            reason: "suspend last super",
          }),
          (error: unknown) =>
            assertCode(error, ErrorCode.PLATFORM_LAST_SUPER_ADMIN),
        );

        await assert.rejects(
          PlatformAdminProvisioningService.revoke({
            userId: firstUser.id,
            actor: cliActor(),
            reason: "revoke last super",
          }),
          (error: unknown) =>
            assertCode(error, ErrorCode.PLATFORM_LAST_SUPER_ADMIN),
        );

        const unchanged = await prisma.platformAdmin.findUnique({
          where: { id: first.id },
        });

        assert.equal(unchanged?.role, PlatformAdminRole.PLATFORM_SUPER_ADMIN);
        assert.equal(unchanged?.status, PlatformAdminStatus.ACTIVE);

        const secondUser = await createUser(suffix, "last-super-second");

        await PlatformAdminProvisioningService.provision({
          userId: secondUser.id,
          role: PlatformAdminRole.PLATFORM_SUPER_ADMIN,
          actor: cliActor(),
          reason: "second super",
        });

        const demoted = await PlatformAdminProvisioningService.changeRole({
          userId: firstUser.id,
          role: PlatformAdminRole.PLATFORM_ADMIN,
          actor: cliActor(),
          reason: "demote with backup",
        });

        assert.equal(demoted.role, PlatformAdminRole.PLATFORM_ADMIN);

        const remaining = await prisma.platformAdmin.findUnique({
          where: { userId: secondUser.id },
        });

        assert.equal(remaining?.role, PlatformAdminRole.PLATFORM_SUPER_ADMIN);
        assert.equal(remaining?.status, PlatformAdminStatus.ACTIVE);

        await assert.rejects(
          PlatformAdminProvisioningService.suspend({
            userId: secondUser.id,
            actor: cliActor(),
            reason: "suspend the new last super",
          }),
          (error: unknown) =>
            assertCode(error, ErrorCode.PLATFORM_LAST_SUPER_ADMIN),
        );
      },
    );

    await t.test(
      "suspend, restore, revoke and regrant follow the status matrix",
      async () => {
        await resetActiveSuperAdmins();

        const bootstrapUser = await createUser(suffix, "matrix-bootstrap");

        await PlatformAdminProvisioningService.bootstrap({
          userId: bootstrapUser.id,
          operator: OPERATOR,
          reason: "matrix governance",
        });

        const restoreUser = await createUser(suffix, "matrix-restore");

        const original = await PlatformAdminProvisioningService.provision({
          userId: restoreUser.id,
          role: PlatformAdminRole.PLATFORM_REVIEWER,
          actor: cliActor(),
          reason: "restore fixture",
        });

        const suspended = await PlatformAdminProvisioningService.suspend({
          userId: restoreUser.id,
          actor: cliActor(),
          reason: "suspend fixture",
        });

        assert.equal(suspended.status, PlatformAdminStatus.SUSPENDED);
        assert.ok(suspended.suspendedAt);
        assert.equal(suspended.revokedAt, null);

        await assert.rejects(
          PlatformAdminProvisioningService.changeRole({
            userId: restoreUser.id,
            role: PlatformAdminRole.PLATFORM_ADMIN,
            actor: cliActor(),
            reason: "role change while suspended",
          }),
          (error: unknown) =>
            assertCode(error, ErrorCode.PLATFORM_INVALID_TRANSITION),
        );

        const restored = await PlatformAdminProvisioningService.restore({
          userId: restoreUser.id,
          actor: cliActor(),
          reason: "restore fixture",
        });

        assert.equal(restored.role, PlatformAdminRole.PLATFORM_REVIEWER);
        assert.equal(restored.status, PlatformAdminStatus.ACTIVE);
        assert.equal(restored.suspendedAt, null);
        assert.equal(restored.id, original.id);

        const revoked = await PlatformAdminProvisioningService.revoke({
          userId: restoreUser.id,
          actor: cliActor(),
          reason: "revoke fixture",
        });

        assert.equal(revoked.status, PlatformAdminStatus.REVOKED);
        assert.ok(revoked.revokedAt);
        assert.equal(revoked.suspendedAt, null);

        await assert.rejects(
          PlatformAdminProvisioningService.regrant({
            userId: restoreUser.id,
            actor: cliActor(),
            reason: "regrant without role",
          } as never),
          (error: unknown) =>
            assertCode(error, ErrorCode.PLATFORM_INVALID_TRANSITION),
        );

        const regranted = await PlatformAdminProvisioningService.regrant({
          userId: restoreUser.id,
          role: PlatformAdminRole.PLATFORM_ADMIN,
          actor: cliActor(),
          reason: "regrant fixture",
        });

        assert.equal(regranted.role, PlatformAdminRole.PLATFORM_ADMIN);
        assert.equal(regranted.status, PlatformAdminStatus.ACTIVE);
        assert.equal(regranted.revokedAt, null);

        const actions = (await auditRowsForUser(restoreUser.id)).map(
          (row) => row.action,
        );

        assert.deepEqual(actions, [
          PlatformAuditAction.ADMIN_PROVISIONED,
          PlatformAuditAction.ADMIN_SUSPENDED,
          PlatformAuditAction.ADMIN_RESTORED,
          PlatformAuditAction.ADMIN_REVOKED,
          PlatformAuditAction.ADMIN_REGRANTED,
        ]);
      },
    );

    await t.test(
      "retrying an idempotent state creates no duplicate row or audit entry",
      async () => {
        await resetActiveSuperAdmins();

        const bootstrapUser = await createUser(suffix, "retry-bootstrap");

        await PlatformAdminProvisioningService.bootstrap({
          userId: bootstrapUser.id,
          operator: OPERATOR,
          reason: "retry governance",
        });

        const user = await createUser(suffix, "retry");
        const first = await PlatformAdminProvisioningService.provision({
          userId: user.id,
          role: PlatformAdminRole.PLATFORM_REVIEWER,
          actor: cliActor(),
          reason: "initial grant",
        });

        const before = await auditRowsForUser(user.id);

        assert.equal(before.length, 1);

        await assert.rejects(
          PlatformAdminProvisioningService.provision({
            userId: user.id,
            role: PlatformAdminRole.PLATFORM_REVIEWER,
            actor: cliActor(),
            reason: "duplicate grant",
          }),
          (error: unknown) =>
            assertCode(error, ErrorCode.PLATFORM_PROVISIONING_REFUSED),
        );

        const rows = await prisma.platformAdmin.count({
          where: { userId: user.id },
        });

        const after = await auditRowsForUser(user.id);

        assert.equal(rows, 1);
        assert.equal(after.length, 1);
        assert.equal(after[0]?.id, before[0]?.id);
        assert.equal(first.id, after[0]?.targetAdminId);
      },
    );

    await t.test(
      "retention contract blocks hard deletion of users and administrator rows",
      async () => {
        await resetActiveSuperAdmins();

        const bootstrapUser = await createUser(suffix, "retention-bootstrap");

        await PlatformAdminProvisioningService.bootstrap({
          userId: bootstrapUser.id,
          operator: OPERATOR,
          reason: "retention governance",
        });

        const revokedUser = await createUser(suffix, "retention-revoked");

        const revoked = await PlatformAdminProvisioningService.provision({
          userId: revokedUser.id,
          role: PlatformAdminRole.PLATFORM_REVIEWER,
          actor: cliActor(),
          reason: "retention revoked fixture",
        });

        await PlatformAdminProvisioningService.revoke({
          userId: revokedUser.id,
          actor: cliActor(),
          reason: "retention revoke",
        });

        await assert.rejects(
          prisma.user.delete({
            where: { id: revokedUser.id },
          }),
          /Foreign key constraint|constraint/i,
        );

        const stillThere = await prisma.platformAdmin.findUnique({
          where: { id: revoked.id },
        });

        assert.equal(stillThere?.status, PlatformAdminStatus.REVOKED);

        const suspendedUser = await createUser(suffix, "retention-suspended");

        const suspendedAdmin = await PlatformAdminProvisioningService.provision(
          {
            userId: suspendedUser.id,
            role: PlatformAdminRole.PLATFORM_REVIEWER,
            actor: cliActor(),
            reason: "retention suspend fixture",
          },
        );

        await PlatformAdminProvisioningService.suspend({
          userId: suspendedUser.id,
          actor: cliActor(),
          reason: "retention suspend",
        });

        await prisma.user.update({
          where: { id: suspendedUser.id },
          data: { deletedAt: new Date() },
        });

        await assert.rejects(
          PlatformAdminProvisioningService.restore({
            userId: suspendedUser.id,
            actor: cliActor(),
            reason: "restore after soft delete",
          }),
          (error: unknown) =>
            assertCode(error, ErrorCode.PLATFORM_USER_NOT_ELIGIBLE),
        );

        const suspendedRow = await prisma.platformAdmin.findUnique({
          where: { id: suspendedAdmin.id },
        });

        assert.equal(suspendedRow?.status, PlatformAdminStatus.SUSPENDED);

        await assert.rejects(
          prisma.platformAdmin.delete({
            where: { id: suspendedAdmin.id },
          }),
          // Under the least-privilege runtime role the DELETE privilege is
          // denied before the audit foreign key is checked. Both outcomes
          // prove that the administrator row is retained.
          /Foreign key constraint|constraint|permission denied/i,
        );

        const totalRows = await prisma.platformAdmin.count({
          where: { userId: suspendedUser.id },
        });

        assert.equal(totalRows, 1);
      },
    );

    // This subtest runs last: it designates the permanent primary owner, which
    // makes every later bootstrap impossible (bootstrap requires zero active
    // super administrators, and the owner is always an active super admin).
    await t.test(
      "authenticated provisioning records createdById and a verified actor",
      async () => {
        await resetActiveSuperAdmins();

        // The authenticated API path requires the designated primary owner.
        // Reuse the permanent owner if one already exists; otherwise create
        // and designate one through the trusted migration-role path.
        const owner = await ensurePrimaryOwner();

        const targetUser = await createUser(suffix, "actor-target");

        const target = await PlatformAdminProvisioningService.provision({
          userId: targetUser.id,
          role: PlatformAdminRole.PLATFORM_REVIEWER,
          actor: {
            type: "PLATFORM_ADMIN",
            adminId: owner.adminId,
          },
          reason: "provision via authenticated actor",
        });

        assert.equal(target.createdById, owner.adminId);

        const audit = await auditRowsForUser(targetUser.id);

        assert.equal(audit.length, 1);
        assert.equal(
          audit[0]?.actorType,
          PlatformAuditActorType.PLATFORM_ADMIN,
        );
        assert.equal(audit[0]?.actorAdminId, owner.adminId);
        assert.equal(audit[0]?.declaredOperator, null);
        assert.equal(audit[0]?.source, PlatformAuditSource.ADMIN_API);

        const nonSuperUser = await createUser(suffix, "actor-non-super");

        const nonSuper = await createAdminRow(
          nonSuperUser.id,
          PlatformAdminRole.PLATFORM_ADMIN,
        );

        const rejectedTarget = await createUser(
          suffix,
          "actor-rejected-target",
        );

        await assert.rejects(
          PlatformAdminProvisioningService.provision({
            userId: rejectedTarget.id,
            role: PlatformAdminRole.PLATFORM_REVIEWER,
            actor: {
              type: "PLATFORM_ADMIN",
              adminId: nonSuper.id,
            },
            reason: "non-super actor",
          }),
          (error: unknown) =>
            assertCode(error, ErrorCode.PLATFORM_ACCESS_DENIED),
        );
      },
    );
  },
);
