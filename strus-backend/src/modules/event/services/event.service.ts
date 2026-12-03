import { createHash } from "node:crypto";

import { Prisma } from "../../../generated/prisma/client.js";
import { prisma } from "../../../core/database/prisma.js";
import {
  NotificationDeliveryChannel,
  UserStatus,
} from "../../../generated/prisma/enums.js";

import { EventRepository } from "../repositories/event.repository.js";
import { EventMapper } from "../mapper/event.mapper.js";
import { NotificationDispatcherService } from "./notification-dispatcher.service.js";
import { NotificationDeliveryRepository } from "../repositories/notification-delivery.repository.js";
import { canonicalize } from "../utils/event-job-dedupe.js";
import { hasEmailTemplate } from "../utils/event-delivery.js";

import {
  StatusCodes,
} from "http-status-codes";

import type {
  DashboardActivityResponse,
  EventReadAllResponse,
  EventReadResponse,
  EventResponse,
  EventUnreadCountResponse,
} from "../interfaces/event.interface.js";

import type {
  CreateEventDto,
} from "../dtos/create-event.dto.js";

import type {
  EventCursor,
} from "../types/event.types.js";

import {
  perspectiveForAudience,
} from "../utils/event-pagination.js";

import type {
  EventDashboardPerspective,
} from "../utils/event-pagination.js";

import {
  EventNotificationSocketService,
} from "./event-notification.socket.service.js";

import { AppError } from "../../../core/errors/AppError.js";
import { ErrorCode } from "../../../core/errors/ErrorCodes.js";

/**
 * Stable identity for a business notification. Replayed jobs resolve to the
 * same key so event creation is idempotent even after queue retention expires.
 */
export function buildEventSourceKey(
  dto: CreateEventDto
): string {
  const identity = canonicalize({
    type: dto.type,
    audience: dto.audience,
    createdById: dto.createdById,
    resourceType: dto.resourceType,
    resourceId: dto.resourceId,
    title: dto.title.trim(),
    description: dto.description.trim(),
    metadata: dto.metadata,
    recipientIds: [...new Set(dto.recipientIds)].sort(),
  });

  return `evt_${createHash("sha256")
    .update(JSON.stringify(identity))
    .digest("hex")}`;
}

export class EventService {
  // ==================================================
  // Create Event
  // ==================================================

  static async create(
    tx: Prisma.TransactionClient,
    dto: CreateEventDto
  ): Promise<EventResponse> {

    const sourceKey =
      buildEventSourceKey(dto);

    const requestedRecipientIds = [
      ...new Set(dto.recipientIds),
    ].sort();

    const eligibleUsers =
      await tx.user.findMany({
        where: {
          id: {
            in: requestedRecipientIds,
          },
          status: UserStatus.ACTIVE,
          deletedAt: null,
        },
        select: {
          id: true,
        },
      });

    const recipientIds = eligibleUsers
      .map((user) => user.id)
      .sort();

    const event =
      await EventRepository.upsertBySourceKey(tx, {
        type: dto.type,

        audience: dto.audience,

        createdBy: {
          connect: {
            id: dto.createdById,
          },
        },

        resourceType: dto.resourceType,

        resourceId: dto.resourceId,

        title: dto.title.trim(),

        description: dto.description.trim(),

        metadata:
          dto.metadata as Prisma.InputJsonValue,

        sourceKey,
      });

    await EventRepository.createRecipients(
      tx,
      recipientIds.map((userId) => ({
        eventId: event.id,
        userId,
      }))
    );

    const channels:
      NotificationDeliveryChannel[] = [
        NotificationDeliveryChannel.SOCKET,
      ];

    if (hasEmailTemplate(dto.type)) {
      channels.push(
        NotificationDeliveryChannel.EMAIL
      );
    }

    await NotificationDeliveryRepository.createMany(
      tx,
      recipientIds.flatMap((userId) =>
        channels.map((channel) => ({
          eventId: event.id,
          recipientId: userId,
          channel,
          dedupeKey: `${sourceKey}:${channel}:${userId}`,
        }))
      )
    );

    return EventMapper.toResponse({
      event,
    } as never);
  }

  static async createWithoutTransaction(
  dto: CreateEventDto
): Promise<EventResponse> {

  const response = await prisma.$transaction(
    async (tx) => {
      return this.create(tx, dto);
    }
  );

  // ==================================================
  // Dispatch Notifications
  // ==================================================

  await NotificationDispatcherService.dispatch(
    dto,
    response
  );

  return response;

}

  // ==================================================
  // Client Dashboard Activities
  // ==================================================

  static async getClientDashboardActivities(
    userId: string,
    limit: number,
    cursor?: EventCursor
  ): Promise<DashboardActivityResponse> {
    const activities =
      await EventRepository.findClientDashboardActivities(
        userId,
        limit,
        cursor
      );

    const hasMore =
      activities.length > limit;

    const results =
      hasMore
        ? activities.slice(0, limit)
        : activities;

    const last =
      results.at(-1);

    const nextCursor =
      hasMore && last
        ? {
            createdAt:
              last.event.createdAt,

            eventId:
              last.event.id,
          }
        : null;

    return EventMapper.toDashboardResponse(
      results,
      hasMore,
      nextCursor
    );
  }

  // ==================================================
  // Professional Dashboard Activities
  // ==================================================

  static async getProfessionalDashboardActivities(
    userId: string,
    limit: number,
    cursor?: EventCursor
  ): Promise<DashboardActivityResponse> {
    const activities =
      await EventRepository.findProfessionalDashboardActivities(
        userId,
        limit,
        cursor
      );

    const hasMore =
      activities.length > limit;

    const results =
      hasMore
        ? activities.slice(0, limit)
        : activities;

    const last =
      results.at(-1);

    const nextCursor =
      hasMore && last
        ? {
            createdAt:
              last.event.createdAt,

            eventId:
              last.event.id,
          }
        : null;

    return EventMapper.toDashboardResponse(
      results,
      hasMore,
      nextCursor
    );
  }

  // ==================================================
  // Recipient Read State
  // ==================================================

  static async getUnreadCount(
    userId: string,
    perspective: EventDashboardPerspective
  ): Promise<EventUnreadCountResponse> {
    return {
      count: await EventRepository.countUnread(
        userId,
        perspective
      ),
    };
  }

  static async markEventRead(
    userId: string,
    eventId: string
  ): Promise<EventReadResponse> {
    const recipient =
      await EventRepository.findRecipient(
        userId,
        eventId
      );

    if (!recipient) {
      throw new AppError(
        "Event not found.",
        StatusCodes.NOT_FOUND,
        ErrorCode.EVENT_NOT_FOUND
      );
    }

    const readAt = new Date();

    const updated =
      await EventRepository.markRead(
        userId,
        eventId,
        readAt
      );

    const resolvedReadAt =
      updated > 0 ? readAt : recipient.readAt ?? readAt;

    const perspective =
      perspectiveForAudience(recipient.event.audience);

    const { count } =
      await this.getUnreadCount(
        userId,
        perspective
      );

    EventNotificationSocketService.dispatchRead(
      userId,
      {
        eventId,
        readAt: resolvedReadAt.toISOString(),
        count,
      }
    );

    return {
      eventId,
      readAt: resolvedReadAt,
    };
  }

  static async markAllRead(
    userId: string,
    perspective: EventDashboardPerspective
  ): Promise<EventReadAllResponse> {
    const count = await EventRepository.markAllRead(
      userId,
      perspective,
      new Date()
    );

    const unread =
      await this.getUnreadCount(
        userId,
        perspective
      );

    EventNotificationSocketService.dispatchRead(
      userId,
      {
        eventId: "",
        readAt: new Date().toISOString(),
        count: unread.count,
      }
    );

    return { count };
  }
}