/**
 * Legacy message-attachment migration (dry-run by default).
 *
 * Older `message_attachments` rows store a permanent public Cloudinary URL in
 * `url` and were uploaded with `type: "upload"`. Those assets remain publicly
 * accessible at their permanent URL regardless of what the API returns.
 *
 * This script inventories them and, only when explicitly approved, re-uploads
 * each asset as an authenticated resource, verifies the new asset, updates the
 * database reference, and then deletes the old public asset.
 *
 * Usage:
 *   # Dry-run inventory (safe, no writes, no Cloudinary mutations)
 *   npx tsx scripts/migrate-legacy-message-attachments.ts
 *
 *   # Execute (requires explicit confirmation; NOT run automatically)
 *   npx tsx scripts/migrate-legacy-message-attachments.ts --execute --confirm
 *
 * Safety:
 *   - Dry-run is the default.
 *   - Execute requires both --execute and --confirm.
 *   - The old public asset is deleted only after the new authenticated asset
 *     is verified and the database row is updated.
 *   - Failures are reported per row; the script continues and exits non-zero.
 *   - No production migration is executed by this repository change.
 */

import { prisma } from "../src/core/database/prisma.js";
import { CloudinaryService } from "../src/core/storage/cloudinary.service.js";
import { cloudinary } from "../src/core/storage/cloudinary.js";
import { logger } from "../src/core/logger/index.js";

interface LegacyRow {
  id: string;
  messageId: string;
  publicId: string;
  url: string;
  mimeType: string;
  extension: string;
}

interface Inventory {
  total: number;
  identifiable: LegacyRow[];
  missingPublicId: LegacyRow[];
  unsupportedUrl: LegacyRow[];
  duplicatePublicIds: Map<string, string[]>;
}

const CLOUDINARY_URL_PATTERN =
  /^https?:\/\/res\.cloudinary\.com\//i;

function parseArgs(argv: string[]): {
  execute: boolean;
  confirm: boolean;
} {
  return {
    execute: argv.includes("--execute"),
    confirm: argv.includes("--confirm"),
  };
}

async function loadLegacyRows(): Promise<LegacyRow[]> {
  return prisma.$queryRaw<LegacyRow[]>`
    SELECT
      "id",
      "message_id" AS "messageId",
      "public_id" AS "publicId",
      "url",
      "mime_type" AS "mimeType",
      "extension"
    FROM "message_attachments"
    WHERE "url" ~ '^https?://'
    ORDER BY "uploaded_at" ASC
  `;
}

function buildInventory(rows: LegacyRow[]): Inventory {
  const identifiable: LegacyRow[] = [];
  const missingPublicId: LegacyRow[] = [];
  const unsupportedUrl: LegacyRow[] = [];
  const publicIdCounts = new Map<string, string[]>();

  for (const row of rows) {
    if (!row.publicId) {
      missingPublicId.push(row);
      continue;
    }

    if (!CLOUDINARY_URL_PATTERN.test(row.url)) {
      unsupportedUrl.push(row);
      continue;
    }

    identifiable.push(row);

    const existing = publicIdCounts.get(row.publicId) ?? [];
    existing.push(row.id);
    publicIdCounts.set(row.publicId, existing);
  }

  const duplicatePublicIds = new Map<string, string[]>();

  for (const [publicId, ids] of publicIdCounts) {
    if (ids.length > 1) {
      duplicatePublicIds.set(publicId, ids);
    }
  }

  return {
    total: rows.length,
    identifiable,
    missingPublicId,
    unsupportedUrl,
    duplicatePublicIds,
  };
}

function printInventory(inventory: Inventory): void {
  console.log("");
  console.log("=== Legacy message attachment inventory ===");
  console.log(`Total legacy rows (url ~ ^https?://): ${inventory.total}`);
  console.log(`Identifiable Cloudinary assets:        ${inventory.identifiable.length}`);
  console.log(`Missing public_id:                     ${inventory.missingPublicId.length}`);
  console.log(`Unsupported (non-Cloudinary) URL:      ${inventory.unsupportedUrl.length}`);
  console.log(`Duplicate public_id groups:            ${inventory.duplicatePublicIds.size}`);

  if (inventory.missingPublicId.length > 0) {
    console.log("");
    console.log("Rows missing public_id (cannot migrate automatically):");
    for (const row of inventory.missingPublicId) {
      console.log(`  - attachment ${row.id} (message ${row.messageId})`);
    }
  }

  if (inventory.unsupportedUrl.length > 0) {
    console.log("");
    console.log("Rows with unsupported URLs (manual review required):");
    for (const row of inventory.unsupportedUrl) {
      console.log(`  - attachment ${row.id}: ${row.url}`);
    }
  }

  if (inventory.duplicatePublicIds.size > 0) {
    console.log("");
    console.log("Duplicate public_id groups (migrate once, update all references):");
    for (const [publicId, ids] of inventory.duplicatePublicIds) {
      console.log(`  - ${publicId}: ${ids.join(", ")}`);
    }
  }

  console.log("");
  console.log("No changes were made. Re-run with --execute --confirm to migrate.");
}

async function migrateRow(row: LegacyRow): Promise<void> {
  // 1. Re-upload the public asset as an authenticated resource.
  const result = await cloudinary.uploader.upload(row.url, {
    folder: "strus/workspace-chat",
    public_id: `${row.publicId}-auth`,
    type: "authenticated",
    resource_type: row.mimeType.startsWith("image/")
      ? "image"
      : "raw",
    overwrite: false,
  });

  if (!result?.public_id) {
    throw new Error("Cloudinary re-upload returned no public_id.");
  }

  // 2. Verify the new authenticated asset exists.
  const verified = await cloudinary.api.resource(result.public_id, {
    type: "authenticated",
    resource_type: result.resource_type,
  });

  if (!verified?.public_id) {
    throw new Error("New authenticated asset could not be verified.");
  }

  // 3. Update the database reference in a transaction.
  await prisma.messageAttachment.update({
    where: { id: row.id },
    data: {
      publicId: result.public_id,
      url: "",
    },
  });

  // 4. Delete the old public asset only after the new one is committed.
  await CloudinaryService.delete(
    row.publicId,
    row.mimeType.startsWith("image/") ? "image" : "raw",
    "upload"
  );
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));

  const rows = await loadLegacyRows();
  const inventory = buildInventory(rows);

  printInventory(inventory);

  if (!args.execute) {
    return;
  }

  if (!args.confirm) {
    console.error(
      "Refusing to execute without --confirm. This mutates Cloudinary assets and database rows."
    );
    process.exitCode = 1;
    return;
  }

  console.log("");
  console.log("=== Executing migration ===");

  let succeeded = 0;
  let failed = 0;

  for (const row of inventory.identifiable) {
    try {
      await migrateRow(row);
      succeeded++;
      console.log(`  ✓ migrated attachment ${row.id}`);
    } catch (error) {
      failed++;
      logger.error(
        { err: error, attachmentId: row.id, publicId: row.publicId },
        "Legacy attachment migration failed."
      );
      console.log(`  ✗ failed attachment ${row.id}`);
    }
  }

  console.log("");
  console.log(`Migrated: ${succeeded}, Failed: ${failed}`);

  if (failed > 0) {
    process.exitCode = 1;
  }
}

main()
  .catch((error) => {
    logger.error({ err: error }, "Legacy attachment migration aborted.");
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
    // Prisma's pg pool can keep the event loop alive after disconnect.
    setTimeout(() => process.exit(process.exitCode ?? 0), 100).unref();
  });
