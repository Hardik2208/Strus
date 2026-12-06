import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

import {
  areAttachmentsAllowedForConversation,
  resolveMessageAttachmentDeliveryType,
} from "../src/modules/communication/utils/message-attachment-policy.js";

const source = (relativePath: string) =>
  readFileSync(
    new URL(`../src/${relativePath}`, import.meta.url),
    "utf8"
  );

test("legacy public Cloudinary URLs resolve to upload delivery type", () => {
  assert.equal(
    resolveMessageAttachmentDeliveryType(
      "https://res.cloudinary.com/demo/image/upload/v1/strus/workspace-chat/a.png"
    ),
    "upload"
  );
});

test("new authenticated attachments resolve to authenticated delivery type", () => {
  assert.equal(
    resolveMessageAttachmentDeliveryType(""),
    "authenticated"
  );
  assert.equal(
    resolveMessageAttachmentDeliveryType(null),
    "authenticated"
  );
  assert.equal(
    resolveMessageAttachmentDeliveryType(undefined),
    "authenticated"
  );
});

test("project conversations reject attachments", () => {
  assert.equal(
    areAttachmentsAllowedForConversation({ projectId: "p1" }),
    false
  );
  assert.equal(
    areAttachmentsAllowedForConversation({ projectId: null }),
    true
  );
  assert.equal(
    areAttachmentsAllowedForConversation({}),
    true
  );
});

test("attachment URL endpoint always returns a signed URL, never the stored URL", () => {
  const content = source(
    "modules/communication/services/message.service.ts"
  );

  // The endpoint must call createSignedAccessUrl unconditionally.
  assert.ok(
    content.includes("CloudinaryService.createSignedAccessUrl("),
    "attachment endpoint must generate a signed URL"
  );

  // It must not return the stored permanent URL.
  assert.ok(
    !content.includes("deliveryType === \"upload\" && attachment.url"),
    "attachment endpoint must not return the stored public URL"
  );
});

test("attachment delivery lookup enforces conversation participation", () => {
  const content = source(
    "modules/communication/repositories/message.repository.ts"
  );

  assert.ok(
    content.includes("findAttachmentForDelivery"),
    "repository must expose an authorized delivery lookup"
  );
  assert.ok(
    content.includes("participants:"),
    "delivery lookup must filter by conversation participants"
  );
  assert.ok(
    content.includes("deletedAt: null"),
    "delivery lookup must exclude deleted messages"
  );
});

test("frontend never renders the legacy attachment URL directly", () => {
  const content = readFileSync(
    new URL(
      "../../strus-frontend/src/features/communication/components/MessageAttachmentItem.tsx",
      import.meta.url
    ),
    "utf8"
  );

  assert.ok(
    !content.includes("attachment.url"),
    "frontend must not read attachment.url directly"
  );
  assert.ok(
    content.includes("getAttachmentAccessUrl"),
    "frontend must use the signed-URL endpoint"
  );
});

test("migration script is dry-run by default and guarded", () => {
  const content = readFileSync(
    new URL(
      "../scripts/migrate-legacy-message-attachments.ts",
      import.meta.url
    ),
    "utf8"
  );

  assert.ok(
    content.includes("--execute"),
    "migration must require --execute"
  );
  assert.ok(
    content.includes("--confirm"),
    "migration must require --confirm"
  );
  assert.ok(
    content.includes("No changes were made"),
    "migration must default to a dry-run report"
  );
  assert.ok(
    content.includes("type: \"authenticated\""),
    "migration must re-upload as authenticated"
  );
});
