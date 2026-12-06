/**
 * DEPRECATED — BullMQ event producer removed.
 *
 * The transactional outbox is the single authoritative delivery mechanism.
 * See `core/queues/queue.service.ts` for the full rationale.
 *
 * New event notifications must use `enqueueEventJob` / `addEventJob` from
 * `modules/event/utils/add-event-job.ts`.
 */

export {};
