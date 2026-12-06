import assert from "node:assert/strict";
import test from "node:test";

import { AuditAction } from "../src/generated/prisma/enums.js";
import {
  WorkspaceAuditMapper,
  getAuditTargetUserId,
} from "../src/modules/workspace/mappers/workspace-audit.mapper.js";

const WORKSPACE_ID = "11111111-1111-4111-8111-111111111111";
const ACTOR_ID = "22222222-2222-4222-8222-222222222222";
const TARGET_ID = "33333333-3333-4333-8333-333333333333";

function makeLog(
  overrides: {
    action?: AuditAction;
    metadata?: unknown;
    entityId?: string | null;
  } = {}
) {
  return {
    id: "44444444-4444-4444-8444-444444444444",
    workspaceId: WORKSPACE_ID,
    actorId: ACTOR_ID,
    action: overrides.action ?? AuditAction.INVITATION_CREATED,
    entityId: overrides.entityId ?? null,
    metadata: overrides.metadata ?? null,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    actor: {
      id: ACTOR_ID,
      profile: {
        username: "owner",
        firstName: "Olivia",
        lastName: "Owner",
        avatarUrl: null,
      },
    },
  };
}

test("getAuditTargetUserId extracts invitedUserId for INVITATION_CREATED", () => {
  const id = getAuditTargetUserId({
    action: AuditAction.INVITATION_CREATED,
    metadata: { invitedUserId: TARGET_ID },
  });

  assert.equal(id, TARGET_ID);
});

test("getAuditTargetUserId extracts newOwnerId for OWNERSHIP_TRANSFERRED", () => {
  const id = getAuditTargetUserId({
    action: AuditAction.OWNERSHIP_TRANSFERRED,
    metadata: { newOwnerId: TARGET_ID },
  });

  assert.equal(id, TARGET_ID);
});

test("getAuditTargetUserId returns null for unrelated actions", () => {
  const id = getAuditTargetUserId({
    action: AuditAction.WORKSPACE_UPDATED,
    metadata: { invitedUserId: TARGET_ID },
  });

  assert.equal(id, null);
});

test("getAuditTargetUserId ignores non-string IDs", () => {
  const id = getAuditTargetUserId({
    action: AuditAction.INVITATION_CREATED,
    metadata: { invitedUserId: 42 },
  });

  assert.equal(id, null);
});

test("mapper uses identity stored in metadata for new records", () => {
  const log = makeLog({
    action: AuditAction.INVITATION_CREATED,
    metadata: {
      invitedUserId: TARGET_ID,
      invitedUsername: "invitee",
      invitedFirstName: "Ivy",
      invitedLastName: "Invitee",
    },
  });

  const response = WorkspaceAuditMapper.toResponse(log);

  assert.ok(response.targetUser);
  assert.equal(response.targetUser!.id, TARGET_ID);
  assert.equal(response.targetUser!.username, "invitee");
  assert.equal(response.targetUser!.firstName, "Ivy");
  assert.equal(response.targetUser!.lastName, "Invitee");
});

test("mapper resolves historical records from the batch map", () => {
  const log = makeLog({
    action: AuditAction.INVITATION_CREATED,
    metadata: { invitedUserId: TARGET_ID },
  });

  const resolved = new Map([
    [
      TARGET_ID,
      {
        id: TARGET_ID,
        username: "legacy",
        firstName: "Lena",
        lastName: "Legacy",
      },
    ],
  ]);

  const response = WorkspaceAuditMapper.toResponse(log, resolved);

  assert.ok(response.targetUser);
  assert.equal(response.targetUser!.id, TARGET_ID);
  assert.equal(response.targetUser!.firstName, "Lena");
});

test("mapper returns null targetUser when the user no longer exists", () => {
  const log = makeLog({
    action: AuditAction.INVITATION_CREATED,
    metadata: { invitedUserId: TARGET_ID },
  });

  const response = WorkspaceAuditMapper.toResponse(log, new Map());

  assert.equal(response.targetUser, null);
});

test("mapper resolves ownership transfer identity from metadata", () => {
  const log = makeLog({
    action: AuditAction.OWNERSHIP_TRANSFERRED,
    metadata: {
      previousOwnerId: ACTOR_ID,
      newOwnerId: TARGET_ID,
      newOwnerUsername: "newowner",
      newOwnerFirstName: "Nora",
      newOwnerLastName: "Newowner",
    },
  });

  const response = WorkspaceAuditMapper.toResponse(log);

  assert.ok(response.targetUser);
  assert.equal(response.targetUser!.id, TARGET_ID);
  assert.equal(response.targetUser!.firstName, "Nora");
});

test("mapper never returns a raw UUID as the target identity label", () => {
  const log = makeLog({
    action: AuditAction.INVITATION_CREATED,
    metadata: { invitedUserId: TARGET_ID },
  });

  const response = WorkspaceAuditMapper.toResponse(log, new Map());

  // targetUser is null (no identity available), not a UUID string.
  assert.equal(response.targetUser, null);
});

test("mapper preserves actor identity and existing fields", () => {
  const log = makeLog({
    action: AuditAction.WORKSPACE_UPDATED,
    metadata: { field: "name" },
  });

  const response = WorkspaceAuditMapper.toResponse(log);

  assert.equal(response.actor.id, ACTOR_ID);
  assert.equal(response.actor.username, "owner");
  assert.equal(response.actor.firstName, "Olivia");
  assert.equal(response.actor.lastName, "Owner");
  assert.equal(response.id, log.id);
  assert.equal(response.action, AuditAction.WORKSPACE_UPDATED);
  assert.deepEqual(response.metadata, { field: "name" });
});

test("mapper returns null targetUser for actions without a target", () => {
  const log = makeLog({
    action: AuditAction.WORKSPACE_CREATED,
    metadata: {},
  });

  const response = WorkspaceAuditMapper.toResponse(log);

  assert.equal(response.targetUser, null);
});
