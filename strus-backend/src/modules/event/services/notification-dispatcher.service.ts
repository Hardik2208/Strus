import { logger } from "../../../core/logger/index.js";

import type {
  CreateEventDto,
} from "../dtos/create-event.dto.js";

import type {
  EventResponse,
} from "../interfaces/event.interface.js";

import {
  NotificationDeliveryChannel,
} from "../../../generated/prisma/enums.js";

import { EventEmailDispatcher } from "./event-email-dispatcher.service.js";
import { EventNotificationSocketService } from "./event-notification.socket.service.js";
import {
  NotificationDeliveryRepository,
  computeDeliveryRetryDelaySeconds,
} from "../repositories/notification-delivery.repository.js";

/**
 * Processes durable per-recipient delivery rows. A failed channel remains in
 * the ledger and is retried by the next outbox tick; it is never swallowed.
 */
export class NotificationDispatcherService {
  static async dispatch(
    dto: CreateEventDto,
    event: EventResponse
  ): Promise<void> {
    const deliveries =
      await NotificationDeliveryRepository.findDueForEvent(
        event.id
      );

    const failures: unknown[] = [];

    for (const delivery of deliveries) {
      const claimed =
        await NotificationDeliveryRepository.claim(
          delivery.id
        );

      if (!claimed) {
        continue;
      }

      try {
        if (
          delivery.channel ===
          NotificationDeliveryChannel.EMAIL
        ) {
          await EventEmailDispatcher.dispatchToRecipient(
            dto,
            event.id,
            delivery.recipientId
          );
        } else {
          await EventNotificationSocketService
            .dispatchCreatedToRecipient(
              delivery.recipientId,
              dto,
              event
            );
        }

        await NotificationDeliveryRepository.markSent(
          delivery.id
        );
      } catch (error) {
        const retryAt = new Date(
          Date.now() +
            computeDeliveryRetryDelaySeconds(
              delivery.attempts
            ) *
              1000
        );

        // claim() already incremented and returned the attempt count.
        await NotificationDeliveryRepository.markFailed(
          delivery.id,
          delivery.attempts,
          delivery.maxAttempts,
          error,
          retryAt
        );

        failures.push(error);

        logger.error(
          {
            err: error,
            eventId: event.id,
            deliveryId: delivery.id,
            channel: delivery.channel,
          },
          "Event delivery attempt failed."
        );
      }
    }

    if (failures.length > 0) {
      throw new Error(
        `${failures.length} event delivery attempt(s) failed.`
      );
    }
  }
}
