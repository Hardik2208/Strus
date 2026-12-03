import { Prisma } from "../../../generated/prisma/client.js";
import { prisma } from "../../../core/database/prisma.js";

import { OAuthProvider } from "../../../generated/prisma/enums.js";

export class AuthRepository {
  // ==================================================
  // User
  // ==================================================

  static findUserByEmail(email: string) {
    return prisma.user.findUnique({
      where: {
        email,
      },
    });
  }

  static findUserById(id: string) {
    return prisma.user.findUnique({
      where: {
        id,
      },
    });
  }

  static createUser(
    data: Prisma.UserCreateInput
  ) {
    return prisma.user.create({
      data,
    });
  }

  static deleteUser(userId: string) {
    return prisma.user.delete({
      where: {
        id: userId,
      },
    });
  }

  static updateLastLogin(
    userId: string,
    client: Prisma.TransactionClient | typeof prisma = prisma
  ) {
    return client.user.update({
      where: {
        id: userId,
      },
      data: {
        lastLoginAt: new Date(),
      },
    });
  }

  /**
   * Locks the user row for the duration of login/session creation. A
   * suspension takes the same lock, so a session can never be created from a
   * stale ACTIVE read while a suspension is committing.
   */
  static async lockUserForAuth(
    tx: Prisma.TransactionClient,
    userId: string
  ): Promise<{
    id: string;
    status: string;
    deletedAt: Date | null;
    profileCompleted: boolean;
  } | null> {
    const rows = await tx.$queryRaw<
      Array<{
        id: string;
        status: string;
        deletedAt: Date | null;
        profileCompleted: boolean;
      }>
    >`
      SELECT
        "id",
        "status"::text AS "status",
        "deleted_at" AS "deletedAt",
        "profile_completed" AS "profileCompleted"
      FROM "users"
      WHERE "id" = ${userId}::uuid
      FOR UPDATE
    `;

    return rows[0] ?? null;
  }

  // ==================================================
  // Device
  // ==================================================

  static findDevice(
    userId: string,
    deviceIdentifier: string
  ) {
    return prisma.device.findUnique({
      where: {
        userId_deviceIdentifier: {
          userId,
          deviceIdentifier,
        },
      },
    });
  }

  static createDevice(
    data: Prisma.DeviceCreateInput
  ) {
    return prisma.device.create({
      data,
    });
  }

  static upsertDevice(
    userId: string,
    deviceIdentifier: string,
    data: Prisma.DeviceCreateInput,
    client: Prisma.TransactionClient | typeof prisma = prisma
  ) {
    return client.device.upsert({
      where: {
        userId_deviceIdentifier: {
          userId,
          deviceIdentifier,
        },
      },
      create: data,
      update: {
        lastSeenAt: new Date(),
      },
    });
  }

  static updateDeviceLastSeen(
    deviceId: string
  ) {
    return prisma.device.update({
      where: {
        id: deviceId,
      },
      data: {
        lastSeenAt: new Date(),
      },
    });
  }

  // ==================================================
  // OAuth
  // ==================================================

  static findOAuthAccount(
  provider: OAuthProvider,
  providerUserId: string
) {
  return prisma.oAuthAccount.findUnique({
    where: {
      provider_providerUserId: {
        provider,
        providerUserId,
      },
    },
    include: {
      user: true,
    },
  });
}

  static createOAuthAccount(
    data: Prisma.OAuthAccountCreateInput
  ) {
    return prisma.oAuthAccount.create({
      data,
    });
  }
}