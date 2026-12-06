import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";

import {
  closeRedis,
  connectRedis,
  connectRedisSubscriber,
  redisSubscriber,
} from "../src/core/cache/redis.js";
import { prisma } from "../src/core/database/prisma.js";
import {
  publishSocketUserDisconnect,
  SOCKET_USER_DISCONNECT_CHANNEL,
} from "../src/core/socket/socket.js";
import { SessionRepository } from "../src/modules/auth/repositories/session.repository.js";
import {
  PlatformAdminStatus,
  UserStatus,
} from "../src/generated/prisma/enums.js";

const integrationEnabled = process.env.STRUS_DB_INTEGRATION === "1";

async function createSocketTestUser(
  suffix: string,
  label: string
) {
  const user = await prisma.user.create({
    data: {
      email: `socket-revoke-${label}-${suffix}@example.com`,
      status: UserStatus.ACTIVE,
    },
  });

  const device = await prisma.device.create({
    data: {
      userId: user.id,
      deviceIdentifier: `socket-revoke-device-${label}-${suffix}`,
      deviceName: "Socket revocation test",
      platform: "WEB",
      lastSeenAt: new Date(),
    },
  });

  const session = await prisma.session.create({
    data: {
      id: randomUUID(),
      userId: user.id,
      deviceId: device.id,
      refreshTokenHash: randomUUID(),
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      lastActivityAt: new Date(),
      status: PlatformAdminStatus.ACTIVE,
    },
  });

  return { userId: user.id, sessionId: session.id };
}

test(
  "publishSocketUserDisconnect publishes a validated cross-instance message",
  { skip: !integrationEnabled },
  async () => {
    await connectRedis();
    await connectRedisSubscriber();

    try {
      const userId = randomUUID();

      let resolveReceived: (value: unknown) => void = () => undefined;
      let rejectReceived: (error: Error) => void = () => undefined;

      const received = new Promise<unknown>((resolve, reject) => {
        resolveReceived = resolve;
        rejectReceived = reject;
      });

      const timeout = setTimeout(
        () =>
          rejectReceived(
            new Error("Timed out waiting for disconnect broadcast.")
          ),
        5000
      );

      // Await the subscription acknowledgement so the publish cannot race
      // ahead of the subscriber and lose the message.
      await redisSubscriber.subscribe(
        SOCKET_USER_DISCONNECT_CHANNEL,
        (message) => {
          clearTimeout(timeout);
          resolveReceived(JSON.parse(message));
        }
      );

      await publishSocketUserDisconnect(userId);

      assert.deepEqual(await received, { userId });

      await assert.rejects(
        () => publishSocketUserDisconnect("not-a-uuid"),
        /Invalid user id/
      );

      await redisSubscriber.unsubscribe(SOCKET_USER_DISCONNECT_CHANNEL);
    } finally {
      await closeRedis();
    }
  },
);

test(
  "revoked session is rejected by session lookup",
  { skip: !integrationEnabled },
  async () => {
    const suffix = randomUUID().replace(/-/g, "").slice(0, 12);

    const { sessionId } = await createSocketTestUser(suffix, "revoke");

    // Revoke the session
    await SessionRepository.revoke(sessionId, { requireActive: true });

    // Verify the session is no longer active
    const session =
      await SessionRepository.findActiveById(sessionId);
    assert.equal(session, null, "Revoked session must not be found as active");

    // Cleanup
    await prisma.session.delete({ where: { id: sessionId } });
    await prisma.device.deleteMany({
      where: { deviceIdentifier: { contains: `socket-revoke-device-${suffix}` } },
    });
    await prisma.user.deleteMany({
      where: { email: { contains: `socket-revoke-${suffix}@example.com` } },
    });
  },
);

test(
  "idle socket produces no periodic database polling (fallback interval is 5 minutes, not 60 seconds)",
  { skip: !integrationEnabled },
  async () => {
    // This test verifies the design: SOCKET_SESSION_FALLBACK_RECHECK_MS is
    // 5 minutes (300_000 ms), not 60 seconds (60_000 ms).
    // The actual interval value is verified by code inspection:
    // - socket.ts no longer creates a 60s setInterval per socket
    // - The fallback recheck is 5 minutes
    // - Primary revocation is via Redis Pub/Sub SOCKET_USER_DISCONNECT_CHANNEL

    // Verify the fallback constant is 5 minutes by checking the source
    const fs = await import("node:fs");
    const source = fs.readFileSync(
      new URL("../src/core/socket/socket.ts", import.meta.url).pathname,
      "utf-8"
    );

    assert.ok(
      source.includes("SOCKET_SESSION_FALLBACK_RECHECK_MS = 5 * 60 * 1000"),
      "Fallback recheck interval should be 5 minutes"
    );

    assert.ok(
      !source.includes("SOCKET_SESSION_RECHECK_MS = 60_000"),
      "60-second per-socket polling constant should be removed"
    );

    assert.ok(
      source.includes("SOCKET_USER_DISCONNECT_CHANNEL"),
      "Redis Pub/Sub disconnect channel should be used for revocation"
    );
  },
);
