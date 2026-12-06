/**
 * Dead-letter outbox review and replay (dry-run by default).
 *
 * The durable outbox marks a message DEAD after `maxAttempts` failures. DEAD
 * messages are never deleted automatically: they are an operator signal that
 * an event could not be delivered.
 *
 * Replay is safe because:
 *   - `OutboxMessage.dedupeKey` is unique, so the same event is never
 *     enqueued twice.
 *   - Notification delivery rows use a unique `dedupeKey` with
 *     `skipDuplicates`, so re-processing an event does not create duplicate
 *     notifications.
 *   - The dispatcher claims work with `SKIP LOCKED`, so replaying while the
 *     worker is running is safe.
 *
 * Usage:
 *   # Inventory only (safe, no writes)
 *   npx tsx scripts/replay-dead-outbox.ts
 *
 *   # Replay every DEAD message (requires explicit confirmation)
 *   npx tsx scripts/replay-dead-outbox.ts --execute --confirm
 *
 *   # Replay a single message
 *   npx tsx scripts/replay-dead-outbox.ts --id <uuid> --execute --confirm
 *
 * Safety:
 *   - Dry-run is the default.
 *   - Execute requires both --execute and --confirm.
 *   - Messages are reset to PENDING with attempts = 0; nothing is deleted.
 *   - The original `lastError` is preserved for audit until the next attempt.
 */

import { prisma } from "../src/core/database/prisma.js";
import { logger } from "../src/core/logger/index.js";
import { OutboxMessageStatus } from "../src/generated/prisma/enums.js";

interface DeadMessage {
  id: string;
  kind: string;
  dedupeKey: string;
  aggregateType: string;
  aggregateId: string;
  attempts: number;
  maxAttempts: number;
  lastError: string | null;
  createdAt: Date;
  updatedAt: Date;
}

function parseArgs(argv: string[]): {
  execute: boolean;
  confirm: boolean;
  id: string | null;
} {
  const idIndex = argv.indexOf("--id");
  const id =
    idIndex >= 0 && argv[idIndex + 1] ? argv[idIndex + 1] : null;

  return {
    execute: argv.includes("--execute"),
    confirm: argv.includes("--confirm"),
    id,
  };
}

async function loadDeadMessages(id: string | null): Promise<DeadMessage[]> {
  return prisma.outboxMessage.findMany({
    where: {
      status: OutboxMessageStatus.DEAD,
      ...(id ? { id } : {}),
    },
    orderBy: { updatedAt: "asc" },
    select: {
      id: true,
      kind: true,
      dedupeKey: true,
      aggregateType: true,
      aggregateId: true,
      attempts: true,
      maxAttempts: true,
      lastError: true,
      createdAt: true,
      updatedAt: true,
    },
  });
}

function printInventory(messages: DeadMessage[]): void {
  console.log("");
  console.log("=== DEAD outbox inventory ===");
  console.log(`Dead messages: ${messages.length}`);

  for (const message of messages) {
    console.log("");
    console.log(`  id:            ${message.id}`);
    console.log(`  kind:          ${message.kind}`);
    console.log(`  aggregate:     ${message.aggregateType}/${message.aggregateId}`);
    console.log(`  attempts:      ${message.attempts}/${message.maxAttempts}`);
    console.log(`  last updated:  ${message.updatedAt.toISOString()}`);
    console.log(
      `  last error:    ${(message.lastError ?? "(none)").slice(0, 200)}`
    );
  }

  console.log("");
  console.log("No changes were made. Re-run with --execute --confirm to replay.");
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));

  const messages = await loadDeadMessages(args.id);

  printInventory(messages);

  if (!args.execute) {
    return;
  }

  if (!args.confirm) {
    console.error(
      "Refusing to replay without --confirm. This resets DEAD messages to PENDING."
    );
    process.exitCode = 1;
    return;
  }

  if (messages.length === 0) {
    console.log("Nothing to replay.");
    return;
  }

  const result = await prisma.outboxMessage.updateMany({
    where: {
      status: OutboxMessageStatus.DEAD,
      ...(args.id ? { id: args.id } : {}),
    },
    data: {
      status: OutboxMessageStatus.PENDING,
      attempts: 0,
      nextAttemptAt: new Date(),
      lockedAt: null,
      lockedBy: null,
    },
  });

  console.log("");
  console.log(`Replayed ${result.count} DEAD message(s).`);
  console.log(
    "The dispatcher will retry them on its next tick. lastError is preserved until the next attempt."
  );
}

main()
  .catch((error) => {
    logger.error({ err: error }, "DEAD outbox replay aborted.");
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
    setTimeout(() => process.exit(process.exitCode ?? 0), 100).unref();
  });
