import assert from "node:assert/strict";
import test from "node:test";

import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";

import { parseCachedJson } from "../src/core/cache/parse-cached-json.js";
import { JWT_VERIFY_OPTIONS } from "../src/modules/auth/utils/jwt-verify-options.js";
import {
  DUMMY_PASSWORD_HASH,
  passwordHashForTimingVerification,
} from "../src/modules/auth/utils/timing-safe-password.js";
import {
  AgreementInvitationStatus,
  ConversationStatus,
  WorkspaceInvitationStatus,
  WorkspaceRole,
} from "../src/generated/prisma/enums.js";
import {
  canUseWorkspaceExecutionAccess,
  isProjectClient,
} from "../src/modules/execution/utils/execution-access.js";
import { buildPendingReviewsWhere } from "../src/modules/execution/repositories/pending-review-filter.js";
import { canReadConversationHistory } from "../src/modules/communication/utils/conversation-read-access.js";
import {
  buildWorkspaceInvitationsWhere,
  canListWorkspaceInvitations,
} from "../src/modules/workspace/utils/invitation-access.js";
import { buildPendingInvitationClaimWhere } from "../src/modules/agreement/utils/pending-invitation-claim.js";
import {
  buildEventJobId,
  buildEventJobOptions,
  canonicalize,
  isOneShotEventType,
} from "../src/modules/event/utils/event-job-dedupe.js";
import { NotificationJobType } from "../src/modules/event/types/notification.types.js";

test("parseCachedJson returns parsed cache values and survives corruption", () => {
  assert.deepEqual(
    parseCachedJson<{ id: string }>('{"id":"sub_1"}'),
    { id: "sub_1" }
  );
  assert.equal(parseCachedJson(""), null);
  assert.equal(parseCachedJson(null), null);
  assert.equal(parseCachedJson("not-json"), null);
});

test("execution access is limited to project creator, accepted participant, or workspace owner/admin", () => {
  assert.equal(
    canUseWorkspaceExecutionAccess(WorkspaceRole.OWNER),
    true
  );
  assert.equal(
    canUseWorkspaceExecutionAccess(WorkspaceRole.ADMIN),
    true
  );
  assert.equal(
    canUseWorkspaceExecutionAccess(WorkspaceRole.MEMBER),
    false
  );
  assert.equal(canUseWorkspaceExecutionAccess(null), false);
  assert.equal(isProjectClient("client_1", "client_1"), true);
  assert.equal(isProjectClient("client_1", "owner_1"), false);
});

test("pending review query is scoped to the project client", () => {
  assert.deepEqual(
    buildPendingReviewsWhere("ws_1", "client_1"),
    {
      deletedAt: null,
      status: {
        in: ["SUBMITTED", "UNDER_REVIEW"],
      },
      milestone: {
        project: {
          workspaceId: "ws_1",
          createdById: "client_1",
          deletedAt: null,
        },
      },
    }
  );
});

test("JWT verification rejects other HMAC algorithms signed with the same secret", () => {
  const secret = "regression-test-secret";

  const hs256 = jwt.sign(
    { sub: "user_1" },
    secret,
    { algorithm: "HS256", expiresIn: 300 }
  );
  const hs512 = jwt.sign(
    { sub: "user_1" },
    secret,
    { algorithm: "HS512", expiresIn: 300 }
  );

  assert.ok(jwt.verify(hs256, secret, JWT_VERIFY_OPTIONS));
  assert.throws(() =>
    jwt.verify(hs512, secret, JWT_VERIFY_OPTIONS)
  );
});

test("login verification always has a bcrypt hash to compare", async () => {
  const realHash = DUMMY_PASSWORD_HASH;

  assert.equal(
    passwordHashForTimingVerification(null),
    DUMMY_PASSWORD_HASH
  );
  assert.equal(
    passwordHashForTimingVerification({ passwordHash: null }),
    DUMMY_PASSWORD_HASH
  );
  assert.equal(
    passwordHashForTimingVerification({
      passwordHash: realHash,
    }),
    realHash
  );
  assert.equal(
    await bcrypt.compare("any-password", DUMMY_PASSWORD_HASH),
    false
  );
});

test("workspace invitation listing is owner-only and pending-only", () => {
  assert.equal(
    canListWorkspaceInvitations(WorkspaceRole.OWNER),
    true
  );
  assert.equal(
    canListWorkspaceInvitations(WorkspaceRole.ADMIN),
    false
  );
  assert.equal(
    canListWorkspaceInvitations(WorkspaceRole.MEMBER),
    false
  );
  assert.equal(canListWorkspaceInvitations(null), false);
  assert.deepEqual(
    buildWorkspaceInvitationsWhere("ws_1"),
    {
      workspaceId: "ws_1",
      status: WorkspaceInvitationStatus.PENDING,
    }
  );
});

test("agreement invitation claims only succeed against PENDING rows", () => {
  assert.deepEqual(
    buildPendingInvitationClaimWhere("participant_1"),
    {
      id: "participant_1",
      invitationStatus:
        AgreementInvitationStatus.PENDING,
    }
  );
});

test("event job IDs are deterministic regardless of payload key order", () => {
  const first = buildEventJobId({
    type: NotificationJobType.PROJECT_CREATED,
    payload: { createdById: "user_1", projectId: "project_1" },
  });

  const reordered = buildEventJobId({
    type: NotificationJobType.PROJECT_CREATED,
    payload: { projectId: "project_1", createdById: "user_1" },
  });

  const different = buildEventJobId({
    type: NotificationJobType.PROJECT_CREATED,
    payload: { createdById: "user_2", projectId: "project_1" },
  });

  assert.equal(first, reordered);
  assert.notEqual(first, different);
  assert.match(first, /^evt_[0-9a-f]{64}$/);
  assert.deepEqual(canonicalize({ b: 1, a: { d: 2, c: 3 } }), {
    a: { c: 3, d: 2 },
    b: 1,
  });
});

test("only terminal event types get deterministic job IDs, with bounded retention", () => {
  const terminalJob = {
    type: NotificationJobType.MILESTONE_COMPLETED,
    payload: {
      createdById: "user_1",
      projectId: "project_1",
      milestoneId: "milestone_1",
      agreementParticipantId: "participant_1",
    },
  } as const;

  const repeatableJob = {
    type: NotificationJobType.PROJECT_UPDATED,
    payload: { createdById: "user_1", projectId: "project_1" },
  } as const;

  assert.equal(isOneShotEventType(terminalJob.type), true);
  assert.equal(isOneShotEventType(repeatableJob.type), false);

  const terminalOptions = buildEventJobOptions(terminalJob);
  assert.equal(
    terminalOptions.jobId,
    buildEventJobId(terminalJob)
  );
  assert.deepEqual(terminalOptions.removeOnComplete, {
    age: 24 * 60 * 60,
    count: 5000,
  });

  // Repeatable events keep the random-id behavior and still get retention.
  assert.equal(
    buildEventJobOptions(repeatableJob).jobId,
    undefined
  );
  assert.deepEqual(
    buildEventJobOptions(repeatableJob).removeOnComplete,
    { age: 24 * 60 * 60, count: 5000 }
  );

  // An explicitly supplied job id is never overwritten.
  assert.equal(
    buildEventJobOptions(terminalJob, { jobId: "caller-id" }).jobId,
    "caller-id"
  );
});

test("retained conversation history is readable only for active and read-only conversations", () => {
  assert.equal(
    canReadConversationHistory(ConversationStatus.ACTIVE),
    true
  );
  assert.equal(
    canReadConversationHistory(ConversationStatus.READ_ONLY),
    true
  );
  assert.equal(
    canReadConversationHistory("ARCHIVED" as ConversationStatus),
    false
  );
  assert.equal(
    canReadConversationHistory(undefined as unknown as ConversationStatus),
    false
  );
});
