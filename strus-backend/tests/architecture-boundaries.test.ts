import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = (relativePath: string) =>
  readFileSync(
    new URL(`../src/${relativePath}`, import.meta.url),
    "utf8"
  );

// ==================================================
// ARCH-01 — NegotiationController
// ==================================================

test("ARCH-01: NegotiationController does not import global Prisma", () => {
  const controller = source(
    "modules/negotiation/controllers/negotiation.controller.ts"
  );

  assert.ok(
    !controller.includes('from "../../../core/database/prisma.js"'),
    "NegotiationController must not import the global Prisma client"
  );
  assert.ok(
    !controller.includes("prisma.$transaction"),
    "NegotiationController must not open transactions"
  );
});

test("ARCH-01: NegotiationService owns the transactional flows", () => {
  const service = source(
    "modules/negotiation/services/negotiation.service.ts"
  );

  assert.ok(
    service.includes("createNegotiationFlow"),
    "service must expose createNegotiationFlow"
  );
  assert.ok(
    service.includes("acceptNegotiationFlow"),
    "service must expose acceptNegotiationFlow"
  );
  assert.ok(
    service.includes("declineNegotiationFlow"),
    "service must expose declineNegotiationFlow"
  );
  assert.ok(
    service.includes("prisma.$transaction"),
    "service must own the transaction boundary"
  );
});

test("ARCH-01: controller delegates to the service flows", () => {
  const controller = source(
    "modules/negotiation/controllers/negotiation.controller.ts"
  );

  assert.ok(
    controller.includes("NegotiationService.createNegotiationFlow"),
    "controller must call createNegotiationFlow"
  );
  assert.ok(
    controller.includes("NegotiationService.acceptNegotiationFlow"),
    "controller must call acceptNegotiationFlow"
  );
  assert.ok(
    controller.includes("NegotiationService.declineNegotiationFlow"),
    "controller must call declineNegotiationFlow"
  );
});

// ==================================================
// ARCH-02 — WorkspaceController
// ==================================================

test("ARCH-02: WorkspaceController does not import global Prisma", () => {
  const controller = source(
    "modules/workspace/controllers/workspace.controller.ts"
  );

  assert.ok(
    !controller.includes('from "../../../core/database/prisma.js"'),
    "WorkspaceController must not import the global Prisma client"
  );
  assert.ok(
    !controller.includes("prisma.$transaction"),
    "WorkspaceController must not open transactions"
  );
});

test("ARCH-02: WorkspaceService owns the transactional flows", () => {
  const service = source(
    "modules/workspace/services/workspace.service.ts"
  );

  for (const flow of [
    "createWorkspaceFlow",
    "updateWorkspaceFlow",
    "deleteWorkspaceFlow",
    "updateMemberRoleFlow",
    "createInvitationFlow",
    "acceptInvitationFlow",
    "declineInvitationFlow",
    "cancelInvitationFlow",
    "removeMemberFlow",
    "leaveWorkspaceFlow",
    "transferOwnershipFlow",
  ]) {
    assert.ok(
      service.includes(flow),
      `service must expose ${flow}`
    );
  }

  assert.ok(
    service.includes("prisma.$transaction"),
    "service must own the transaction boundary"
  );
});

test("ARCH-02: controller delegates to the workspace flows", () => {
  const controller = source(
    "modules/workspace/controllers/workspace.controller.ts"
  );

  assert.ok(
    controller.includes("WorkspaceService.createWorkspaceFlow"),
    "controller must call createWorkspaceFlow"
  );
  assert.ok(
    controller.includes("WorkspaceService.transferOwnershipFlow"),
    "controller must call transferOwnershipFlow"
  );
  assert.ok(
    controller.includes("WorkspaceService.removeMemberFlow"),
    "controller must call removeMemberFlow"
  );
});

// ==================================================
// ARCH-03 — SubmissionReviewService
// ==================================================

test("ARCH-03: SubmissionReviewService does not import global Prisma", () => {
  const service = source(
    "modules/execution/services/submission-review.service.ts"
  );

  assert.ok(
    !service.includes('from "../../../core/database/prisma.js"'),
    "SubmissionReviewService must not import the global Prisma client"
  );
  assert.ok(
    !service.includes("prisma.$transaction"),
    "SubmissionReviewService must not open transactions directly"
  );
});

test("ARCH-03: SubmissionRepository owns the transaction boundary", () => {
  const repository = source(
    "modules/execution/repositories/submission.repository.ts"
  );

  assert.ok(
    repository.includes("withTransaction"),
    "SubmissionRepository must expose withTransaction"
  );
  assert.ok(
    repository.includes("prisma.$transaction"),
    "SubmissionRepository must own the transaction boundary"
  );
});

test("ARCH-03: SubmissionReviewService uses the repository transaction", () => {
  const service = source(
    "modules/execution/services/submission-review.service.ts"
  );

  assert.ok(
    service.includes("SubmissionRepository.withTransaction"),
    "service must use SubmissionRepository.withTransaction"
  );
});

// ==================================================
// ARCH-04 — MessageService
// ==================================================

test("ARCH-04: MessageService does not import global Prisma", () => {
  const service = source(
    "modules/communication/services/message.service.ts"
  );

  assert.ok(
    !service.includes('from "../../../core/database/prisma.js"'),
    "MessageService must not import the global Prisma client"
  );
  assert.ok(
    !service.includes("prisma.$transaction"),
    "MessageService must not open transactions directly"
  );
});

test("ARCH-04: MessageRepository owns the transaction boundary", () => {
  const repository = source(
    "modules/communication/repositories/message.repository.ts"
  );

  assert.ok(
    repository.includes("withTransaction"),
    "MessageRepository must expose withTransaction"
  );
  assert.ok(
    repository.includes("prisma.$transaction"),
    "MessageRepository must own the transaction boundary"
  );
});

test("ARCH-04: MessageService uses the repository transaction", () => {
  const service = source(
    "modules/communication/services/message.service.ts"
  );

  assert.ok(
    service.includes("MessageRepository.withTransaction"),
    "service must use MessageRepository.withTransaction"
  );
});
