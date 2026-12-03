/**
 * Focused unit regressions for the domain state-machine fixes: guarded
 * setup/status claims, plan replacement, negotiation deadline CAS, soft-delete
 * filtering, terminal freezes, and revision-limit notification publication.
 * No database, Redis, or network access is required.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { prisma } from "../src/core/database/prisma.js";
import { AppError } from "../src/core/errors/AppError.js";
import { ErrorCode } from "../src/core/errors/ErrorCodes.js";

import {
  EventAudience,
  EventResourceType,
  EventType,
  MilestoneStatus,
  NegotiationStatus,
  ProjectSetupStage,
} from "../src/generated/prisma/enums.js";

import {
  NotificationJobType,
  type NotificationJob,
} from "../src/modules/event/types/notification.types.js";
import { EventProcessor } from "../src/modules/event/processor/event.processor.js";
import { ExecutionNotificationFactory } from "../src/modules/event/factories/execution-event.factory.js";
import { ExecutionRecipientResolver } from "../src/modules/event/resolvers/execution.recipient.resolver.js";
import { EventService } from "../src/modules/event/services/event.service.js";

import { ExecutionRepository } from "../src/modules/execution/repositories/execution.repository.js";
import { ExecutionAuditRepository } from "../src/modules/execution/repositories/execution-audit.repository.js";
import { SubmissionRepository } from "../src/modules/execution/repositories/submission.repository.js";
import { SubmissionReviewService } from "../src/modules/execution/services/submission-review.service.js";
import { SubmissionReviewValidator } from "../src/modules/execution/validators/submission-review.validator.js";
import { ExecutionPublisher } from "../src/modules/event/publishers/execution.publisher.js";
import { SubmissionCache } from "../src/modules/execution/cache/submission.cache.js";
import { SubmissionReviewCache } from "../src/modules/execution/cache/submission-review.cache.js";
import { MilestoneCache } from "../src/modules/execution/cache/milestone.cache.js";
import { ProjectCache } from "../src/modules/project/cache/project.cache.js";
import { ProjectRepository } from "../src/modules/project/repositories/project.repository.js";
import { SubmissionReviewSocket } from "../src/core/socket/submission-review.socket.js";

import { NegotiationRepository } from "../src/modules/negotiation/repositories/negotiation.repository.js";
import { NegotiationHelperRepository } from "../src/modules/negotiation/repositories/negotiation-helper.repository.js";

import { buildSetupStageClaimWhere } from "../src/modules/execution/utils/execution-lifecycle.js";

const PROJECT_ID = "33333333-3333-4333-8333-333333333333";
const MILESTONE_ID = "77777777-7777-4777-8777-777777777777";
const SUBMISSION_ID = "88888888-8888-4888-8888-888888888888";
const CLIENT_ID = "11111111-1111-4111-8111-111111111111";
const PROFESSIONAL_ID = "22222222-2222-4222-8222-222222222222";

function replaceStatic<T extends object>(
  target: T,
  key: keyof T,
  replacement: unknown
): () => void {
  const record = target as unknown as Record<string, unknown>;
  const property = key as string;
  const original = record[property];

  record[property] = replacement;

  return () => {
    record[property] = original;
  };
}

const source = (relativePath: string) =>
  readFileSync(
    new URL(`../${relativePath}`, import.meta.url),
    "utf8"
  );

test("setup-stage claim uses the guarded DRAFT selector and rejects stale writes", async () => {
  const calls: unknown[] = [];
  const fakeTx = {
    project: {
      updateMany: async (args: unknown) => {
        calls.push(args);
        return { count: 1 };
      },
    },
  };

  await ExecutionRepository.claimSetupStage(
    fakeTx as never,
    PROJECT_ID,
    ProjectSetupStage.MILESTONES_CREATED,
    ProjectSetupStage.MILESTONES_CREATED
  );

  const firstCall = calls[0] as {
    where: unknown;
    data: { setupStage: ProjectSetupStage };
  };

  assert.deepEqual(
    firstCall.where,
    buildSetupStageClaimWhere(
      PROJECT_ID,
      ProjectSetupStage.MILESTONES_CREATED
    )
  );
  assert.deepEqual(firstCall.data, {
    setupStage: ProjectSetupStage.MILESTONES_CREATED,
  });

  const staleTx = {
    project: {
      updateMany: async () => ({ count: 0 }),
    },
  };

  await assert.rejects(
    () =>
      ExecutionRepository.claimSetupStage(
        staleTx as never,
        PROJECT_ID,
        ProjectSetupStage.MILESTONES_CREATED,
        ProjectSetupStage.PROFESSIONALS_ASSIGNED
      ),
    (error: unknown) =>
      error instanceof AppError &&
      error.code === ErrorCode.CONFLICT
  );
});

test("plan replacement soft-deletes then hard-deletes the claimed milestone rows", async () => {
  const calls: Array<[string, any]> = [];

  const fakeTx = {
    milestone: {
      findMany: async (args: unknown) => {
        calls.push(["findMany", args]);
        return [{ id: "m1" }, { id: "m2" }];
      },
      updateMany: async (args: unknown) => {
        calls.push(["updateMany", args]);
        return { count: 2 };
      },
      deleteMany: async (args: unknown) => {
        calls.push(["deleteMany", args]);
        return { count: 2 };
      },
    },
  };

  await ExecutionRepository.hardDeleteProjectMilestonesForReplacement(
    fakeTx as never,
    PROJECT_ID
  );

  assert.deepEqual(calls.map(([name]) => name), [
    "findMany",
    "updateMany",
    "deleteMany",
  ]);
  assert.deepEqual(calls[0][1].where, {
    projectId: PROJECT_ID,
    deletedAt: null,
  });
  assert.deepEqual(calls[1][1].where, {
    projectId: PROJECT_ID,
    deletedAt: null,
  });
  assert.ok(calls[1][1].data.deletedAt instanceof Date);
  assert.deepEqual(calls[2][1].where, {
    id: { in: ["m1", "m2"] },
  });
});

test("accept, decline and expire claims are deadline-atomic", async () => {
  async function runTransition(
    method: "accept" | "decline" | "expire",
    expectedOperator: "gt" | "lte"
  ) {
    const calls: unknown[] = [];
    const fakeTx = {
      negotiation: {
        updateMany: async (args: unknown) => {
          calls.push(args);
          return { count: 1 };
        },
        findUniqueOrThrow: async () => ({ id: "n1" }),
      },
    };

    const result = await (
      NegotiationRepository as unknown as Record<
        string,
        (...args: unknown[]) => Promise<{ id: string }>
      >
    )[method](fakeTx, "n1");

    assert.equal(result.id, "n1");

    const where = (calls[0] as {
      where: {
        status: NegotiationStatus;
        responseDeadline: Record<string, Date>;
      };
    }).where;

    assert.equal(where.status, NegotiationStatus.PENDING);
    assert.ok(
      where.responseDeadline[expectedOperator] instanceof Date
    );
  }

  await runTransition("accept", "gt");
  await runTransition("decline", "gt");
  await runTransition("expire", "lte");

  const expiredTx = {
    negotiation: {
      updateMany: async () => ({ count: 0 }),
    },
  };

  await assert.rejects(
    () => NegotiationRepository.accept(expiredTx as never, "n1"),
    (error: unknown) =>
      error instanceof AppError &&
      error.code === ErrorCode.CONFLICT &&
      error.message === "Negotiation has expired."
  );
});

test("negotiation milestone reads and state claims exclude soft-deleted rows", async () => {
  let findFirstWhere: unknown;
  const fakeDb = {
    milestone: {
      findFirst: async (args: { where: unknown }) => {
        findFirstWhere = args.where;
        return null;
      },
    },
  };

  await NegotiationHelperRepository.findMilestoneForNegotiation(
    MILESTONE_ID,
    fakeDb as never
  );

  assert.deepEqual(findFirstWhere, {
    id: MILESTONE_ID,
    deletedAt: null,
  });

  let claimWhere: unknown;
  const fakeTx = {
    milestone: {
      updateMany: async (args: { where: unknown }) => {
        claimWhere = args.where;
        return { count: 1 };
      },
      findFirstOrThrow: async () => ({ id: MILESTONE_ID }),
    },
  };

  await NegotiationHelperRepository.updateMilestoneStatus(
    fakeTx as never,
    MILESTONE_ID,
    MilestoneStatus.IN_PROGRESS,
    [MilestoneStatus.NEGOTIATION]
  );

  assert.deepEqual(claimWhere, {
    id: MILESTONE_ID,
    deletedAt: null,
    status: { in: [MilestoneStatus.NEGOTIATION] },
  });
});

test("terminal projects are guarded in submission and review transactions", () => {
  const submissionService = source(
    "src/modules/execution/services/submission.service.ts"
  );
  const reviewService = source(
    "src/modules/execution/services/submission-review.service.ts"
  );

  assert.ok(
    submissionService.includes(
      "ProjectStatus.ACTIVE,\n          [ProjectStatus.ACTIVE]"
    )
  );

  assert.equal(
    reviewService.match(
      /ProjectStatus\.ACTIVE,\s+\[ProjectStatus\.ACTIVE\]/g
    )?.length,
    3
  );
  assert.ok(
    reviewService.includes(
      "ProjectStatus.COMPLETED,\n    [ProjectStatus.ACTIVE]"
    )
  );
});

test("revision exhaustion publishes a rejection notification before returning 409", async () => {
  const published: Array<{
    payload: unknown;
    options: unknown;
  }> = [];

  const submission = {
    id: SUBMISSION_ID,
    milestone: {
      id: MILESTONE_ID,
      projectId: PROJECT_ID,
      agreementParticipantId: PROFESSIONAL_ID,
      revisionCount: 2,
      revisionLimit: 2,
      project: { workspaceId: "workspace-1" },
    },
  };

  const restores = [
    replaceStatic(
      prisma as unknown as Record<string, unknown>,
      "$transaction",
      async (callback: (tx: unknown) => Promise<unknown>) =>
        callback({})
    ),
    replaceStatic(
      SubmissionReviewService as unknown as Record<string, unknown>,
      "getReviewableSubmission",
      async () => submission
    ),
    replaceStatic(
      SubmissionReviewValidator,
      "validateRevision",
      () => undefined
    ),
    replaceStatic(ProjectRepository, "updateStatus", async () => ({})),
    replaceStatic(
      SubmissionRepository,
      "updatePendingStatus",
      async () => ({})
    ),
    replaceStatic(
      ExecutionRepository,
      "updateMilestone",
      async () => ({})
    ),
    replaceStatic(ExecutionAuditRepository, "create", async () => ({})),
    replaceStatic(SubmissionCache, "invalidate", async () => undefined),
    replaceStatic(
      SubmissionReviewCache,
      "invalidate",
      async () => undefined
    ),
    replaceStatic(
      MilestoneCache,
      "invalidateMilestone",
      async () => undefined
    ),
    replaceStatic(
      MilestoneCache,
      "invalidateExecutionPlan",
      async () => undefined
    ),
    replaceStatic(ProjectCache, "syncProject", async () => undefined),
    replaceStatic(
      SubmissionReviewSocket,
      "emitPendingReviewUpdated",
      () => undefined
    ),
    replaceStatic(
      ExecutionPublisher,
      "publishMilestoneRejected",
      async (payload: unknown, options: unknown) => {
        published.push({ payload, options });
      }
    ),
  ];

  try {
    await assert.rejects(
      () =>
        SubmissionReviewService.requestRevision(
          SUBMISSION_ID,
          CLIENT_ID,
          { content: "Please revise" } as never
        ),
      (error: unknown) =>
        error instanceof AppError &&
        error.code === ErrorCode.REVISION_LIMIT_REACHED
    );

    assert.equal(published.length, 1);
    assert.deepEqual(published[0].payload, {
      createdById: CLIENT_ID,
      projectId: PROJECT_ID,
      milestoneId: MILESTONE_ID,
      agreementParticipantId: PROFESSIONAL_ID,
    });
    assert.deepEqual(published[0].options, {
      jobId: `evt_milestone_rejected_${SUBMISSION_ID}`,
    });
  } finally {
    for (const restore of restores) {
      restore();
    }
  }
});

test("milestone rejected factory emits a milestone-scoped revision event", async () => {
  const events: Array<{
    type: EventType;
    title: string;
    description: string;
    audience: EventAudience;
    resourceType: EventResourceType;
    resourceId: string;
  }> = [];

  const context = {
    milestoneId: MILESTONE_ID,
    milestoneOrder: 1,
    projectId: PROJECT_ID,
    projectTitle: "Example project",
    agreementParticipantId: PROFESSIONAL_ID,
    clientRecipientIds: [CLIENT_ID],
    professionalRecipientIds: [PROFESSIONAL_ID],
  };

  const restores = [
    replaceStatic(
      ExecutionRecipientResolver,
      "resolveMilestoneRejectedRecipients",
      async () => context
    ),
    replaceStatic(
      EventService,
      "createWithoutTransaction",
      async (dto: {
        type: EventType;
        title: string;
        description: string;
        audience: EventAudience;
        resourceType: EventResourceType;
        resourceId: string;
      }) => {
        events.push(dto);
      }
    ),
  ];

  try {
    await ExecutionNotificationFactory.milestoneRejected({
      createdById: CLIENT_ID,
      projectId: PROJECT_ID,
      milestoneId: MILESTONE_ID,
      agreementParticipantId: PROFESSIONAL_ID,
    });

    assert.equal(events.length, 2);
    assert.equal(events[0].type, EventType.REVISION_REQUESTED);
    assert.equal(events[0].title, "Milestone Rejected");
    assert.equal(events[0].resourceType, EventResourceType.MILESTONE);
    assert.equal(events[0].resourceId, MILESTONE_ID);
    assert.equal(events[0].audience, EventAudience.CLIENT);
    assert.equal(events[1].audience, EventAudience.PROFESSIONAL);
  } finally {
    for (const restore of restores) {
      restore();
    }
  }
});

test("event processor routes milestone rejected jobs to the execution factory", async () => {
  const calls: string[] = [];

  const restore = replaceStatic(
    ExecutionNotificationFactory,
    "milestoneRejected",
    async () => {
      calls.push("milestoneRejected");
    }
  );

  try {
    await EventProcessor.process({
      type: NotificationJobType.MILESTONE_REJECTED,
      payload: {},
    } as NotificationJob);

    assert.deepEqual(calls, ["milestoneRejected"]);
  } finally {
    restore();
  }
});
