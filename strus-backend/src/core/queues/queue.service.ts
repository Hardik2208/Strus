/**
 * DEPRECATED — BullMQ event producer removed.
 *
 * The transactional outbox (PostgreSQL `outbox_messages`) is the single
 * authoritative delivery mechanism for event notifications. It is durable,
 * recoverable, and idempotent.
 *
 * This module previously exposed `QueueService.enqueueEvent`, which pushed
 * jobs onto the BullMQ `event-processing` queue. That producer had no callers
 * and created a second, non-durable delivery path. It has been removed to
 * prevent accidental dual delivery.
 *
 * The BullMQ `event-processing` queue and its worker are retained only to
 * drain any historical jobs that were enqueued before the outbox became
 * authoritative. New event notifications must use `enqueueEventJob` /
 * `addEventJob` from `modules/event/utils/add-event-job.ts`.
 */

export {};
