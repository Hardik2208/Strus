import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import type { Server } from "node:http";
import test from "node:test";

import app from "../src/app.js";
import { closeRedis, connectRedis } from "../src/core/cache/redis.js";
import { env } from "../src/core/config/env.js";
import { prisma } from "../src/core/database/prisma.js";
import {
  PlatformAdminRole,
  PlatformAdminStatus,
  PlatformAuditAction,
  PlatformAuditActorType,
  PlatformAuditSource,
  UserStatus,
} from "../src/generated/prisma/enums.js";
import { JwtUtil } from "../src/modules/auth/utils/jwt.util.js";
import { PlatformAdminProvisioningService } from "../src/modules/admin/services/platform-admin-provisioning.service.js";
import {
  createMigratorPrisma,
  ensureMigratorRole,
} from "./helpers/migrator.js";

const integrationEnabled = process.env.STRUS_ADMIN_INTEGRATION === "1";

interface TestAccount {
  userId: string;
  adminId: string;
  token: string;
}

async function createAccount(
  suffix: string,
  label: string,
  role: PlatformAdminRole = PlatformAdminRole.PLATFORM_REVIEWER,
  status: PlatformAdminStatus = PlatformAdminStatus.ACTIVE,
): Promise<TestAccount> {
  const user = await prisma.user.create({
    data: {
      email: `admin-api-${label}-${suffix}@example.com`,
    },
  });

  const device = await prisma.device.create({
    data: {
      userId: user.id,
      deviceIdentifier: `admin-api-device-${label}-${suffix}`,
      deviceName: "Admin API test",
      platform: "WEB",
      lastSeenAt: new Date(),
    },
  });

  const session = await prisma.session.create({
    data: {
      userId: user.id,
      deviceId: device.id,
      refreshTokenHash: randomUUID(),
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      lastActivityAt: new Date(),
    },
  });

  const admin = await prisma.platformAdmin.create({
    data: {
      userId: user.id,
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

  return {
    userId: user.id,
    adminId: admin.id,
    token: JwtUtil.signAccessToken({
      userId: user.id,
      sessionId: session.id,
      deviceId: device.id,
    }),
  };
}

async function designateOwner(
  userId: string,
): Promise<{ id: string; userId: string }> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
  });

  assert.ok(user, "User must exist for designation");

  // Make the user an active super admin first if they aren't already.
  const existing = await prisma.platformAdmin.findUnique({
    where: { userId },
  });

  let admin;
  if (!existing) {
    admin = await prisma.platformAdmin.create({
      data: {
        userId,
        role: PlatformAdminRole.PLATFORM_SUPER_ADMIN,
        status: PlatformAdminStatus.ACTIVE,
      },
    });
  } else {
    admin = await prisma.platformAdmin.update({
      where: { id: existing.id },
      data: {
        role: PlatformAdminRole.PLATFORM_SUPER_ADMIN,
        status: PlatformAdminStatus.ACTIVE,
      },
    });
  }

  // Designate through the trusted migration-role path. The database trigger
  // rejects any other connection, so this exercises the real security
  // boundary instead of bypassing it.
  await ensureMigratorRole();
  const migrator = createMigratorPrisma();

  try {
    await PlatformAdminProvisioningService.designatePrimaryOwner(
      {
        userId,
        operator: "test-operator",
        reason: "Test primary owner designation.",
      },
      migrator
    );
  } finally {
    await migrator.$disconnect();
  }

  return { id: admin.id, userId: admin.userId };
}

/**
 * Return a usable primary-owner account.
 *
 * The database trigger makes the primary owner permanent: it cannot be
 * deleted, demoted, suspended or replaced. A repeat test run therefore must
 * reuse the existing designation instead of trying to create a second owner
 * (which the singleton constraint rejects).
 */
async function ensurePrimaryOwner(suffix: string): Promise<TestAccount> {
  const existing = await prisma.platformAdmin.findFirst({
    where: { isPrimaryOwner: true },
  });

  if (existing) {
    const device = await prisma.device.create({
      data: {
        userId: existing.userId,
        deviceIdentifier: `admin-api-device-owner-reuse-${suffix}`,
        deviceName: "Admin API test",
        platform: "WEB",
        lastSeenAt: new Date(),
      },
    });

    const session = await prisma.session.create({
      data: {
        userId: existing.userId,
        deviceId: device.id,
        refreshTokenHash: randomUUID(),
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
        lastActivityAt: new Date(),
      },
    });

    return {
      userId: existing.userId,
      adminId: existing.id,
      token: JwtUtil.signAccessToken({
        userId: existing.userId,
        sessionId: session.id,
        deviceId: device.id,
      }),
    };
  }

  const owner = await createAccount(suffix, "owner");
  await designateOwner(owner.userId);
  return owner;
}

function basePath(path: string): string {
  return `${env.API_PREFIX}/admin${path}`;
}

test(
  "platform administrator management API (primary owner only)",
  { skip: !integrationEnabled },
  async (t) => {
    let server: Server | null = null;

    try {
      await connectRedis();
      server = app.listen(0);
      await once(server, "listening");

      const address = server.address();
      assert.ok(address && typeof address !== "string");

      const port = address.port;
      const request = async (
        method: string,
        path: string,
        token?: string,
        body?: unknown,
        headers?: Record<string, string>,
      ) => {
        const response = await fetch(`http://127.0.0.1:${port}${basePath(path)}`, {
          method,
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            ...headers,
          },
          ...(body ? { body: JSON.stringify(body) } : {}),
        });

        return {
          status: response.status,
          body: await response.json(),
        };
      };

      const suffix = randomUUID().replace(/-/g, "").slice(0, 12);

      // ==================================================
      // Setup: primary owner and other administrators
      // ==================================================

      const owner = await ensurePrimaryOwner(suffix);

      // Verify the owner is now a primary owner
      const ownerRow = await prisma.platformAdmin.findUnique({
        where: { id: owner.adminId },
      });
      assert.equal(ownerRow?.isPrimaryOwner, true);
      assert.equal(ownerRow?.role, PlatformAdminRole.PLATFORM_SUPER_ADMIN);

      const superAdmin = await createAccount(suffix, "super-admin", PlatformAdminRole.PLATFORM_SUPER_ADMIN);
      const platformAdmin = await createAccount(suffix, "platform-admin", PlatformAdminRole.PLATFORM_ADMIN);
      const reviewer = await createAccount(suffix, "reviewer", PlatformAdminRole.PLATFORM_REVIEWER);
      const ordinaryUser = await createAccount(suffix, "ordinary-user", PlatformAdminRole.PLATFORM_REVIEWER);
      await prisma.platformAdmin.delete({
        where: { id: ordinaryUser.adminId },
      });

      // A target user to provision as an administrator
      const targetUser = await prisma.user.create({
        data: {
          email: `admin-api-target-${suffix}@example.com`,
        },
      });

      // ==================================================
      // Unauthorized callers are rejected
      // ==================================================

      await t.test("ordinary user cannot list administrators", async () => {
        const response = await request(
          "GET",
          "/administrators",
          ordinaryUser.token,
        );
        assert.equal(response.status, 403);
        assert.equal(response.body.code, "PLATFORM_ACCESS_DENIED");
      });

      await t.test("platform admin cannot list administrators", async () => {
        const response = await request(
          "GET",
          "/administrators",
          platformAdmin.token,
        );
        assert.equal(response.status, 403);
      });

      await t.test("reviewer cannot list administrators", async () => {
        const response = await request(
          "GET",
          "/administrators",
          reviewer.token,
        );
        assert.equal(response.status, 403);
      });

      await t.test("non-owner super admin cannot list administrators", async () => {
        const response = await request(
          "GET",
          "/administrators",
          superAdmin.token,
        );
        assert.equal(response.status, 403);
      });

      await t.test("no token returns 401", async () => {
        const response = await request("GET", "/administrators");
        assert.equal(response.status, 401);
      });

      // ==================================================
      // Primary owner can list administrators
      // ==================================================

      await t.test("primary owner can list administrators", async () => {
        const response = await request(
          "GET",
          "/administrators",
          owner.token,
        );
        assert.equal(response.status, 200);
        assert.equal(response.body.success, true);
        assert.ok(Array.isArray(response.body.data.items));
        assert.ok("nextCursor" in response.body.data);
        assert.ok("hasMore" in response.body.data);
      });

      // ==================================================
      // Lookup candidate
      // ==================================================

      await t.test("primary owner can look up a candidate user", async () => {
        const response = await request(
          "GET",
          `/administrators/lookup?email=${encodeURIComponent(targetUser.email)}`,
          owner.token,
        );
        assert.equal(response.status, 200);
        assert.equal(response.body.success, true);
        assert.equal(response.body.data.user.email, targetUser.email);
        assert.equal(response.body.data.eligible, true);
        assert.equal(response.body.data.reason, null);
      });

      await t.test("lookup returns not found for unknown email", async () => {
        const response = await request(
          "GET",
          "/administrators/lookup?email=nonexistent@example.com",
          owner.token,
        );
        assert.equal(response.status, 404);
      });

      // ==================================================
      // Create administrator
      // ==================================================

      await t.test("primary owner can create an administrator", async () => {
        const response = await request(
          "POST",
          "/administrators",
          owner.token,
          {
            email: targetUser.email,
            role: PlatformAdminRole.PLATFORM_ADMIN,
            reason: "Provisioning test administrator for dispute review.",
          },
        );
        assert.equal(response.status, 201);
        assert.equal(response.body.success, true);
        assert.equal(response.body.data.user.email, targetUser.email);
        assert.equal(response.body.data.role, PlatformAdminRole.PLATFORM_ADMIN);
        assert.equal(response.body.data.status, PlatformAdminStatus.ACTIVE);
        assert.equal(response.body.data.isPrimaryOwner, false);
        assert.equal(response.body.data.createdById, owner.adminId);
      });

      await t.test("primary owner cannot create a super admin", async () => {
        const otherUser = await prisma.user.create({
          data: {
            email: `admin-api-no-super-${suffix}@example.com`,
          },
        });

        const response = await request(
          "POST",
          "/administrators",
          owner.token,
          {
            email: otherUser.email,
            role: PlatformAdminRole.PLATFORM_SUPER_ADMIN,
            reason: "Attempt to create another super administrator.",
          },
        );
        assert.equal(response.status, 403);
        assert.equal(response.body.code, "PLATFORM_ROLE_NOT_ASSIGNABLE");

        // Clean up - the user should not have been provisioned
        const adminRow = await prisma.platformAdmin.findUnique({
          where: { userId: otherUser.id },
        });
        assert.equal(adminRow, null);
      });

      await t.test("platform admin cannot create administrators", async () => {
        const otherUser = await prisma.user.create({
          data: {
            email: `admin-api-pa-cannot-${suffix}@example.com`,
          },
        });

        const response = await request(
          "POST",
          "/administrators",
          platformAdmin.token,
          {
            email: otherUser.email,
            role: PlatformAdminRole.PLATFORM_ADMIN,
            reason: "Unauthorized creation attempt.",
          },
        );
        assert.equal(response.status, 403);

        const adminRow = await prisma.platformAdmin.findUnique({
          where: { userId: otherUser.id },
        });
        assert.equal(adminRow, null);
      });

      await t.test("reviewer cannot create administrators", async () => {
        const otherUser = await prisma.user.create({
          data: {
            email: `admin-api-reviewer-cannot-${suffix}@example.com`,
          },
        });

        const response = await request(
          "POST",
          "/administrators",
          reviewer.token,
          {
            email: otherUser.email,
            role: PlatformAdminRole.PLATFORM_ADMIN,
            reason: "Unauthorized creation attempt.",
          },
        );
        assert.equal(response.status, 403);

        const adminRow = await prisma.platformAdmin.findUnique({
          where: { userId: otherUser.id },
        });
        assert.equal(adminRow, null);
      });

      await t.test("non-owner super admin cannot create administrators", async () => {
        const otherUser = await prisma.user.create({
          data: {
            email: `admin-api-nonowner-cannot-${suffix}@example.com`,
          },
        });

        const response = await request(
          "POST",
          "/administrators",
          superAdmin.token,
          {
            email: otherUser.email,
            role: PlatformAdminRole.PLATFORM_ADMIN,
            reason: "Unauthorized creation attempt.",
          },
        );
        assert.equal(response.status, 403);

        const adminRow = await prisma.platformAdmin.findUnique({
          where: { userId: otherUser.id },
        });
        assert.equal(adminRow, null);
      });

      await t.test("duplicate administrator creation is rejected", async () => {
        // targetUser was already provisioned above
        const response = await request(
          "POST",
          "/administrators",
          owner.token,
          {
            email: targetUser.email,
            role: PlatformAdminRole.PLATFORM_REVIEWER,
            reason: "Duplicate creation attempt.",
          },
        );
        assert.equal(response.status, 409);
      });

      await t.test("inactive user cannot become administrator", async () => {
        const inactiveUser = await prisma.user.create({
          data: {
            email: `admin-api-inactive-${suffix}@example.com`,
            status: UserStatus.SUSPENDED,
          },
        });

        const response = await request(
          "POST",
          "/administrators",
          owner.token,
          {
            email: inactiveUser.email,
            role: PlatformAdminRole.PLATFORM_ADMIN,
            reason: "Inactive user provisioning attempt.",
          },
        );
        assert.equal(response.status, 400);

        const adminRow = await prisma.platformAdmin.findUnique({
          where: { userId: inactiveUser.id },
        });
        assert.equal(adminRow, null);
      });

      // ==================================================
      // Administrator details
      // ==================================================

      const createdAdmin = await prisma.platformAdmin.findFirst({
        where: { userId: targetUser.id },
      });
      assert.ok(createdAdmin, "Created administrator must exist");

      await t.test("primary owner can get administrator details", async () => {
        const response = await request(
          "GET",
          `/administrators/${createdAdmin.id}`,
          owner.token,
        );
        assert.equal(response.status, 200);
        assert.equal(response.body.success, true);
        assert.equal(response.body.data.id, createdAdmin.id);
        assert.equal(response.body.data.role, PlatformAdminRole.PLATFORM_ADMIN);
        assert.equal(response.body.data.status, PlatformAdminStatus.ACTIVE);
        assert.ok(response.body.data.auditHistory);
        assert.ok(response.body.data.auditHistory.length > 0);
      });

      // ==================================================
      // Change role
      // ==================================================

      await t.test("primary owner can change administrator role", async () => {
        const response = await request(
          "POST",
          `/administrators/${createdAdmin.id}/role`,
          owner.token,
          {
            role: PlatformAdminRole.PLATFORM_REVIEWER,
            reason: "Role change test.",
          },
        );
        assert.equal(response.status, 200);
        assert.equal(response.body.data.role, PlatformAdminRole.PLATFORM_REVIEWER);

        // Verify audit record
        const audit = await prisma.platformAuditLog.findFirst({
          where: {
            targetAdminId: createdAdmin.id,
            action: PlatformAuditAction.ADMIN_ROLE_CHANGED,
          },
        });
        assert.ok(audit, "Audit record must be written");
        assert.equal(audit.actorType, PlatformAuditActorType.PLATFORM_ADMIN);
        assert.equal(audit.actorAdminId, owner.adminId);
      });

      await t.test("cannot assign super admin through API", async () => {
        const response = await request(
          "POST",
          `/administrators/${createdAdmin.id}/role`,
          owner.token,
          {
            role: PlatformAdminRole.PLATFORM_SUPER_ADMIN,
            reason: "Attempt to assign super admin.",
          },
        );
        assert.equal(response.status, 403);
        assert.equal(response.body.code, "PLATFORM_ROLE_NOT_ASSIGNABLE");
      });

      await t.test("cannot change primary owner role", async () => {
        const response = await request(
          "POST",
          `/administrators/${owner.adminId}/role`,
          owner.token,
          {
            role: PlatformAdminRole.PLATFORM_ADMIN,
            reason: "Attempt to demote owner.",
          },
        );
        assert.equal(response.status, 403);
        assert.equal(response.body.code, "PLATFORM_PRIMARY_OWNER_PROTECTED");
      });

      // Restore role for subsequent tests
      await prisma.platformAdmin.update({
        where: { id: createdAdmin.id },
        data: { role: PlatformAdminRole.PLATFORM_ADMIN },
      });

      // ==================================================
      // Suspend administrator
      // ==================================================

      await t.test("primary owner can suspend an administrator", async () => {
        const response = await request(
          "POST",
          `/administrators/${createdAdmin.id}/suspend`,
          owner.token,
          {
            reason: "Suspension test.",
          },
        );
        assert.equal(response.status, 200);
        assert.equal(response.body.data.status, PlatformAdminStatus.SUSPENDED);

        // Verify audit record
        const audit = await prisma.platformAuditLog.findFirst({
          where: {
            targetAdminId: createdAdmin.id,
            action: PlatformAuditAction.ADMIN_SUSPENDED,
          },
        });
        assert.ok(audit, "Audit record must be written");
      });

      await t.test("cannot suspend primary owner", async () => {
        const response = await request(
          "POST",
          `/administrators/${owner.adminId}/suspend`,
          owner.token,
          {
            reason: "Attempt to suspend owner.",
          },
        );
        assert.equal(response.status, 403);
        assert.equal(response.body.code, "PLATFORM_PRIMARY_OWNER_PROTECTED");
      });

      // ==================================================
      // Restore administrator
      // ==================================================

      await t.test("primary owner can restore a suspended administrator", async () => {
        const response = await request(
          "POST",
          `/administrators/${createdAdmin.id}/restore`,
          owner.token,
          {
            reason: "Restore test.",
          },
        );
        assert.equal(response.status, 200);
        assert.equal(response.body.data.status, PlatformAdminStatus.ACTIVE);

        const audit = await prisma.platformAuditLog.findFirst({
          where: {
            targetAdminId: createdAdmin.id,
            action: PlatformAuditAction.ADMIN_RESTORED,
          },
        });
        assert.ok(audit, "Audit record must be written");
      });

      // ==================================================
      // Revoke administrator
      // ==================================================

      await t.test("primary owner can revoke an administrator", async () => {
        const response = await request(
          "POST",
          `/administrators/${createdAdmin.id}/revoke`,
          owner.token,
          {
            reason: "Revocation test.",
          },
        );
        assert.equal(response.status, 200);
        assert.equal(response.body.data.status, PlatformAdminStatus.REVOKED);

        // Verify the underlying user still exists
        const user = await prisma.user.findUnique({
          where: { id: targetUser.id },
        });
        assert.ok(user, "User account must be preserved");

        // Verify audit record
        const audit = await prisma.platformAuditLog.findFirst({
          where: {
            targetAdminId: createdAdmin.id,
            action: PlatformAuditAction.ADMIN_REVOKED,
          },
        });
        assert.ok(audit, "Audit record must be written");
      });

      await t.test("cannot revoke primary owner", async () => {
        const response = await request(
          "POST",
          `/administrators/${owner.adminId}/revoke`,
          owner.token,
          {
            reason: "Attempt to revoke owner.",
          },
        );
        assert.equal(response.status, 403);
        assert.equal(response.body.code, "PLATFORM_PRIMARY_OWNER_PROTECTED");
      });

      // ==================================================
      // Regrant administrator
      // ==================================================

      await t.test("primary owner can regrant a revoked administrator", async () => {
        const response = await request(
          "POST",
          `/administrators/${createdAdmin.id}/regrant`,
          owner.token,
          {
            role: PlatformAdminRole.PLATFORM_REVIEWER,
            reason: "Regrant test.",
          },
        );
        assert.equal(response.status, 200);
        assert.equal(response.body.data.status, PlatformAdminStatus.ACTIVE);
        assert.equal(response.body.data.role, PlatformAdminRole.PLATFORM_REVIEWER);

        const audit = await prisma.platformAuditLog.findFirst({
          where: {
            targetAdminId: createdAdmin.id,
            action: PlatformAuditAction.ADMIN_REGRANTED,
          },
        });
        assert.ok(audit, "Audit record must be written");
      });

      // ==================================================
      // Concurrency: duplicate creation for same user
      // ==================================================

      await t.test("concurrent creation requests for same user produce one record", async () => {
        const concurrentUser = await prisma.user.create({
          data: {
            email: `admin-api-concurrent-${suffix}@example.com`,
          },
        });

        const promises = Array.from({ length: 5 }, () =>
          request(
            "POST",
            "/administrators",
            owner.token,
            {
              email: concurrentUser.email,
              role: PlatformAdminRole.PLATFORM_ADMIN,
              reason: "Concurrent creation test.",
            },
          )
        );

        const responses = await Promise.all(promises);
        const successes = responses.filter((r) => r.status === 201);
        const conflicts = responses.filter((r) => r.status === 409);

        assert.equal(successes.length, 1, "Exactly one creation should succeed");
        assert.ok(conflicts.length >= 1, "At least one should conflict");

        const adminCount = await prisma.platformAdmin.count({
          where: { userId: concurrentUser.id },
        });
        assert.equal(adminCount, 1, "Only one administrator record should exist");
      });

      // ==================================================
      // Audit verification
      // ==================================================

      await t.test("audit records contain required fields", async () => {
        const audits = await prisma.platformAuditLog.findMany({
          where: {
            targetUserId: targetUser.id,
          },
        });

        assert.ok(audits.length > 0, "Audit records must exist");

        const provisioned = audits.find(
          (a) => a.action === PlatformAuditAction.ADMIN_PROVISIONED
        );
        assert.ok(provisioned, "ADMIN_PROVISIONED audit record must exist");

        assert.equal(
          provisioned.actorType,
          PlatformAuditActorType.PLATFORM_ADMIN
        );
        assert.equal(provisioned.source, PlatformAuditSource.ADMIN_API);
        assert.ok(provisioned.actorAdminId, "Actor admin ID must be recorded");
        assert.ok(
          provisioned.targetAdminId,
          "Target admin ID must be recorded"
        );
        assert.ok(provisioned.targetUserId, "Target user ID must be recorded");
        assert.ok(provisioned.createdAt, "Timestamp must be recorded");
      });
    } finally {
      if (server) {
        server.close();
        await once(server, "close");
      }
      await closeRedis();
    }
  },
);
