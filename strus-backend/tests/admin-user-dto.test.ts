import test from "node:test";
import assert from "node:assert/strict";

import {
  adminUserIdParamSchema,
  adminUserStatusActionSchema,
  decodeAdminUserCursor,
  encodeAdminUserCursor,
  listAdminUsersQuerySchema,
} from "../src/modules/admin/dtos/admin-user.dto.js";

const USER_ID = "5a14fa6a-59cf-4fd5-b987-62c927de9df9";

test("admin user cursors round-trip the stable ordering position", () => {
  const createdAt = new Date("2026-12-02T10:00:00.000Z");

  const encoded = encodeAdminUserCursor({
    createdAt,
    id: USER_ID,
  });

  assert.equal(typeof encoded, "string");
  assert.equal(encoded.includes("="), false);

  const decoded = decodeAdminUserCursor(encoded);

  assert.equal(decoded.id, USER_ID);
  assert.equal(decoded.createdAt.toISOString(), createdAt.toISOString());
});

test("invalid cursors are rejected", () => {
  for (const value of [
    "not-base64",
    Buffer.from("{}").toString("base64url"),
    Buffer.from(
      JSON.stringify({
        createdAt: "not-a-date",
        id: USER_ID,
      }),
    ).toString("base64url"),
    Buffer.from(
      JSON.stringify({
        createdAt: "2026-12-02T10:00:00.000Z",
        id: "not-a-uuid",
      }),
    ).toString("base64url"),
  ]) {
    assert.throws(() => decodeAdminUserCursor(value));
  }
});

test("list query defaults and coercion are explicit", () => {
  const parsed = listAdminUsersQuerySchema.parse({
    limit: "10",
  });

  assert.equal(parsed.limit, 10);
  assert.equal(parsed.q, undefined);
  assert.equal(parsed.status, undefined);
  assert.equal(parsed.cursor, undefined);

  const withCursor = listAdminUsersQuerySchema.parse({
    q: "  phase  ",
    status: "SUSPENDED",
    cursor: encodeAdminUserCursor({
      createdAt: new Date("2026-12-02T10:00:00.000Z"),
      id: USER_ID,
    }),
  });

  assert.equal(withCursor.q, "phase");
  assert.equal(withCursor.status, "SUSPENDED");
  assert.equal(withCursor.cursor?.id, USER_ID);
});

test("list query rejects unsupported values", () => {
  assert.throws(() =>
    listAdminUsersQuerySchema.parse({ status: "PENDING" }),
  );
  assert.throws(() =>
    listAdminUsersQuerySchema.parse({ limit: "0" }),
  );
  assert.throws(() =>
    listAdminUsersQuerySchema.parse({ limit: "101" }),
  );
  assert.throws(() =>
    listAdminUsersQuerySchema.parse({ q: "x".repeat(201) }),
  );
  assert.throws(() =>
    listAdminUsersQuerySchema.parse({ cursor: "invalid" }),
  );
});

test("administrative reasons are normalized and bounded", () => {
  assert.deepEqual(
    adminUserStatusActionSchema.parse({
      reason: "  repeated\n\tpolicy   violations  ",
    }),
    { reason: "repeated policy violations" },
  );

  assert.throws(() =>
    adminUserStatusActionSchema.parse({ reason: "   " }),
  );
  assert.throws(() =>
    adminUserStatusActionSchema.parse({
      reason: "x".repeat(501),
    }),
  );
  assert.throws(() =>
    adminUserStatusActionSchema.parse({}),
  );
});

test("user id params must be UUIDs", () => {
  assert.equal(
    adminUserIdParamSchema.parse({ userId: USER_ID }).userId,
    USER_ID,
  );

  assert.throws(() =>
    adminUserIdParamSchema.parse({ userId: "not-a-uuid" }),
  );
});
