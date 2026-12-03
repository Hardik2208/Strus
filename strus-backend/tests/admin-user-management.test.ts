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
  PlatformAuditAction,
  SessionStatus,
  UserStatus,
} from "../src/generated/prisma/enums.js";
import { PasswordUtil } from "../src/modules/auth/utils/password.util.js";
import { JwtUtil } from "../src/modules/auth/utils/jwt.util.js";
import { TokenUtil } from "../src/modules/auth/utils/token.util.js";

const integrationEnabled = process.env.STRUS_ADMIN_INTEGRATION === "1";

const TEST_PASSWORD = "Phase2D!User#2026";

interface TestAccount {
  userId: string;
  email: string;
  token: string;
  refreshToken: string;
}

async function createAccount(
  suffix: string,
  label: string,
  options: { password?: boolean } = {},
): Promise<TestAccount> {
  const email = `admin-users-${label}-${suffix}@example.com`;

  const user = await prisma.user.create({
    data: {
      email,
      ...(options.password === false
        ? {}
        : {
            passwordHash: await PasswordUtil.hash(TEST_PASSWORD),
          }),
      profileCompleted: true,
    },
  });

  const device = await prisma.device.create({
    data: {
      userId: user.id,
      deviceIdentifier: `admin-users-device-${label}-${suffix}`,
      deviceName: "Admin user management test",
      platform: DevicePlatform.WEB,
      lastSeenAt: new Date(),
    },
  });

  const sessionId = randomUUID();

  const refreshToken = JwtUtil.signRefreshToken({
    userId: user.id,
    sessionId,
    deviceId: device.id,
  });

  const session = await prisma.session.create({
    data: {
      id: sessionId,
      userId: user.id,
      deviceId: device.id,
      refreshTokenHash: TokenUtil.hash(refreshToken),
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      lastActivityAt: new Date(),
    },
  });

  return {
    userId: user.id,
    email,
    refreshToken,
    token: JwtUtil.signAccessToken({
      userId: user.id,
      sessionId: session.id,
      deviceId: device.id,
    }),
  };
}

async function createPlatformAdmin(
  account: TestAccount,
  role: PlatformAdminRole,
) {
  return prisma.platformAdmin.create({
    data: {
      userId: account.userId,
      role,
      status: PlatformAdminStatus.ACTIVE,
    },
  });
}

test(
  "platform user management enforces authorization and account lifecycle",
  { skip: !integrationEnabled },
  async (t) => {
    const suffix = randomUUID().replace(/-/g, "").slice(0, 12);

    let server: Server | null = null;

    try {
      await connectRedis();

      server = app.listen(0);
      await once(server, "listening");

      const address = server.address();
      assert.ok(address && typeof address !== "string");

      const base = `http://127.0.0.1:${address.port}${env.API_PREFIX}`;

      const request = async (
        method: string,
        path: string,
        options: {
          token?: string;
          body?: unknown;
        } = {},
      ) => {
        const response = await fetch(`${base}${path}`, {
          method,
          headers: {
            ...(options.token
              ? { Authorization: `Bearer ${options.token}` }
              : {}),
            ...(options.body !== undefined
              ? { "Content-Type": "application/json" }
              : {}),
          },
          ...(options.body !== undefined
            ? { body: JSON.stringify(options.body) }
            : {}),
        });

        return {
          status: response.status,
          body: await response.json(),
        };
      };

      const login = (email: string) =>
        request("POST", "/auth/login", {
          body: {
            email,
            password: TEST_PASSWORD,
            deviceIdentifier: `login-device-${suffix}`,
            deviceName: "Login test",
            platform: "WEB",
          },
        });

      const superAdminAccount = await createAccount(
        suffix,
        "super-admin",
      );

      const superAdmin = await createPlatformAdmin(
        superAdminAccount,
        PlatformAdminRole.PLATFORM_SUPER_ADMIN,
      );

      const platformAdminAccount = await createAccount(
        suffix,
        "platform-admin",
      );

      await createPlatformAdmin(
        platformAdminAccount,
        PlatformAdminRole.PLATFORM_ADMIN,
      );

      const reviewerAccount = await createAccount(
        suffix,
        "reviewer",
      );

      await createPlatformAdmin(
        reviewerAccount,
        PlatformAdminRole.PLATFORM_REVIEWER,
      );

      const target = await createAccount(suffix, "target");

      const secondTarget = await createAccount(
        suffix,
        "second-target",
      );

      const deletedTarget = await createAccount(
        suffix,
        "deleted-target",
      );

      await prisma.user.update({
        where: { id: deletedTarget.userId },
        data: {
          status: UserStatus.DELETED,
          deletedAt: new Date(),
        },
      });

      await t.test(
        "unauthenticated, ordinary and reviewer callers are denied",
        async () => {
          const anonymous = await request("GET", "/admin/users");

          assert.equal(anonymous.status, 401);

          const ordinary = await request(
            "GET",
            "/admin/users",
            { token: target.token },
          );

          assert.equal(ordinary.status, 403);
          assert.equal(
            ordinary.body.code,
            "PLATFORM_ACCESS_DENIED",
          );

          const reviewerRead = await request(
            "GET",
            "/admin/users",
            { token: reviewerAccount.token },
          );

          assert.equal(reviewerRead.status, 403);
          assert.equal(
            reviewerRead.body.code,
            "PLATFORM_ACCESS_DENIED",
          );

          const reviewerMutation = await request(
            "POST",
            `/admin/users/${target.userId}/suspend`,
            {
              token: reviewerAccount.token,
              body: { reason: "reviewer must not mutate" },
            },
          );

          assert.equal(reviewerMutation.status, 403);
          assert.equal(
            reviewerMutation.body.code,
            "PLATFORM_ACCESS_DENIED",
          );

          const stillActive = await prisma.user.findUnique({
            where: { id: target.userId },
            select: { status: true },
          });

          assert.equal(stillActive?.status, UserStatus.ACTIVE);
        },
      );

      await t.test(
        "platform admins can read users but cannot change status",
        async () => {
          const list = await request("GET", "/admin/users", {
            token: platformAdminAccount.token,
          });

          assert.equal(list.status, 200);
          assert.equal(list.body.success, true);
          assert.ok(Array.isArray(list.body.data.items));

          const detail = await request(
            "GET",
            `/admin/users/${target.userId}`,
            { token: platformAdminAccount.token },
          );

          assert.equal(detail.status, 200);
          assert.equal(detail.body.data.id, target.userId);

          const mutation = await request(
            "POST",
            `/admin/users/${target.userId}/suspend`,
            {
              token: platformAdminAccount.token,
              body: { reason: "platform admin cannot suspend" },
            },
          );

          assert.equal(mutation.status, 403);
          assert.equal(
            mutation.body.code,
            "PLATFORM_ACCESS_DENIED",
          );
        },
      );

      await t.test(
        "listing supports search, status filters and stable cursors",
        async () => {
          const search = await request(
            "GET",
            `/admin/users?q=${encodeURIComponent(
              `admin-users-second-target-${suffix}`,
            )}`,
            { token: superAdminAccount.token },
          );

          assert.equal(search.status, 200);
          assert.equal(search.body.data.items.length, 1);
          assert.equal(
            search.body.data.items[0].id,
            secondTarget.userId,
          );

          const byId = await request(
            "GET",
            `/admin/users?q=${secondTarget.userId}`,
            { token: superAdminAccount.token },
          );

          assert.equal(byId.status, 200);
          assert.equal(byId.body.data.items.length, 1);
          assert.equal(
            byId.body.data.items[0].id,
            secondTarget.userId,
          );

          const deleted = await request(
            "GET",
            "/admin/users?status=DELETED",
            { token: superAdminAccount.token },
          );

          assert.equal(deleted.status, 200);
          assert.ok(
            deleted.body.data.items.every(
              (item: { status: string }) =>
                item.status === UserStatus.DELETED,
            ),
          );

          const firstPage = await request(
            "GET",
            `/admin/users?q=${encodeURIComponent(
              `admin-users-`,
            )}&limit=2`,
            { token: superAdminAccount.token },
          );

          assert.equal(firstPage.status, 200);
          assert.equal(firstPage.body.data.items.length, 2);
          assert.equal(firstPage.body.data.hasMore, true);
          assert.equal(
            typeof firstPage.body.data.nextCursor,
            "string",
          );

          const secondPage = await request(
            "GET",
            `/admin/users?q=${encodeURIComponent(
              `admin-users-`,
            )}&limit=2&cursor=${encodeURIComponent(
              firstPage.body.data.nextCursor,
            )}`,
            { token: superAdminAccount.token },
          );

          assert.equal(secondPage.status, 200);

          const firstIds = firstPage.body.data.items.map(
            (item: { id: string }) => item.id,
          );

          const secondIds = secondPage.body.data.items.map(
            (item: { id: string }) => item.id,
          );

          assert.equal(
            firstIds.some((id: string) =>
              secondIds.includes(id),
            ),
            false,
          );

          const invalidCursor = await request(
            "GET",
            "/admin/users?cursor=not-a-cursor",
            { token: superAdminAccount.token },
          );

          assert.equal(invalidCursor.status, 400);
        },
      );

      await t.test(
        "detail responses never expose credentials or session secrets",
        async () => {
          const detail = await request(
            "GET",
            `/admin/users/${target.userId}`,
            { token: superAdminAccount.token },
          );

          assert.equal(detail.status, 200);

          const serialized = JSON.stringify(detail.body);

          for (const forbidden of [
            "passwordHash",
            "refreshTokenHash",
            "oauthAccounts",
            "deviceIdentifier",
            "sessionId",
          ]) {
            assert.equal(
              serialized.includes(forbidden),
              false,
              `detail leaked ${forbidden}`,
            );
          }

          assert.equal(
            detail.body.data.counts.activeSessions,
            1,
          );
        },
      );

      await t.test(
        "suspension revokes sessions, blocks HTTP, refresh and login, and writes audit",
        async () => {
          const before = await request("GET", "/auth/me", {
            token: target.token,
          });

          assert.equal(before.status, 200);

          const suspended = await request(
            "POST",
            `/admin/users/${target.userId}/suspend`,
            {
              token: superAdminAccount.token,
              body: {
                reason: "  Repeated   policy violations  ",
              },
            },
          );

          assert.equal(suspended.status, 200);
          assert.equal(
            suspended.body.data.status,
            UserStatus.SUSPENDED,
          );

          const sessions = await prisma.session.findMany({
            where: { userId: target.userId },
            select: { status: true },
          });

          assert.ok(sessions.length > 0);
          assert.ok(
            sessions.every(
              (session) =>
                session.status === SessionStatus.REVOKED,
            ),
          );

          const blockedHttp = await request(
            "GET",
            "/auth/me",
            { token: target.token },
          );

          assert.equal(blockedHttp.status, 401);
          assert.equal(
            blockedHttp.body.code,
            "SESSION_REVOKED",
          );

          const blockedRefresh = await request(
            "POST",
            "/auth/refresh-token",
            {
              body: { refreshToken: target.refreshToken },
            },
          );

          assert.equal(blockedRefresh.status, 401);

          const blockedLogin = await login(target.email);

          assert.equal(blockedLogin.status, 403);
          assert.equal(blockedLogin.body.code, "FORBIDDEN");

          const audit = await prisma.platformAuditLog.findFirst({
            where: {
              actorAdminId: superAdmin.id,
              targetUserId: target.userId,
              action: PlatformAuditAction.USER_SUSPENDED,
            },
            orderBy: { createdAt: "desc" },
          });

          assert.ok(audit);
          assert.equal(audit.actorType, "PLATFORM_ADMIN");
          assert.equal(audit.source, "ADMIN_API");

          const metadata = audit.metadata as {
            reason?: string;
            fromStatus?: string;
            toStatus?: string;
          };

          assert.equal(
            metadata.reason,
            "Repeated policy violations",
          );
          assert.equal(metadata.fromStatus, UserStatus.ACTIVE);
          assert.equal(
            metadata.toStatus,
            UserStatus.SUSPENDED,
          );

          const repeat = await request(
            "POST",
            `/admin/users/${target.userId}/suspend`,
            {
              token: superAdminAccount.token,
              body: { reason: "again" },
            },
          );

          assert.equal(repeat.status, 409);
          assert.equal(
            repeat.body.code,
            "PLATFORM_INVALID_TRANSITION",
          );
        },
      );

      await t.test(
        "reactivation permits a new login without restoring old sessions",
        async () => {
          const reactivated = await request(
            "POST",
            `/admin/users/${target.userId}/reactivate`,
            {
              token: superAdminAccount.token,
              body: { reason: "appeal accepted" },
            },
          );

          assert.equal(reactivated.status, 200);
          assert.equal(
            reactivated.body.data.status,
            UserStatus.ACTIVE,
          );

          const oldToken = await request("GET", "/auth/me", {
            token: target.token,
          });

          assert.equal(oldToken.status, 401);

          const newLogin = await login(target.email);

          assert.equal(newLogin.status, 200);
          assert.equal(
            typeof newLogin.body.data.accessToken,
            "string",
          );

          const audit = await prisma.platformAuditLog.findFirst({
            where: {
              actorAdminId: superAdmin.id,
              targetUserId: target.userId,
              action: PlatformAuditAction.USER_REACTIVATED,
            },
            orderBy: { createdAt: "desc" },
          });

          assert.ok(audit);

          const repeat = await request(
            "POST",
            `/admin/users/${target.userId}/reactivate`,
            {
              token: superAdminAccount.token,
              body: { reason: "again" },
            },
          );

          assert.equal(repeat.status, 409);
        },
      );

      await t.test(
        "invalid targets and self-suspension are rejected",
        async () => {
          const missing = await request(
            "POST",
            `/admin/users/${randomUUID()}/suspend`,
            {
              token: superAdminAccount.token,
              body: { reason: "missing" },
            },
          );

          assert.equal(missing.status, 404);

          const self = await request(
            "POST",
            `/admin/users/${superAdminAccount.userId}/suspend`,
            {
              token: superAdminAccount.token,
              body: { reason: "self" },
            },
          );

          assert.equal(self.status, 409);
          assert.equal(
            self.body.code,
            "PLATFORM_INVALID_TRANSITION",
          );

          const deleted = await request(
            "POST",
            `/admin/users/${deletedTarget.userId}/suspend`,
            {
              token: superAdminAccount.token,
              body: { reason: "deleted" },
            },
          );

          assert.equal(deleted.status, 409);
          assert.equal(
            deleted.body.code,
            "PLATFORM_USER_NOT_ELIGIBLE",
          );

          const missingReason = await request(
            "POST",
            `/admin/users/${secondTarget.userId}/suspend`,
            {
              token: superAdminAccount.token,
              body: {},
            },
          );

          assert.equal(missingReason.status, 400);
        },
      );

      await t.test(
        "invalid query parameters are rejected",
        async () => {
          const badStatus = await request(
            "GET",
            "/admin/users?status=PENDING",
            { token: superAdminAccount.token },
          );

          assert.equal(badStatus.status, 400);

          const badLimit = await request(
            "GET",
            "/admin/users?limit=1000",
            { token: superAdminAccount.token },
          );

          assert.equal(badLimit.status, 400);
        },
      );
    } finally {
      if (server) {
        server.close();
        server.closeAllConnections();
        await once(server, "close");
      }

      await closeRedis();
    }
  },
);
