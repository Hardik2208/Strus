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
  DevicePlatform,
  PlatformAdminRole,
  PlatformAdminStatus,
  WorkspaceRole,
  WorkspaceType,
} from "../src/generated/prisma/enums.js";
import { JwtUtil } from "../src/modules/auth/utils/jwt.util.js";

const integrationEnabled = process.env.STRUS_ADMIN_INTEGRATION === "1";

interface TestAccount {
  userId: string;
  token: string;
}

async function createAccount(
  suffix: string,
  label: string,
): Promise<TestAccount> {
  const user = await prisma.user.create({
    data: {
      email: `admin-auth-${label}-${suffix}@example.com`,
    },
  });

  const device = await prisma.device.create({
    data: {
      userId: user.id,
      deviceIdentifier: `admin-auth-device-${label}-${suffix}`,
      deviceName: "Admin authorization test",
      platform: DevicePlatform.WEB,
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

  return {
    userId: user.id,
    token: JwtUtil.signAccessToken({
      userId: user.id,
      sessionId: session.id,
      deviceId: device.id,
    }),
  };
}

test(
  "platform administrator authorization resolves only from PlatformAdmin",
  { skip: !integrationEnabled },
  async (t) => {
    const suffix = randomUUID().replace(/-/g, "").slice(0, 12);

    let server: Server | null = null;

    const createdWorkspaces: string[] = [];

    try {
      await connectRedis();

      server = app.listen(0);
      await once(server, "listening");

      const address = server.address();
      assert.ok(address && typeof address !== "string");

      const base = `http://127.0.0.1:${address.port}${env.API_PREFIX}`;

      const request = async (
        path: string,
        token?: string,
        headers?: Record<string, string>,
      ) => {
        const response = await fetch(`${base}${path}`, {
          headers: {
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            ...headers,
          },
        });

        return {
          status: response.status,
          body: await response.json(),
        };
      };

      await t.test("no token returns 401", async () => {
        const response = await request("/admin/me");
        assert.equal(response.status, 401);
      });

      await t.test(
        "authenticated user without a PlatformAdmin row returns 403",
        async () => {
          const account = await createAccount(suffix, "plain");
          const response = await request("/admin/me", account.token);

          assert.equal(response.status, 403);
          assert.equal(response.body.code, "PLATFORM_ACCESS_DENIED");
        },
      );

      await t.test(
        "workspace OWNER, ADMIN and MEMBER never grant platform access",
        async () => {
          const owner = await createAccount(suffix, "workspace-owner");

          for (const role of [
            WorkspaceRole.OWNER,
            WorkspaceRole.ADMIN,
            WorkspaceRole.MEMBER,
          ]) {
            const member = await createAccount(
              suffix,
              `workspace-member-${role.toLowerCase()}`,
            );

            const workspace = await prisma.workspace.create({
              data:
                role === WorkspaceRole.OWNER
                  ? {
                      ownerId: member.userId,
                      name: `Admin auth owner ${role} ${suffix}`,
                      slug: `admin-auth-owner-${role}-${suffix}`.toLowerCase(),
                      workspaceType: WorkspaceType.PERSONAL,
                      members: {
                        create: {
                          userId: member.userId,
                          role,
                        },
                      },
                    }
                  : {
                      ownerId: owner.userId,
                      name: `Admin auth ${role} ${suffix}`,
                      slug: `admin-auth-${role}-${suffix}`.toLowerCase(),
                      workspaceType: WorkspaceType.PERSONAL,
                      members: {
                        create: [
                          {
                            userId: owner.userId,
                            role: WorkspaceRole.OWNER,
                          },
                          {
                            userId: member.userId,
                            role,
                          },
                        ],
                      },
                    },
            });

            createdWorkspaces.push(workspace.id);

            const response = await request("/admin/me", member.token);

            assert.equal(
              response.status,
              403,
              `${role} must not grant platform access`,
            );
            assert.equal(response.body.code, "PLATFORM_ACCESS_DENIED");

            const adminRow = await prisma.platformAdmin.findUnique({
              where: { userId: member.userId },
            });

            assert.equal(adminRow, null);
          }
        },
      );

      await t.test("ACTIVE PlatformAdmin returns the stored role", async () => {
        const account = await createAccount(suffix, "active-reviewer");

        await prisma.platformAdmin.create({
          data: {
            userId: account.userId,
            role: PlatformAdminRole.PLATFORM_REVIEWER,
            status: PlatformAdminStatus.ACTIVE,
          },
        });

        const response = await request("/admin/me", account.token);

        assert.equal(response.status, 200);
        assert.equal(response.body.success, true);
        assert.equal(
          response.body.data.role,
          PlatformAdminRole.PLATFORM_REVIEWER,
        );
        assert.equal(response.body.data.user.id, account.userId);
      });

      await t.test(
        "SUSPENDED and REVOKED rows are denied even when the user is active",
        async () => {
          const suspended = await createAccount(suffix, "suspended-admin");

          await prisma.platformAdmin.create({
            data: {
              userId: suspended.userId,
              role: PlatformAdminRole.PLATFORM_ADMIN,
              status: PlatformAdminStatus.SUSPENDED,
              suspendedAt: new Date(),
            },
          });

          const suspendedResponse = await request("/admin/me", suspended.token);

          assert.equal(suspendedResponse.status, 403);
          assert.equal(suspendedResponse.body.code, "PLATFORM_ACCESS_DENIED");

          const revoked = await createAccount(suffix, "revoked-admin");

          await prisma.platformAdmin.create({
            data: {
              userId: revoked.userId,
              role: PlatformAdminRole.PLATFORM_ADMIN,
              status: PlatformAdminStatus.REVOKED,
              revokedAt: new Date(),
            },
          });

          const revokedResponse = await request("/admin/me", revoked.token);

          assert.equal(revokedResponse.status, 403);
          assert.equal(revokedResponse.body.code, "PLATFORM_ACCESS_DENIED");
        },
      );

      await t.test(
        "suspension takes effect immediately and restore works without re-login",
        async () => {
          const account = await createAccount(suffix, "live-status");

          const admin = await prisma.platformAdmin.create({
            data: {
              userId: account.userId,
              role: PlatformAdminRole.PLATFORM_ADMIN,
              status: PlatformAdminStatus.ACTIVE,
            },
          });

          const first = await request("/admin/me", account.token);

          assert.equal(first.status, 200);

          await prisma.platformAdmin.update({
            where: { id: admin.id },
            data: {
              status: PlatformAdminStatus.SUSPENDED,
              suspendedAt: new Date(),
            },
          });

          const denied = await request("/admin/me", account.token);

          assert.equal(denied.status, 403);

          await prisma.platformAdmin.update({
            where: { id: admin.id },
            data: {
              status: PlatformAdminStatus.ACTIVE,
              suspendedAt: null,
            },
          });

          const restored = await request("/admin/me", account.token);

          assert.equal(restored.status, 200);
        },
      );

      await t.test(
        "deactivated users lose admin access while their row remains",
        async () => {
          const account = await createAccount(suffix, "deactivated");

          await prisma.platformAdmin.create({
            data: {
              userId: account.userId,
              role: PlatformAdminRole.PLATFORM_ADMIN,
              status: PlatformAdminStatus.ACTIVE,
            },
          });

          const before = await request("/admin/me", account.token);

          assert.equal(before.status, 200);

          await prisma.user.update({
            where: { id: account.userId },
            data: { deletedAt: new Date() },
          });

          const after = await request("/admin/me", account.token);

          assert.equal(after.status, 403);

          const row = await prisma.platformAdmin.findUnique({
            where: { userId: account.userId },
          });

          assert.equal(row?.status, PlatformAdminStatus.ACTIVE);
        },
      );

      await t.test(
        "body, query and header role injection are ignored",
        async () => {
          const plain = await createAccount(suffix, "injection");

          const injected = await request(
            "/admin/me?platformRole=PLATFORM_SUPER_ADMIN&role=PLATFORM_SUPER_ADMIN",
            plain.token,
            {
              "x-platform-role": "PLATFORM_SUPER_ADMIN",
              "x-platform-admin": "true",
            },
          );

          assert.equal(injected.status, 403);

          const reviewer = await createAccount(suffix, "injection-active");

          await prisma.platformAdmin.create({
            data: {
              userId: reviewer.userId,
              role: PlatformAdminRole.PLATFORM_REVIEWER,
              status: PlatformAdminStatus.ACTIVE,
            },
          });

          const stored = await request(
            "/admin/me?platformRole=PLATFORM_SUPER_ADMIN",
            reviewer.token,
            {
              "x-platform-role": "PLATFORM_SUPER_ADMIN",
            },
          );

          assert.equal(stored.status, 200);
          assert.equal(
            stored.body.data.role,
            PlatformAdminRole.PLATFORM_REVIEWER,
          );
        },
      );
    } finally {
      if (server) {
        server.close();
        await once(server, "close");
      }

      if (createdWorkspaces.length > 0) {
        await prisma.workspace.deleteMany({
          where: { id: { in: createdWorkspaces } },
        });
      }

      await closeRedis();
    }
  },
);
