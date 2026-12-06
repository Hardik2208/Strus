import test from "node:test";
import assert from "node:assert/strict";

import {
  buildAuditSearchParams,
  canReadAudit,
  formatAuditAction,
  formatAuditActorType,
  formatAuditDateTime,
  formatAuditSource,
  getAuditActionTone,
  getAuditActorLabel,
  getAuditTargetLabel,
  parseAuditSearchParams,
  stringifyAuditMetadata,
  toAuditDateBound,
} from "../src/features/admin/audit-logs/admin-audit-view-model";
import type { AdminAuditItem } from "../src/features/admin/audit-logs/types/admin-audit.types";

const baseItem: AdminAuditItem = {
  id: "audit_1",
  actorType: "PLATFORM_ADMIN",
  actorAdminId: "admin_1",
  declaredOperator: null,
  source: "ADMIN_API",
  targetAdminId: null,
  targetUserId: "user_1",
  action: "USER_SUSPENDED",
  metadata: { reason: "policy" },
  requestId: "request_1",
  ipAddress: "127.0.0.1",
  userAgent: "test",
  createdAt: "2026-12-04T10:00:00.000Z",
  actorAdmin: {
    id: "admin_1",
    role: "PLATFORM_SUPER_ADMIN",
    status: "ACTIVE",
    user: {
      id: "user_admin",
      email: "admin@strus.example",
      profile: {
        username: "admin",
        firstName: "Ada",
        lastName: "Admin",
        fullName: "Ada Admin",
      },
    },
  },
  targetAdmin: null,
};

test("only super administrators and platform administrators read audit history", () => {
  assert.equal(canReadAudit("PLATFORM_SUPER_ADMIN"), true);
  assert.equal(canReadAudit("PLATFORM_ADMIN"), true);
  assert.equal(canReadAudit("PLATFORM_REVIEWER"), false);
});

test("audit labels and tones map without inventing actions", () => {
  assert.equal(
    formatAuditAction("USER_SUSPENDED"),
    "User suspended"
  );
  assert.equal(
    formatAuditAction("ADMIN_OWNER_DESIGNATED"),
    "Primary owner designated"
  );
  assert.equal(
    formatAuditActorType("CLI_OPERATOR"),
    "CLI operator"
  );
  assert.equal(
    formatAuditSource("SYSTEM_JOB"),
    "System job"
  );

  assert.equal(getAuditActionTone("ADMIN_REVOKED"), "danger");
  assert.equal(getAuditActionTone("ADMIN_RESTORED"), "success");
  assert.equal(
    getAuditActionTone("ADMIN_ROLE_CHANGED"),
    "info"
  );
  assert.equal(getAuditActionTone("ADMIN_PROVISIONED"), "neutral");
});

test("audit actor and target labels fall back safely", () => {
  assert.equal(getAuditActorLabel(baseItem), "Ada Admin");

  assert.equal(
    getAuditActorLabel({
      ...baseItem,
      actorAdmin: null,
      declaredOperator: "oncall-sre",
      actorType: "CLI_OPERATOR",
    }),
    "CLI: oncall-sre"
  );

  assert.equal(
    getAuditActorLabel({
      ...baseItem,
      actorAdmin: null,
      declaredOperator: null,
      actorType: "SYSTEM",
    }),
    "System"
  );

  assert.equal(getAuditTargetLabel(baseItem), "user_1");
  assert.equal(
    getAuditTargetLabel({
      ...baseItem,
      targetUserId: null,
      targetAdmin: baseItem.actorAdmin,
    }),
    "Ada Admin"
  );
  assert.equal(
    getAuditTargetLabel({
      ...baseItem,
      targetUserId: null,
    }),
    "—"
  );
});

test("audit search params round-trip and reject unsupported values", () => {
  const params = buildAuditSearchParams({
    action: "USER_SUSPENDED",
    actorType: "PLATFORM_ADMIN",
    source: "ADMIN_API",
    from: "2026-12-01",
    to: "2026-12-31",
    cursor: "cursor-value",
  });

  assert.deepEqual(parseAuditSearchParams(params), {
    action: "USER_SUSPENDED",
    actorType: "PLATFORM_ADMIN",
    source: "ADMIN_API",
    from: "2026-12-01",
    to: "2026-12-31",
    cursor: "cursor-value",
  });

  assert.deepEqual(
    parseAuditSearchParams(
      new URLSearchParams({
        action: "USER_DELETED",
        actorType: "USER",
        source: "WEB",
      })
    ),
    {
      action: "",
      actorType: "",
      source: "",
      from: "",
      to: "",
      cursor: "",
    }
  );
});

test("audit date bounds are inclusive UTC boundaries", () => {
  assert.equal(
    toAuditDateBound("2026-12-01", "start"),
    "2026-12-01T00:00:00.000Z"
  );
  assert.equal(
    toAuditDateBound("2026-12-01", "end"),
    "2026-12-01T23:59:59.999Z"
  );
  assert.equal(toAuditDateBound("", "start"), undefined);
  assert.equal(
    toAuditDateBound("not-a-date", "start"),
    undefined
  );
});

test("metadata stringifies deterministically and dates format safely", () => {
  assert.equal(
    stringifyAuditMetadata({ reason: "policy" }),
    '{\n  "reason": "policy"\n}'
  );
  assert.equal(stringifyAuditMetadata(null), "—");

  assert.equal(
    formatAuditDateTime("2026-12-31T23:30:00.000Z", {
      locale: "en-GB",
      timeZone: "UTC",
    }),
    "31 Dec 2026, 23:30:00"
  );
  assert.equal(formatAuditDateTime(null), "—");
  assert.equal(formatAuditDateTime("not-a-date"), "Unknown");
});
