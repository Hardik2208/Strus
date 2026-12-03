import { prisma } from "../../../core/database/prisma.js";
import type { Prisma } from "../../../generated/prisma/client.js";
import {
  NotificationDeliveryStatus,
} from "../../../generated/prisma/enums.js";

export interface DueDelivery {
  id: string;
  recipientId: string;
  channel: "EMAIL" | "SOCKET";
  attempts: number;
  maxAttempts: number;
}

const STALE_AFTER_MS = 5 * 60 * 1000;

export class NotificationDeliveryRepository {
  static async createMany(
    tx: Prisma.TransactionClient,
    data: Prisma.NotificationDeliveryCreateManyInput[]
  ): Promise<void> {
    if (data.length === 0) {
      return;
    }

    await tx.notificationDelivery.createMany({
      data,
      skipDuplicates: true,
    });
  }

  static async findDueForEvent(
    eventId: string
  ): Promise<DueDelivery[]> {
    const staleBefore = new Date(
      Date.now() - STALE_AFTER_MS
    );

    return prisma.notificationDelivery.findMany({
      where: {
        eventId,
        OR: [
          {
            status: {
              in: [
                NotificationDeliveryStatus.PENDING,
                NotificationDeliveryStatus.FAILED,
              ],
            },
            availableAt: { lte: new Date() },
          },
          {
            status:
              NotificationDeliveryStatus.PROCESSING,
            lockedAt: { lt: staleBefore },
          },
        ],
      },
      select: {
        id: true,
        recipientId: true,
        channel: true,
        attempts: true,
        maxAttempts: true,
      },
      orderBy: {
        availableAt: "asc",
      },
    }) as Promise<DueDelivery[]>;
  }

  static async claim(
    id: string
  ): Promise<boolean> {
    const staleBefore = new Date(
      Date.now() - STALE_AFTER_MS
    );

    const claimed =
      await prisma.notificationDelivery.updateMany({
        where: {
          id,
          OR: [
            {
              status: {
                in: [
                  NotificationDeliveryStatus.PENDING,
                  NotificationDeliveryStatus.FAILED,
                ],
              },
              availableAt: { lte: new Date() },
            },
            {
              status:
                NotificationDeliveryStatus.PROCESSING,
              lockedAt: { lt: staleBefore },
            },
          ],
        },
        data: {
          status:
            NotificationDeliveryStatus.PROCESSING,
          attempts: { increment: 1 },
          lockedAt: new Date(),
        },
      });

    return claimed.count === 1;
  }

  static async markSent(id: string): Promise<void> {
    await prisma.notificationDelivery.update({
      where: { id },
      data: {
        status: NotificationDeliveryStatus.SENT,
        sentAt: new Date(),
        lockedAt: null,
        lastError: null,
      },
    });
  }

  static async markFailed(
    id: string,
    attempts: number,
    maxAttempts: number,
    error: unknown,
    retryAt: Date
  ): Promise<void> {
    const terminal = attempts >= maxAttempts;

    await prisma.notificationDelivery.update({
      where: { id },
      data: {
        status: terminal
          ? NotificationDeliveryStatus.DEAD
          : NotificationDeliveryStatus.FAILED,
        availableAt: retryAt,
        lockedAt: null,
        lastError:
          error instanceof Error
            ? `${error.name}: ${error.message}`.slice(0, 4000)
            : String(error).slice(0, 4000),
      },
    });
  }
}

export function computeDeliveryRetryDelaySeconds(
  attempts: number
): number {
  return Math.min(
    10 * 2 ** Math.max(0, attempts - 1),
    600
  );
}
