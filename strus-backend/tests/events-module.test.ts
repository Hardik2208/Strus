import assert from "node:assert/strict";
import test from "node:test";

import {
  EventAudience,
  EventResourceType,
  EventType,
  NotificationDeliveryChannel,
} from "../src/generated/prisma/enums.js";

import {
  prisma,
} from "../src/core/database/prisma.js";

import {
  GetClientDashboardActivitiesSchema,
} from "../src/modules/event/dtos/get-client-dashboard-activities.dto.js";
import {
  GetProfessionalDashboardActivitiesSchema,
} from "../src/modules/event/dtos/get-professional-dashboard-activities.dto.js";
import {
  CreateEventSchema,
} from "../src/modules/event/dtos/create-event.dto.js";

import {
  getAudienceFilter,
  perspectiveForAudience,
} from "../src/modules/event/utils/event-pagination.js";
import {
  buildEventJobOptions,
} from "../src/modules/event/utils/event-job-dedupe.js";
import {
  EventMapper,
} from "../src/modules/event/mapper/event.mapper.js";
import {
  EventRepository,
} from "../src/modules/event/repositories/event.repository.js";
import {
  EventService,
} from "../src/modules/event/services/event.service.js";
import {
  NegotiationRecipientResolver,
} from "../src/modules/event/resolvers/negotiation-recipient.resolver.js";
import {
  NegotiationRepository,
} from "../src/modules/event/repositories/negotiation.repository.js";
import {
  DisputeRecipientResolver,
} from "../src/modules/event/resolvers/dispute-recipient.resolver.js";
import {
  DisputeRepository,
} from "../src/modules/event/repositories/dispute.repository.js";
import {
  EventProcessor,
} from "../src/modules/event/processor/event.processor.js";
import {
  NegotiationNotificationFactory,
} from "../src/modules/event/factories/negotiation.notification.factory.js";
import {
  DisputeNotificationFactory,
} from "../src/modules/event/factories/dispute.notification.factory.js";
import {
  ActionRequestNotificationFactory,
} from "../src/modules/event/factories/action-request.notification.factory.js";
import {
  ExecutionNotificationFactory,
} from "../src/modules/event/factories/execution-event.factory.js";
import {
  NotificationDispatcherService,
} from "../src/modules/event/services/notification-dispatcher.service.js";
import {
  NotificationDeliveryRepository,
} from "../src/modules/event/repositories/notification-delivery.repository.js";
import {
  EventEmailDispatcher,
} from "../src/modules/event/services/event-email-dispatcher.service.js";
import {
  EventEmailService,
} from "../src/modules/event/services/event-email.service.js";
import {
  EventNotificationSocketService,
} from "../src/modules/event/services/event-notification.socket.service.js";
import {
  NotificationJobType,
  type NotificationJob,
} from "../src/modules/event/types/notification.types.js";

const CLIENT_ID = "11111111-1111-4111-8111-111111111111";
const PROFESSIONAL_ID =
  "22222222-2222-4222-8222-222222222222";
const PROJECT_ID = "33333333-3333-4333-8333-333333333333";
const EVENT_ID = "44444444-4444-4444-8444-444444444444";
const NEGOTIATION_ID =
  "55555555-5555-4555-8555-555555555555";
const DISPUTE_ID = "66666666-6666-4666-8666-666666666666";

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

function buildEventDto(
  overrides: Partial<
    ReturnType<typeof CreateEventSchema.parse>
  > = {}
) {
  return CreateEventSchema.parse({
    type: EventType.PROJECT_ACTIVATED,
    audience: EventAudience.CLIENT,
    createdById: CLIENT_ID,
    resourceType: EventResourceType.PROJECT,
    resourceId: PROJECT_ID,
    title: "Project Activated",
    description: "Project is active.",
    metadata: {
      projectId: PROJECT_ID,
      projectTitle: "Example project",
    },
    recipientIds: [PROFESSIONAL_ID],
    ...overrides,
  });
}

function buildActivity(
  id: string,
  readAt: Date | null,
  createdAt: Date
) {
  return {
    readAt,
    event: {
      id,
      type: EventType.PROJECT_CREATED,
      audience: EventAudience.CLIENT,
      resourceType: EventResourceType.PROJECT,
      resourceId: PROJECT_ID,
      title: "Project Created",
      description: "Project was created.",
      metadata: {},
      createdAt,
      createdBy: {
        id: CLIENT_ID,
        profile: {
          firstName: "Ada",
          lastName: "Lovelace",
          avatarUrl: null,
        },
      },
    },
  };
}

test("dashboard DTOs accept JSON cursor strings and reject invalid cursors", () => {
  const createdAt = "2026-11-28T10:00:00.000Z";
  const cursor = JSON.stringify({
    createdAt,
    eventId: EVENT_ID,
  });

  const client = GetClientDashboardActivitiesSchema.parse({
    limit: "25",
    cursor,
  });
  const professional =
    GetProfessionalDashboardActivitiesSchema.parse({
      cursor,
    });

  assert.equal(client.limit, 25);
  assert.equal(client.cursor?.eventId, EVENT_ID);
  assert.equal(
    client.cursor?.createdAt.toISOString(),
    createdAt
  );
  assert.equal(
    professional.cursor?.eventId,
    EVENT_ID
  );
  assert.equal(professional.limit, 20);

  assert.throws(() =>
    GetClientDashboardActivitiesSchema.parse({
      cursor: JSON.stringify({
        createdAt: "not-a-date",
        eventId: EVENT_ID,
      }),
    })
  );

  assert.throws(() =>
    GetProfessionalDashboardActivitiesSchema.parse({
      cursor: JSON.stringify({
        createdAt,
        eventId: "not-a-uuid",
      }),
    })
  );
});

test("dashboard audience filters keep client and professional feeds isolated", () => {
  assert.deepEqual(getAudienceFilter("client"), [
    EventAudience.CLIENT,
    EventAudience.BOTH,
  ]);

  assert.deepEqual(
    getAudienceFilter("professional"),
    [EventAudience.PROFESSIONAL, EventAudience.BOTH]
  );

  assert.equal(
    perspectiveForAudience(EventAudience.PROFESSIONAL),
    "professional"
  );
  assert.equal(
    perspectiveForAudience(EventAudience.CLIENT),
    "client"
  );
  assert.equal(
    perspectiveForAudience(EventAudience.BOTH),
    "client"
  );
});

test("dashboard service preserves cursor and drops the extra lookahead row", async () => {
  const createdAt = new Date("2026-11-28T10:00:00.000Z");
  const inputCursor = {
    createdAt,
    eventId: EVENT_ID,
  };

  let receivedCursor: unknown;
  const restore = replaceStatic(
    EventRepository,
    "findClientDashboardActivities",
    async (
      _userId: string,
      _limit: number,
      cursor: unknown
    ) => {
      receivedCursor = cursor;
      return [
        buildActivity("a", null, createdAt),
        buildActivity("b", null, createdAt),
        buildActivity("c", null, createdAt),
      ] as never;
    }
  );

  try {
    const response =
      await EventService.getClientDashboardActivities(
        CLIENT_ID,
        2,
        inputCursor
      );

    assert.equal(receivedCursor, inputCursor);
    assert.equal(response.activities.length, 2);
    assert.equal(response.hasMore, true);
    assert.deepEqual(response.nextCursor, {
      createdAt,
      eventId: "b",
    });
    assert.equal(
      response.activities[0]?.id,
      "a"
    );
    assert.equal(
      response.activities[0]?.readAt,
      null
    );
  } finally {
    restore();
  }
});

test("empty dashboard feed returns a valid response without a cursor", async () => {
  const restore = replaceStatic(
    EventRepository,
    "findProfessionalDashboardActivities",
    async () => [] as never
  );

  try {
    const response =
      await EventService.getProfessionalDashboardActivities(
        PROFESSIONAL_ID,
        20
      );

    assert.deepEqual(response.activities, []);
    assert.equal(response.hasMore, false);
    assert.equal(response.nextCursor, null);
  } finally {
    restore();
  }
});

test("event mapper exposes recipient-specific read state", () => {
  const readAt = new Date("2026-11-28T11:00:00.000Z");

  const response = EventMapper.toResponse(
    buildActivity(EVENT_ID, readAt, new Date()) as never
  );

  assert.equal(
    response.readAt?.toISOString(),
    readAt.toISOString()
  );
  assert.equal(response.createdBy.firstName, "Ada");
});

test("negotiation recipients exclude the actor and route by event phase", async () => {
  const context = {
    id: NEGOTIATION_ID,
    projectId: PROJECT_ID,
    project: {
      title: "Example project",
      agreement: {
        createdById: CLIENT_ID,
      },
    },
    milestone: {
      id: "77777777-7777-4777-8777-777777777777",
      order: 2,
      agreementParticipantId:
        "88888888-8888-4888-8888-888888888888",
      agreementParticipant: {
        userId: PROFESSIONAL_ID,
      },
    },
  };

  const restore = replaceStatic(
    NegotiationRepository,
    "getNotificationContext",
    async () => context as never
  );

  try {
    const created =
      await NegotiationRecipientResolver.resolveNegotiationCreated(
        NEGOTIATION_ID
      );
    const accepted =
      await NegotiationRecipientResolver.resolveNegotiationAccepted(
        NEGOTIATION_ID
      );
    const expired =
      await NegotiationRecipientResolver.resolveNegotiationExpired(
        NEGOTIATION_ID
      );

    assert.deepEqual(created?.professionalRecipientIds, [
      PROFESSIONAL_ID,
    ]);
    assert.deepEqual(created?.clientRecipientIds, []);
    assert.deepEqual(accepted?.clientRecipientIds, [
      CLIENT_ID,
    ]);
    assert.deepEqual(accepted?.professionalRecipientIds, []);
    assert.deepEqual(expired?.clientRecipientIds, [
      CLIENT_ID,
    ]);
    assert.deepEqual(expired?.professionalRecipientIds, [
      PROFESSIONAL_ID,
    ]);
  } finally {
    restore();
  }
});

test("dispute recipients always exclude the actor", async () => {
  const baseContext = {
    id: DISPUTE_ID,
    createdById: CLIENT_ID,
    milestone: {
      id: "99999999-9999-4999-8999-999999999999",
      order: 1,
      agreementParticipantId:
        "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      projectId: PROJECT_ID,
      project: {
        title: "Example project",
        agreement: {
          createdById: CLIENT_ID,
        },
      },
      agreementParticipant: {
        userId: PROFESSIONAL_ID,
      },
    },
  };

  const restore = replaceStatic(
    DisputeRepository,
    "getNotificationContext",
    async () => baseContext as never
  );

  try {
    const byClient =
      await DisputeRecipientResolver.resolveDisputeCreated(
        DISPUTE_ID
      );
    const proposed =
      await DisputeRecipientResolver.resolveResolutionProposed(
        DISPUTE_ID
      );

    assert.deepEqual(byClient?.clientRecipientIds, []);
    assert.deepEqual(byClient?.professionalRecipientIds, [
      PROFESSIONAL_ID,
    ]);
    assert.deepEqual(proposed?.clientRecipientIds, [
      CLIENT_ID,
    ]);
    assert.deepEqual(proposed?.professionalRecipientIds, [
      PROFESSIONAL_ID,
    ]);

    replaceStatic(
      DisputeRepository,
      "getNotificationContext",
      async () =>
        ({
          ...baseContext,
          createdById: PROFESSIONAL_ID,
        }) as never
    );

    const byProfessional =
      await DisputeRecipientResolver.resolveDisputeCreated(
        DISPUTE_ID
      );

    assert.deepEqual(byProfessional?.clientRecipientIds, [
      CLIENT_ID,
    ]);
    assert.deepEqual(
      byProfessional?.professionalRecipientIds,
      []
    );
  } finally {
    restore();
  }
});

test("one-shot event jobs have deterministic ids for replayed retries", () => {
  const job = {
    type: NotificationJobType.SUBMISSION_CREATED,
    payload: {
      createdById: CLIENT_ID,
      projectId: PROJECT_ID,
      milestoneId: "99999999-9999-4999-8999-999999999999",
      submissionId: EVENT_ID,
      agreementParticipantId:
        "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    },
  } as NotificationJob;

  const first = buildEventJobOptions(job);
  const replay = buildEventJobOptions(job);

  assert.match(first.jobId ?? "", /^evt_[a-f0-9]{64}$/);
  assert.equal(first.jobId, replay.jobId);
  assert.equal(
    (first.removeOnComplete as { age: number }).age,
    24 * 60 * 60
  );
});

test("processor routes negotiation, dispute, action request and execution jobs", async () => {
  const calls: string[] = [];

  const registrations = [
    [
      NegotiationNotificationFactory,
      "negotiationExpired",
      "negotiationExpired",
    ],
    [
      DisputeNotificationFactory,
      "disputeResolutionProposed",
      "disputeResolutionProposed",
    ],
    [
      ActionRequestNotificationFactory,
      "actionRequestResponded",
      "actionRequestResponded",
    ],
    [
      ExecutionNotificationFactory,
      "submissionCreated",
      "submissionCreated",
    ],
  ] as const;

  const restores = registrations.map(
    ([factory, method, label]) =>
      replaceStatic(factory, method, async () => {
        calls.push(label);
      })
  );

  const jobTypes = [
    NotificationJobType.NEGOTIATION_EXPIRED,
    NotificationJobType.DISPUTE_RESOLUTION_PROPOSED,
    NotificationJobType.ACTION_REQUEST_RESPONDED,
    NotificationJobType.SUBMISSION_CREATED,
  ];

  try {
    for (const type of jobTypes) {
      await EventProcessor.process({
        type,
        payload: {},
      } as NotificationJob);
    }

    assert.deepEqual(calls, [
      "negotiationExpired",
      "disputeResolutionProposed",
      "actionRequestResponded",
      "submissionCreated",
    ]);
  } finally {
    for (const restore of restores) {
      restore();
    }
  }
});

test("delivery channel failures are recorded without blocking other channels", async () => {
  const dto = buildEventDto();
  const event = EventMapper.toResponse(
    buildActivity(EVENT_ID, null, new Date()) as never
  );

  const deliveries = [
    {
      id: "delivery-email",
      recipientId: CLIENT_ID,
      channel: NotificationDeliveryChannel.EMAIL,
      attempts: 1,
      maxAttempts: 8,
    },
    {
      id: "delivery-socket",
      recipientId: PROFESSIONAL_ID,
      channel: NotificationDeliveryChannel.SOCKET,
      attempts: 1,
      maxAttempts: 8,
    },
  ];

  const sent: string[] = [];
  const failed: unknown[][] = [];
  let socketCalled = false;

  const restores = [
    replaceStatic(
      NotificationDeliveryRepository,
      "findDueForEvent",
      async () => deliveries
    ),
    replaceStatic(
      NotificationDeliveryRepository,
      "claim",
      async () => true
    ),
    replaceStatic(
      NotificationDeliveryRepository,
      "markSent",
      async (id: string) => {
        sent.push(id);
      }
    ),
    replaceStatic(
      NotificationDeliveryRepository,
      "markFailed",
      async (...args: unknown[]) => {
        failed.push(args);
      }
    ),
    replaceStatic(
      EventEmailDispatcher,
      "dispatchToRecipient",
      async () => {
        throw new Error("smtp unavailable");
      }
    ),
    replaceStatic(
      EventNotificationSocketService,
      "dispatchCreatedToRecipient",
      async () => {
        socketCalled = true;
      }
    ),
  ];

  try {
    await assert.rejects(
      NotificationDispatcherService.dispatch(
        dto,
        event
      ),
      /delivery attempt\(s\) failed/
    );

    assert.equal(socketCalled, true);
    assert.deepEqual(sent, ["delivery-socket"]);
    assert.equal(failed.length, 1);
    assert.equal(failed[0][0], "delivery-email");
    assert.equal(failed[0][1], 1);
  } finally {
    for (const restore of restores) {
      restore();
    }
  }
});

test("email dispatcher resolves active recipients and project context safely", async () => {
  const dto = buildEventDto({
    metadata: {
      projectId: PROJECT_ID,
      projectTitle: "Example <project>",
    },
  });

  const sent: unknown[][] = [];

  const restoreUsers = replaceStatic(
    prisma.user,
    "findMany",
    async () => [
      {
        email: "professional@example.com",
        profile: { firstName: "Grace" },
      },
      {
        email: "",
        profile: { firstName: "Ignored" },
      },
    ] as never
  );
  const restoreProject = replaceStatic(
    prisma.project,
    "findUnique",
    async () => ({
      title: "Example <project>",
      workspace: { name: "Example workspace" },
    }) as never
  );
  const restoreSend = replaceStatic(
    EventEmailService,
    "sendProjectActivatedEmail",
    async (...args: unknown[]) => {
      sent.push(args);
    }
  );

  try {
    await EventEmailDispatcher.dispatch(dto, EVENT_ID);

    assert.equal(sent.length, 1);
    assert.equal(sent[0]?.[0], "professional@example.com");
    assert.equal(sent[0]?.[1], "Grace");
    assert.equal(sent[0]?.[2], "Example &lt;project&gt;");
    assert.equal(sent[0]?.[3], "Example workspace");
  } finally {
    restoreUsers();
    restoreProject();
    restoreSend();
  }
});

test("mark-read is recipient scoped and socket count follows event audience", async () => {
  let markArgs: unknown[] | null = null;
  let countedPerspective: unknown = null;
  let socketPayload: unknown = null;
  let socketUserId: unknown = null;

  const restoreFind = replaceStatic(
    EventRepository,
    "findRecipient",
    async () =>
      ({
        eventId: EVENT_ID,
        userId: PROFESSIONAL_ID,
        readAt: null,
        event: {
          audience: EventAudience.PROFESSIONAL,
        },
      }) as never
  );
  const restoreMark = replaceStatic(
    EventRepository,
    "markRead",
    async (...args: unknown[]) => {
      markArgs = args;
      return 1;
    }
  );
  const restoreCount = replaceStatic(
    EventRepository,
    "countUnread",
    async (_userId: string, perspective: unknown) => {
      countedPerspective = perspective;
      return 7;
    }
  );
  const restoreSocket = replaceStatic(
    EventNotificationSocketService,
    "dispatchRead",
    (userId: string, payload: unknown) => {
      socketUserId = userId;
      socketPayload = payload;
    }
  );

  try {
    const response =
      await EventService.markEventRead(
        PROFESSIONAL_ID,
        EVENT_ID
      );

    assert.deepEqual(markArgs, [
      PROFESSIONAL_ID,
      EVENT_ID,
      response.readAt,
    ]);
    assert.equal(countedPerspective, "professional");
    assert.equal(socketUserId, PROFESSIONAL_ID);
    assert.deepEqual(socketPayload, {
      eventId: EVENT_ID,
      readAt: response.readAt.toISOString(),
      count: 7,
    });
  } finally {
    restoreFind();
    restoreMark();
    restoreCount();
    restoreSocket();
  }
});

test("mark-all-read updates only the requested dashboard audience", async () => {
  let markedPerspective: unknown = null;
  let socketPayload: unknown = null;

  const restoreMark = replaceStatic(
    EventRepository,
    "markAllRead",
    async (
      _userId: string,
      perspective: unknown,
      _readAt: Date
    ) => {
      markedPerspective = perspective;
      return 3;
    }
  );
  const restoreCount = replaceStatic(
    EventRepository,
    "countUnread",
    async () => 0
  );
  const restoreSocket = replaceStatic(
    EventNotificationSocketService,
    "dispatchRead",
    (_userId: string, payload: unknown) => {
      socketPayload = payload;
    }
  );

  try {
    const response =
      await EventService.markAllRead(
        CLIENT_ID,
        "client"
      );

    assert.deepEqual(response, { count: 3 });
    assert.equal(markedPerspective, "client");
    assert.deepEqual(socketPayload, {
      eventId: "",
      readAt:
        (socketPayload as { readAt: string }).readAt,
      count: 0,
    });
    assert.match(
      (socketPayload as { readAt: string }).readAt,
      /^\d{4}-\d{2}-\d{2}T/
    );
  } finally {
    restoreMark();
    restoreCount();
    restoreSocket();
  }
});

test("processor rejects unknown job types instead of acknowledging them", async () => {
  await assert.rejects(
    EventProcessor.process({
      type: "NOT_A_NOTIFICATION_JOB_TYPE",
      payload: {},
    } as NotificationJob),
    /Unsupported notification job type/
  );
});
