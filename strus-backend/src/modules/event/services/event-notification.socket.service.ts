import {
  publishSocketBroadcast,
} from "../../../core/socket/socket.js";

import {
  SocketEvents,
} from "../../../core/socket/socket-events.js";

import {
  logger,
} from "../../../core/logger/index.js";

import type {
  CreateEventDto,
} from "../dtos/create-event.dto.js";

import type {
  EventResponse,
} from "../interfaces/event.interface.js";

export interface EventNotificationReadPayload {
  eventId: string;

  readAt: string;

  count: number;
}

/**
 * Socket notifications are published through Redis so delivery works from
 * API processes and standalone workers alike.
 */
export class EventNotificationSocketService {
  static dispatchCreated(
    dto: CreateEventDto,
    event: EventResponse
  ): void {
    for (const userId of new Set(dto.recipientIds)) {
      void this.dispatchCreatedToRecipient(
        userId,
        dto,
        event
      ).catch((error) => {
        logger.error(
          {
            error,
            eventId: event.id,
            userId,
          },
          "Failed to publish event notification."
        );
      });
    }
  }

  static async dispatchCreatedToRecipient(
    userId: string,
    _dto: CreateEventDto,
    event: EventResponse
  ): Promise<void> {
    await publishSocketBroadcast({
      room: `user:${userId}`,
      event:
        SocketEvents.EVENT_NOTIFICATION_CREATED,
      payload: {
        event: {
          ...event,
          readAt: null,
        },
      },
    });
  }

  static dispatchRead(
    userId: string,
    payload: EventNotificationReadPayload
  ): void {
    void publishSocketBroadcast({
      room: `user:${userId}`,
      event: SocketEvents.EVENT_NOTIFICATION_READ,
      payload,
    }).catch((error) => {
      logger.error(
        {
          error,
          eventId: payload.eventId,
          userId,
        },
        "Failed to publish event read notification."
      );
    });
  }
}
