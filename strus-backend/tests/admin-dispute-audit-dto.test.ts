import test from "node:test";
import assert from "node:assert/strict";

import {
  adminCursorSchema,
  decodeAdminCursor,
  encodeAdminCursor,
} from "../src/modules/admin/dtos/admin-cursor.dto.js";
import {
  adminDisputeEvidenceParamSchema,
  adminDisputeIdParamSchema,
  adminDisputeReviewSchema,
  listAdminDisputesQuerySchema,
} from "../src/modules/admin/dtos/admin-dispute.dto.js";
import {
  listAdminAuditQuerySchema,
} from "../src/modules/admin/dtos/admin-audit.dto.js";
import {
  PlatformAdminRole,
} from "../src/generated/prisma/enums.js";
import { AdminAuditService } from "../src/modules/admin/services/admin-audit.service.js";
import type { PlatformAdminContext } from "../src/modules/admin/types/platform-admin-context.js";

const DISPUTE_ID = "5a14fa6a-59cf-4fd5-b987-62c927de9df9";
const SUBMISSION_ID = "0f6f1f8e-0f5b-4a4a-8f0f-6a1f8c5b2d10";
const ATTACHMENT_ID = "c2f1f4a4-2f2f-4c6c-9d3a-7b8e9f0a1b2c";

test("admin cursors round-trip and reject malformed values", () => {
  const createdAt = new Date("2026-12-04T10:00:00.000Z");
  const encoded = encodeAdminCursor({
    createdAt,
    id: DISPUTE_ID,
  });

  assert.equal(encoded.includes("="), false);
  assert.equal(
    decodeAdminCursor(encoded).createdAt.toISOString(),
    createdAt.toISOString()
  );
  assert.equal(adminCursorSchema.parse(encoded).id, DISPUTE_ID);

  for (const value of [
    "not-base64",
    Buffer.from("{}").toString("base64url"),
    Buffer.from(
      JSON.stringify({
        createdAt: "not-a-date",
        id: DISPUTE_ID,
      })
    ).toString("base64url"),
    Buffer.from(
      JSON.stringify({
        createdAt: createdAt.toISOString(),
        id: "not-a-uuid",
      })
    ).toString("base64url"),
  ]) {
    assert.throws(() => decodeAdminCursor(value));
  }
});

test("dispute queue query defaults, coerces and rejects unsupported values", () => {
  const parsed = listAdminDisputesQuerySchema.parse({
    limit: "10",
  });

  assert.equal(parsed.limit, 10);
  assert.equal(parsed.status, undefined);
  assert.equal(parsed.origin, undefined);
  assert.equal(parsed.q, undefined);
  assert.equal(parsed.cursor, undefined);

  const filtered = listAdminDisputesQuerySchema.parse({
    q: "  payment  ",
    status: "UNDER_REVIEW",
    origin: "POST_SUBMISSION",
  });

  assert.equal(filtered.q, "payment");
  assert.equal(filtered.status, "UNDER_REVIEW");
  assert.equal(filtered.origin, "POST_SUBMISSION");

  assert.throws(() =>
    listAdminDisputesQuerySchema.parse({ status: "RESOLVED" })
  );
  assert.throws(() =>
    listAdminDisputesQuerySchema.parse({ origin: "MIDDLE" })
  );
  assert.throws(() =>
    listAdminDisputesQuerySchema.parse({ limit: "0" })
  );
  assert.throws(() =>
    listAdminDisputesQuerySchema.parse({ limit: "101" })
  );
  assert.throws(() =>
    listAdminDisputesQuerySchema.parse({
      q: "x".repeat(201),
    })
  );
});

test("dispute review and evidence params are strictly validated", () => {
  assert.deepEqual(
    adminDisputeReviewSchema.parse({
      reason: "  escalated\n\tfor formal review  ",
    }),
    { reason: "escalated for formal review" }
  );

  assert.throws(() =>
    adminDisputeReviewSchema.parse({ reason: "   " })
  );
  assert.throws(() =>
    adminDisputeReviewSchema.parse({ reason: "x".repeat(501) })
  );

  assert.equal(
    adminDisputeIdParamSchema.parse({ disputeId: DISPUTE_ID })
      .disputeId,
    DISPUTE_ID
  );
  assert.throws(() =>
    adminDisputeIdParamSchema.parse({ disputeId: "not-a-uuid" })
  );

  assert.deepEqual(
    adminDisputeEvidenceParamSchema.parse({
      disputeId: DISPUTE_ID,
      submissionId: SUBMISSION_ID,
      attachmentId: ATTACHMENT_ID,
    }),
    {
      disputeId: DISPUTE_ID,
      submissionId: SUBMISSION_ID,
      attachmentId: ATTACHMENT_ID,
    }
  );
  assert.throws(() =>
    adminDisputeEvidenceParamSchema.parse({
      disputeId: DISPUTE_ID,
      submissionId: "not-a-uuid",
      attachmentId: ATTACHMENT_ID,
    })
  );
});

test("audit query defaults, filters and rejects invalid values", () => {
  const parsed = listAdminAuditQuerySchema.parse({});

  assert.equal(parsed.limit, 25);
  assert.equal(parsed.action, undefined);
  assert.equal(parsed.actorType, undefined);
  assert.equal(parsed.source, undefined);
  assert.equal(parsed.actorAdminId, undefined);
  assert.equal(parsed.targetUserId, undefined);
  assert.equal(parsed.from, undefined);
  assert.equal(parsed.to, undefined);
  assert.equal(parsed.cursor, undefined);

  const filtered = listAdminAuditQuerySchema.parse({
    action: "USER_SUSPENDED",
    actorType: "PLATFORM_ADMIN",
    source: "ADMIN_API",
    actorAdminId: DISPUTE_ID,
    targetUserId: SUBMISSION_ID,
    from: "2026-12-01T00:00:00.000Z",
    to: "2026-12-31T23:59:59.999Z",
    limit: "10",
  });

  assert.equal(filtered.action, "USER_SUSPENDED");
  assert.equal(filtered.actorType, "PLATFORM_ADMIN");
  assert.equal(filtered.source, "ADMIN_API");
  assert.equal(filtered.actorAdminId, DISPUTE_ID);
  assert.equal(filtered.targetUserId, SUBMISSION_ID);
  assert.equal(filtered.limit, 10);
  assert.ok(filtered.from instanceof Date);
  assert.ok(filtered.to instanceof Date);

  assert.throws(() =>
    listAdminAuditQuerySchema.parse({ action: "USER_DELETED" })
  );
  assert.throws(() =>
    listAdminAuditQuerySchema.parse({ actorType: "USER" })
  );
  assert.throws(() =>
    listAdminAuditQuerySchema.parse({ source: "WEB" })
  );
  assert.throws(() =>
    listAdminAuditQuerySchema.parse({
      actorAdminId: "not-a-uuid",
    })
  );
  assert.throws(() =>
    listAdminAuditQuerySchema.parse({ from: "not-a-date" })
  );
  assert.throws(() =>
    listAdminAuditQuerySchema.parse({ limit: "101" })
  );
});

test("reviewers cannot read the platform audit history", async () => {
  const reviewer: PlatformAdminContext = {
    id: DISPUTE_ID,
    userId: SUBMISSION_ID,
    role: PlatformAdminRole.PLATFORM_REVIEWER,
    status: "ACTIVE" as PlatformAdminContext["status"],
    isPrimaryOwner: false,
    createdAt: new Date("2026-12-04T10:00:00.000Z"),
  };

  await assert.rejects(
    () =>
      AdminAuditService.list(reviewer, {
        limit: 25,
      }),
    (error: unknown) => {
      assert.equal(
        (error as { code?: string }).code,
        "PLATFORM_ACCESS_DENIED"
      );
      return true;
    }
  );
});
