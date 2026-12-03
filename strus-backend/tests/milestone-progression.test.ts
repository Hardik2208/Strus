import assert from "node:assert/strict";
import test from "node:test";

import { MilestoneStatus, WorkspaceRole } from "../src/generated/prisma/enums.js";
import {
  buildExecutionViewerScope,
  buildCompletedMilestoneUpdate,
  buildFirstMilestonesWhere,
  buildIncompleteMilestonesWhere,
  buildNextMilestoneWhere,
  buildStartedFirstMilestonesWhere,
  buildStartedMilestoneUpdate,
  buildVisibleMilestonesWhere,
  canReadMilestone,
  summarizeMilestoneProgress,
} from "../src/modules/execution/utils/milestone-progression.js";

const startedAt = new Date("2026-11-28T10:00:00.000Z");

const professionalScope = (participantId: string) =>
  buildExecutionViewerScope({
    projectCreatedById: "client_1",
    userId: "professional-a",
    workspaceRole: WorkspaceRole.MEMBER,
    participantId,
  });

test("starting execution activates the first NOT_STARTED milestone for Professional A", () => {
  assert.deepEqual(
    buildFirstMilestonesWhere("project_1"),
    {
      projectId: "project_1",
      order: 1,
      status: MilestoneStatus.NOT_STARTED,
      deletedAt: null,
    }
  );

  assert.deepEqual(
    buildStartedMilestoneUpdate("client_1", startedAt),
    {
      status: MilestoneStatus.IN_PROGRESS,
      startedAt,
      updatedById: "client_1",
    }
  );
});

test("starting execution also activates the first milestone for Professional B", () => {
  const where = buildFirstMilestonesWhere("project_1");

  assert.equal(
    (where as { agreementParticipantId?: string }).agreementParticipantId,
    undefined
  );
});

test("started first-milestone re-read is scoped to the claiming actor and time", () => {
  assert.deepEqual(
    buildStartedFirstMilestonesWhere(
      "project_1",
      "client_1",
      startedAt
    ),
    {
      projectId: "project_1",
      order: 1,
      status: MilestoneStatus.IN_PROGRESS,
      deletedAt: null,
      startedAt,
      updatedById: "client_1",
    }
  );
});

test("completing Professional A's milestone starts only Professional A's next milestone", () => {
  const where = buildNextMilestoneWhere(
    "project_1",
    "participant-a",
    1
  );

  assert.deepEqual(where, {
    projectId: "project_1",
    agreementParticipantId: "participant-a",
    order: 2,
    status: MilestoneStatus.NOT_STARTED,
    deletedAt: null,
  });

  assert.equal(
    canReadMilestone(
      professionalScope("participant-b"),
      "participant-a"
    ),
    false
  );
});

test("Professional B's active milestone is not touched by Professional A's progression", () => {
  const nextForA = buildNextMilestoneWhere(
    "project_1",
    "participant-a",
    1
  );
  const bMilestone = {
    projectId: "project_1",
    agreementParticipantId: "participant-b",
    order: 2,
    status: MilestoneStatus.IN_PROGRESS,
    deletedAt: null,
  };

  assert.notEqual(
    (nextForA as { agreementParticipantId?: string })
      .agreementParticipantId,
    bMilestone.agreementParticipantId
  );
  assert.equal(
    summarizeMilestoneProgress([
      { status: MilestoneStatus.COMPLETED },
      { status: MilestoneStatus.COMPLETED },
      { status: MilestoneStatus.IN_PROGRESS },
    ]).active,
    1
  );
});

test("completing Professional A's final milestone does not complete the project while B is incomplete", () => {
  const summary = summarizeMilestoneProgress([
    { status: MilestoneStatus.COMPLETED },
    { status: MilestoneStatus.COMPLETED },
    { status: MilestoneStatus.IN_PROGRESS },
  ]);

  assert.equal(summary.isComplete, false);
  assert.equal(summary.completed, 2);
  assert.equal(summary.percentage, 67);

  assert.deepEqual(
    buildIncompleteMilestonesWhere("project_1"),
    {
      projectId: "project_1",
      deletedAt: null,
      status: { not: MilestoneStatus.COMPLETED },
    }
  );
});

test("completing every milestone moves the project to COMPLETED", () => {
  const summary = summarizeMilestoneProgress([
    { status: MilestoneStatus.COMPLETED },
    { status: MilestoneStatus.COMPLETED },
    { status: MilestoneStatus.COMPLETED },
  ]);

  assert.equal(summary.isComplete, true);
  assert.equal(summary.percentage, 100);
  assert.deepEqual(
    buildCompletedMilestoneUpdate("client_1", startedAt),
    {
      status: MilestoneStatus.COMPLETED,
      completedAt: startedAt,
      updatedById: "client_1",
    }
  );
});

test("a professional cannot read another professional's restricted milestone data", () => {
  const scope = professionalScope("participant-a");

  assert.equal(
    canReadMilestone(scope, "participant-a"),
    true
  );
  assert.equal(
    canReadMilestone(scope, "participant-b"),
    false
  );
  assert.deepEqual(
    buildVisibleMilestonesWhere("project_1", scope),
    {
      projectId: "project_1",
      deletedAt: null,
      agreementParticipantId: "participant-a",
    }
  );

  const clientScope = buildExecutionViewerScope({
    projectCreatedById: "client_1",
    userId: "client_1",
    workspaceRole: undefined,
    participantId: null,
  });

  assert.equal(
    canReadMilestone(clientScope, "participant-b"),
    true
  );
});

test("progress calculations reflect persisted backend milestone statuses", () => {
  const persistedStatuses = [
    MilestoneStatus.COMPLETED,
    MilestoneStatus.IN_PROGRESS,
    MilestoneStatus.SUBMITTED,
    MilestoneStatus.REVISION_REQUESTED,
    MilestoneStatus.NOT_STARTED,
  ];

  assert.deepEqual(
    summarizeMilestoneProgress(
      persistedStatuses.map((status) => ({ status }))
    ),
    {
      total: 5,
      completed: 1,
      active: 1,
      notStarted: 1,
      percentage: 20,
      isComplete: false,
    }
  );
});

test("recalculating from the same persisted states does not reset progress", () => {
  const persistedStates = [
    { status: MilestoneStatus.COMPLETED },
    { status: MilestoneStatus.COMPLETED },
    { status: MilestoneStatus.IN_PROGRESS },
    { status: MilestoneStatus.NOT_STARTED },
  ];

  const firstRead = summarizeMilestoneProgress(persistedStates);
  const refreshedRead = summarizeMilestoneProgress(persistedStates);

  assert.deepEqual(refreshedRead, firstRead);
  assert.equal(refreshedRead.completed, 2);
  assert.equal(refreshedRead.percentage, 50);
});
