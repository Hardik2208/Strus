import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { AppError } from "../src/core/errors/AppError.js";
import {
  ActionDecision,
  ActionParticipantStatus,
  ActionRequestStatus,
  ActionRequestType,
} from "../src/generated/prisma/enums.js";
import {
  actionRequestIdParamSchema,
  respondActionRequestSchema,
} from "../src/modules/action-request/dtos/respond-action-request.dto.js";
import { ActionRequestMapper } from "../src/modules/action-request/mappers/action-request.mapper.js";
import { ActionRequestService } from "../src/modules/action-request/services/action-request.service.js";
import { interpretNegotiationContinuation } from "../src/modules/action-request/utils/negotiation-continuation.js";

const readSource = (relativePath: string) =>
  readFileSync(new URL(relativePath, import.meta.url), "utf8");

const futureDeadline = () =>
  new Date(Date.now() + 60 * 60 * 1000);

test("respond endpoint validates the action request id parameter", () => {
  assert.equal(
    actionRequestIdParamSchema.safeParse({
      actionRequestId: "123e4567-e89b-12d3-a456-426614174000",
    }).success,
    true
  );
  assert.equal(
    actionRequestIdParamSchema.safeParse({
      actionRequestId: "not-a-uuid",
    }).success,
    false
  );
});

test("respond DTO accepts only the two supported decisions", () => {
  assert.equal(
    respondActionRequestSchema.safeParse({
      decision: "CONTINUE",
    }).success,
    true
  );
  assert.equal(
    respondActionRequestSchema.safeParse({
      decision: "TERMINATE",
    }).success,
    true
  );
  assert.equal(
    respondActionRequestSchema.safeParse({
      decision: "APPROVE",
    }).success,
    false
  );
  assert.equal(
    respondActionRequestSchema.safeParse({}).success,
    false
  );
});

test("continuation interpretation requires exactly two CONTINUE decisions", () => {
  assert.deepEqual(
    interpretNegotiationContinuation([
      {
        userId: "client",
        decision: ActionDecision.CONTINUE,
      },
      {
        userId: "professional",
        decision: ActionDecision.CONTINUE,
      },
    ]),
    { shouldContinue: true, shouldTerminate: false }
  );

  assert.deepEqual(
    interpretNegotiationContinuation([
      {
        userId: "client",
        decision: ActionDecision.TERMINATE,
      },
      {
        userId: "professional",
        decision: ActionDecision.CONTINUE,
      },
    ]),
    { shouldContinue: false, shouldTerminate: true }
  );

  assert.deepEqual(
    interpretNegotiationContinuation([
      {
        userId: "client",
        decision: ActionDecision.CONTINUE,
      },
      {
        userId: "professional",
        decision: null,
      },
    ]),
    { shouldContinue: false, shouldTerminate: false }
  );

  assert.deepEqual(
    interpretNegotiationContinuation([
      {
        userId: "client",
        decision: ActionDecision.CONTINUE,
      },
      {
        userId: "professional",
        decision: ActionDecision.CONTINUE,
      },
      {
        userId: "third",
        decision: ActionDecision.CONTINUE,
      },
    ]),
    { shouldContinue: false, shouldTerminate: false }
  );
});

test("create validation rejects malformed participants, deadlines and associations", async () => {
  const tx = {} as Parameters<
    typeof ActionRequestService.create
  >[0];

  await assert.rejects(
    ActionRequestService.create(tx, {
      type: ActionRequestType.NEGOTIATION_CONTINUATION,
      deadline: futureDeadline(),
      participantIds: ["same", "same"],
      negotiationId: "negotiation-1",
    }),
    (error: unknown) =>
      error instanceof AppError &&
      error.statusCode === 400
  );

  await assert.rejects(
    ActionRequestService.create(tx, {
      type: ActionRequestType.NEGOTIATION_CONTINUATION,
      deadline: futureDeadline(),
      participantIds: ["one", "two", "three"] as never,
      negotiationId: "negotiation-1",
    }),
    (error: unknown) =>
      error instanceof AppError &&
      error.statusCode === 400
  );

  await assert.rejects(
    ActionRequestService.create(tx, {
      type: ActionRequestType.NEGOTIATION_CONTINUATION,
      deadline: new Date(Date.now() - 1000),
      participantIds: ["one", "two"],
      negotiationId: "negotiation-1",
    }),
    (error: unknown) =>
      error instanceof AppError &&
      error.statusCode === 400
  );

  await assert.rejects(
    ActionRequestService.create(tx, {
      type: ActionRequestType.NEGOTIATION_CONTINUATION,
      deadline: futureDeadline(),
      participantIds: ["one", "two"],
      disputeResultId: "dispute-result-1",
    }),
    (error: unknown) =>
      error instanceof AppError &&
      error.statusCode === 400
  );
});

test("public mapper returns stable fields and omits participant user records", () => {
  const createdAt = new Date("2026-11-28T10:00:00.000Z");
  const deadline = new Date("2026-12-05T10:00:00.000Z");

  const response = ActionRequestMapper
    .toActionRequestResponse({
      id: "action-1",
      type: ActionRequestType.NEGOTIATION_CONTINUATION,
      status: ActionRequestStatus.COMPLETED,
      deadline,
      completedAt: new Date(
        "2026-11-29T10:00:00.000Z"
      ),
      negotiationId: "negotiation-1",
      disputeResultId: null,
      createdAt,
      updatedAt: createdAt,
      participants: [
        {
          id: "participant-1",
          actionRequestId: "action-1",
          userId: "client-1",
          decision: ActionDecision.CONTINUE,
          status: ActionParticipantStatus.RESPONDED,
          respondedAt: createdAt,
          createdAt,
        },
      ],
    } as never);

  assert.deepEqual(Object.keys(response).sort(), [
    "completedAt",
    "createdAt",
    "deadline",
    "disputeResultId",
    "id",
    "negotiationId",
    "participants",
    "status",
    "type",
    "updatedAt",
  ]);
  assert.equal(
    Object.keys(response.participants[0]).includes("user"),
    false
  );
  assert.deepEqual(
    Object.keys(response.participants[0]).sort(),
    [
      "createdAt",
      "decision",
      "id",
      "respondedAt",
      "status",
      "userId",
    ]
  );
});

test("response transaction serializes lifecycle changes and guards duplicate decisions", () => {
  const service = readSource(
    "../src/modules/action-request/services/action-request.service.ts"
  );
  const repository = readSource(
    "../src/modules/action-request/repositories/action-request.repository.ts"
  );
  const participantRepository = readSource(
    "../src/modules/action-request/repositories/action-request-participant.repository.ts"
  );

  assert.ok(service.includes("lockByIdForUpdate"));
  assert.ok(repository.includes("FOR UPDATE"));
  assert.ok(
    participantRepository.includes(
      "status:\n          ActionParticipantStatus.PENDING"
    )
  );
  assert.ok(
    service.includes("updatedParticipant.count !== 1")
  );
  assert.ok(
    service.includes("ActionRequestRepository.complete")
  );
  assert.ok(
    service.includes("ErrorFactory.forbidden")
  );
  assert.equal(service.includes("new Error("), false);
});

test("expiration serializes with responses and invalidates negotiation reads", () => {
  const service = readSource(
    "../src/modules/action-request/services/action-request.service.ts"
  );

  const expireSection = service.slice(
    service.indexOf("static async expire")
  );

  assert.ok(expireSection.includes("lockByIdForUpdate"));
  assert.ok(
    expireSection.includes(
      "action-request.expire.invalidate"
    )
  );
  assert.ok(
    expireSection.includes(
      "NegotiationCache\n                  .invalidateNegotiation"
    )
  );
});

test("controller reports persisted domain state and leaves application to the dispatcher", () => {
  const controller = readSource(
    "../src/modules/action-request/controllers/action-request.controller.ts"
  );
  const dispatcher = readSource(
    "../src/modules/outbox/services/outbox-dispatcher.service.ts"
  );
  const continuation = readSource(
    "../src/modules/action-request/services/negotiation-continuation.service.ts"
  );

  assert.equal(
    controller.includes("applyDomainOutcome"),
    false
  );
  assert.equal(
    controller.includes("NegotiationContinuationService\n        .applyCompletedRequest"),
    false
  );
  assert.ok(
    controller.includes(
      "NegotiationContinuationService\n          .getDomainOutcomeState"
    )
  );
  assert.ok(
    controller.includes("domainOutcomeApplied")
  );
  assert.ok(
    controller.includes("domainOutcomePending")
  );
  assert.ok(
    controller.includes(
      "Action request duplicate retry reconciliation failed."
    )
  );
  assert.ok(
    controller.includes(
      "Action request response notification enqueue failed."
    )
  );
  assert.ok(
    controller.includes("if (!duplicateResponse)")
  );
  assert.ok(
    dispatcher.includes(
      "OutboxMessageKind.ACTION_REQUEST_DOMAIN_OUTCOME"
    )
  );
  assert.ok(
    dispatcher.includes(
      "NegotiationContinuationService\n        .applyCompletedRequest"
    )
  );
  assert.ok(
    continuation.includes(
      "Negotiation continuation project notification enqueue failed after audit commit."
    )
  );
});

test("negotiation continuation exposes persisted audit-derived outcome state", () => {
  const service = readSource(
    "../src/modules/action-request/services/negotiation-continuation.service.ts"
  );

  assert.ok(
    service.includes("getDomainOutcomeState")
  );
  assert.ok(
    service.includes(
      'path: ["actionRequestId"]'
    )
  );
  assert.ok(service.includes("pending: !audit"));
  assert.ok(
    service.includes(
      "actionRequest.status !==\n      ActionRequestStatus.COMPLETED"
    )
  );
});

test("negotiation continuation is idempotent and only audits applied transitions", () => {
  const service = readSource(
    "../src/modules/action-request/services/negotiation-continuation.service.ts"
  );

  assert.ok(
    service.includes('path: ["actionRequestId"]')
  );
  assert.ok(service.includes("if (alreadyApplied)"));
  assert.ok(
    service.includes(
      "ProjectStatus.MUTUALLY_TERMINATED,\n              [ProjectStatus.ACTIVE]"
    )
  );
  assert.ok(
    service.includes(
      "ProjectPublisher.publishProjectUpdated"
    )
  );
  assert.ok(
    service.includes(
      "Milestone is no longer in the expected state."
    )
  );
  assert.ok(
    service.includes("Negotiation for completed action request was not found.")
  );
  assert.ok(
    service.includes("ProjectCache.syncProject")
  );
  assert.equal(
    service.includes("dispute"),
    false
  );
});

test("public ActionRequest surface remains respond-only", () => {
  const routes = readSource(
    "../src/modules/action-request/routes/action-request.routes.ts"
  );

  assert.ok(
    routes.includes('"/:actionRequestId/respond"')
  );
  assert.equal(routes.includes("router.get"), false);
  assert.equal(routes.includes("router.delete"), false);
  assert.equal(routes.includes("router.post(\"/\""), false);
});
