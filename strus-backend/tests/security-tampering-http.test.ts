import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import { once } from "node:events";
import test from "node:test";

import app from "../src/app.js";
import { env } from "../src/core/config/env.js";
import { prisma } from "../src/core/database/prisma.js";
import {
  closeRedis,
  connectRedis,
} from "../src/core/cache/redis.js";
import {
  DevicePlatform,
  WorkspaceRole,
  WorkspaceType,
} from "../src/generated/prisma/enums.js";
import { JwtUtil } from "../src/modules/auth/utils/jwt.util.js";

const integrationEnabled =
  process.env.STRUS_SECURITY_INTEGRATION === "1";

interface TestAccount {
  userId: string;
  token: string;
}

async function createAccount(
  suffix: string,
  label: string
): Promise<TestAccount> {
  const user = await prisma.user.create({
    data: {
      email: `security-${label}-${suffix}@example.com`,
      profile: {
        create: {
          username: `sec_${label}_${suffix}`.slice(0, 30),
          firstName: "Security",
          lastName: label,
          countryCode: "US",
          timezone: "UTC",
        },
      },
    },
  });

  const device = await prisma.device.create({
    data: {
      userId: user.id,
      deviceIdentifier: `device-${label}-${suffix}`,
      deviceName: "Security test",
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
  "resource IDs and spoofed identity headers cannot cross account boundaries",
  { skip: !integrationEnabled },
  async () => {
    const suffix = randomUUID().replace(/-/g, "").slice(0, 12);
    let server: Server | null = null;
    let owner: TestAccount | null = null;
    let outsider: TestAccount | null = null;

    try {
      await connectRedis();

      owner = await createAccount(suffix, "owner");
      outsider = await createAccount(suffix, "outsider");

      const workspace = await prisma.workspace.create({
        data: {
          ownerId: owner.userId,
          name: `Security workspace ${suffix}`,
          slug: `security-workspace-${suffix}`,
          workspaceType: WorkspaceType.PERSONAL,
          members: {
            create: {
              userId: owner.userId,
              role: WorkspaceRole.OWNER,
            },
          },
        },
      });

      const workspaceId = workspace.id;

      server = app.listen(0);
      await once(server, "listening");

      const address = server.address();
      assert.ok(address && typeof address !== "string");

      const base =
        `http://127.0.0.1:${address.port}${env.API_PREFIX}`;

      const request = async (
        path: string,
        token?: string,
        headers?: Record<string, string>
      ) => {
        const response = await fetch(`${base}${path}`, {
          headers: {
            ...(token
              ? { Authorization: `Bearer ${token}` }
              : {}),
            ...headers,
          },
        });

        return {
          status: response.status,
          body: await response.json(),
        };
      };

      // Positive case: the owner can read the workspace.
      const ownerRead = await request(
        `/workspaces/${workspaceId}`,
        owner.token
      );

      assert.equal(ownerRead.status, 200);
      assert.equal(ownerRead.body.data.id, workspaceId);

      // Negative case: another authenticated account cannot read it by ID.
      const outsiderRead = await request(
        `/workspaces/${workspaceId}`,
        outsider.token
      );

      assert.equal(outsiderRead.status, 404);
      assert.equal(
        JSON.stringify(outsiderRead.body).includes(workspaceId),
        false
      );

      // Negative case: member and audit routes are also resource-scoped.
      for (const path of [
        `/workspaces/${workspaceId}/members`,
        `/workspaces/${workspaceId}/audit`,
      ]) {
        const result = await request(path, outsider.token);
        assert.equal(result.status, 404);
      }

      // Tampering case: an identity header must not change list scope.
      const tamperedList = await request(
        "/workspaces",
        outsider.token,
        { "x-user-id": owner.userId }
      );

      assert.equal(tamperedList.status, 200);
      assert.equal(
        JSON.stringify(tamperedList.body).includes(workspaceId),
        false
      );

      // Negative case: no token is rejected.
      const anonymous = await request(
        `/workspaces/${workspaceId}`
      );

      assert.equal(anonymous.status, 401);
    } finally {
      if (server) {
        await new Promise<void>((resolve) =>
          server!.close(() => resolve())
        );
      }

      if (owner || outsider) {
        await prisma.user.deleteMany({
          where: {
            id: {
              in: [
                owner?.userId ?? "",
                outsider?.userId ?? "",
              ],
            },
          },
        });
      }

      await closeRedis();
      await prisma.$disconnect();
    }
  }
);
