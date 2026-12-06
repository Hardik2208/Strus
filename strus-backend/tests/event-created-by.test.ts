import assert from "node:assert/strict";
import test from "node:test";

import { EventMapper } from "../src/modules/event/mapper/event.mapper.js";

function makeCreatedBy(
  profile: {
    username: string;
    firstName: string;
    lastName: string;
    avatarUrl: string | null;
  } | null
) {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    profile,
  };
}

test("createdBy response includes username", () => {
  const response = EventMapper.toCreatedByResponse(
    makeCreatedBy({
      username: "alice",
      firstName: "Alice",
      lastName: "Anderson",
      avatarUrl: "https://example.com/a.png",
    })
  );

  assert.equal(response.username, "alice");
  assert.equal(response.firstName, "Alice");
  assert.equal(response.lastName, "Anderson");
  // The permanent Cloudinary URL must never be exposed; clients use the
  // signed avatar access-url endpoint instead.
  assert.equal(response.avatarUrl, null);
  assert.equal(
    response.id,
    "11111111-1111-4111-8111-111111111111"
  );
});

test("createdBy response preserves existing fields", () => {
  const response = EventMapper.toCreatedByResponse(
    makeCreatedBy({
      username: "bob",
      firstName: "Bob",
      lastName: "Brown",
      avatarUrl: null,
    })
  );

  assert.equal(response.id, "11111111-1111-4111-8111-111111111111");
  assert.equal(response.firstName, "Bob");
  assert.equal(response.lastName, "Brown");
  assert.equal(response.avatarUrl, null);
});

test("createdBy response handles a missing profile safely", () => {
  const response = EventMapper.toCreatedByResponse(
    makeCreatedBy(null)
  );

  assert.equal(response.username, null);
  assert.equal(response.firstName, "");
  assert.equal(response.lastName, "");
  assert.equal(response.avatarUrl, null);
});

test("createdBy response handles an empty username", () => {
  const response = EventMapper.toCreatedByResponse(
    makeCreatedBy({
      username: "",
      firstName: "Carol",
      lastName: "Clark",
      avatarUrl: null,
    })
  );

  // Empty string is preserved as-is (not coerced to null).
  assert.equal(response.username, "");
  assert.equal(response.firstName, "Carol");
});
