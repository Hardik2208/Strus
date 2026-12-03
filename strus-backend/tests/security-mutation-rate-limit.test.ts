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
} from "../src/generated/prisma/enums.js";
import { JwtUtil } from "../src/modules/auth/utils/jwt.util.js";

const integrationEnabled =
  process.env.STRUS_SECURITY_INTEGRATION === "1";

test(
  "authenticated mutations are limited per user over HTTP",
  { skip: !integrationEnabled },
  async () => {
    const suffix = randomUUID().replace(/-/g, "").slice(0, 12);
    let server: Server | null = null;
    let userId: string | null = null;

    try {
      await connectRedis();

      const user = await prisma.user.create({
        data: {
          email: `security-rate-limit-${suffix}@example.com`,
          profile: {
            create: {
              username: `sec_rate_${suffix}`.slice(0, 30),
              firstName: "Security",
              lastName: "RateLimit",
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
          deviceIdentifier: `device-rate-limit-${suffix}`,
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

      let notFoundResponses = 0;
      let rateLimitedResponses = 0;
      let retryAfter: string | null = null;

      // A nonexistent session ID is a harmless authenticated mutation that
      // reaches the controller as a 404. The 121st request must be rejected
      // by the user-scoped limiter before reaching the controller.
      const missingSessionId = randomUUID();

      for (let attempt = 1; attempt <= 121; attempt += 1) {
        const response = await fetch(
          `${base}/auth/sessions/${missingSessionId}`,
          {
            method: "DELETE",
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }
        );

        if (response.status === 404) {
          notFoundResponses += 1;
        } else if (response.status === 429) {
          rateLimitedResponses += 1;
          retryAfter = response.headers.get("Retry-After");
        } else {
          assert.fail(
            `unexpected status ${response.status} on attempt ${attempt}`
          );
        }
      }

      assert.equal(notFoundResponses, 120);
      assert.equal(rateLimitedResponses, 1);
      assert.ok(retryAfter);
      assert.ok(Number(retryAfter) > 0);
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
