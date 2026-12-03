import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import { once } from "node:events";
import test from "node:test";

import { createWorkspaceSchema } from "../src/modules/workspace/dtos/create-workspace.dto.js";
import app from "../src/app.js";
import { env } from "../src/core/config/env.js";
import { prisma } from "../src/core/database/prisma.js";
import {
  closeRedis,
  connectRedis,
} from "../src/core/cache/redis.js";
import {
  DevicePlatform,
} from "../src/generated/prisma/enums.js";
import { JwtUtil } from "../src/modules/auth/utils/jwt.util.js";

const integrationEnabled =
  process.env.STRUS_SECURITY_INTEGRATION === "1";

test("workspace create schema accepts valid input and trims names", () => {
  const parsed = createWorkspaceSchema.parse({
    name: "  Security workspace  ",
    description: "  A description  ",
  });

  assert.equal(parsed.name, "Security workspace");
  assert.equal(parsed.description, "A description");
});

test("workspace create schema rejects missing and invalid values", () => {
  const missing = createWorkspaceSchema.safeParse({});
  assert.equal(missing.success, false);
  if (!missing.success) {
    const flattened = missing.error.flatten();
    assert.ok(flattened.fieldErrors.name);
  }

  const invalid = createWorkspaceSchema.safeParse({
    name: "ab",
    description: "x".repeat(1001),
  });
  assert.equal(invalid.success, false);
  if (!invalid.success) {
    const flattened = invalid.error.flatten();
    assert.ok(flattened.fieldErrors.name);
    assert.ok(flattened.fieldErrors.description);
  }
});

test("workspace create schema strips unexpected fields", () => {
  const parsed = createWorkspaceSchema.parse({
    name: "Security workspace",
    description: "Allowed",
    workspaceType: "PERSONAL",
    ownerId: "attacker-controlled",
  });

  assert.deepEqual(parsed, {
    name: "Security workspace",
    description: "Allowed",
  });
});

test(
  "workspace create endpoint returns structured validation errors",
  { skip: !integrationEnabled },
  async () => {
    const suffix = randomUUID().replace(/-/g, "").slice(0, 12);
    let server: Server | null = null;
    let userId: string | null = null;

    try {
      await connectRedis();

      const user = await prisma.user.create({
        data: {
          email: `security-ws-validation-${suffix}@example.com`,
          profile: {
            create: {
              username: `sec_ws_${suffix}`.slice(0, 30),
              firstName: "Security",
              lastName: "Workspace",
              countryCode: "US",
              timezone: "UTC",
            },
          },
        },
      });

      userId = user.id;

      const device = await prisma.device.create({
        data: {
          userId: user.id,
          deviceIdentifier: `device-ws-validation-${suffix}`,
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

      const token = JwtUtil.signAccessToken({
        userId: user.id,
        sessionId: session.id,
        deviceId: device.id,
      });

      server = app.listen(0);
      await once(server, "listening");

      const address = server.address();
      assert.ok(address && typeof address !== "string");

      const base =
        `http://127.0.0.1:${address.port}${env.API_PREFIX}`;

      const postWorkspace = async (body: unknown) => {
        const response = await fetch(`${base}/workspaces`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
        });

        return {
          status: response.status,
          body: await response.json(),
        };
      };

      const missing = await postWorkspace({});
      assert.equal(missing.status, 400);
      assert.equal(missing.body.success, false);
      assert.equal(
        missing.body.code,
        "VALIDATION_ERROR"
      );
      assert.ok(missing.body.errors?.fieldErrors?.name);

      const invalid = await postWorkspace({
        name: "ab",
        description: "x".repeat(1001),
      });
      assert.equal(invalid.status, 400);
      assert.equal(
        invalid.body.code,
        "VALIDATION_ERROR"
      );
      assert.ok(invalid.body.errors?.fieldErrors?.name);
      assert.ok(
        invalid.body.errors?.fieldErrors?.description
      );

      const validWithUnexpected = await postWorkspace({
        name: "  Security workspace  ",
        description: "  Valid description  ",
        workspaceType: "PERSONAL",
        ownerId: "attacker-controlled",
      });

      assert.equal(validWithUnexpected.status, 201);
      assert.equal(
        validWithUnexpected.body.data.name,
        "Security workspace"
      );
      assert.equal(
        validWithUnexpected.body.data.description,
        "Valid description"
      );
      assert.equal(
        validWithUnexpected.body.data.workspaceType,
        "TEAM"
      );
      assert.equal(
        JSON.stringify(validWithUnexpected.body).includes(
          "attacker-controlled"
        ),
        false
      );
    } finally {
      if (server) {
        await new Promise<void>((resolve) =>
          server!.close(() => resolve())
        );
      }

      if (userId) {
        await prisma.user.deleteMany({
          where: { id: userId },
        });
      }

      await closeRedis();
      await prisma.$disconnect();
    }
  }
);
