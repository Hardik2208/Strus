import assert from "node:assert/strict";
import test from "node:test";

import {
  AgreementInvitationStatus,
  MilestoneStatus,
  ProjectSetupStage,
  ProjectStatus,
} from "../src/generated/prisma/enums.js";
import {
  hasAcceptedParticipantCoverage,
  isAcceptedAgreementParticipant,
} from "../src/modules/execution/utils/participant-access.js";
import {
  buildMilestoneStateClaimWhere,
  buildSetupStageClaimWhere,
} from "../src/modules/execution/utils/execution-lifecycle.js";
import { buildProjectStatusTransitionWhere } from "../src/modules/project/utils/project-status.js";

test("only accepted agreement participants satisfy backend participant scopes", () => {
  assert.equal(
    isAcceptedAgreementParticipant({
      invitationStatus:
        AgreementInvitationStatus.ACCEPTED,
    }),
    true
  );
  assert.equal(
    isAcceptedAgreementParticipant({
      invitationStatus:
        AgreementInvitationStatus.PENDING,
    }),
    false
  );
  assert.equal(
    isAcceptedAgreementParticipant(null),
    false
  );
});

test("execution plans cover every accepted participant", () => {
  assert.equal(
    hasAcceptedParticipantCoverage(
      ["participant-a", "participant-b"],
      new Set(["participant-a", "participant-b"])
    ),
    true
  );
  assert.equal(
    hasAcceptedParticipantCoverage(
      ["participant-a", "participant-b"],
      new Set(["participant-a"])
    ),
    false
  );
});

test("planning stage claim is limited to the expected DRAFT stage", () => {
  assert.deepEqual(
    buildSetupStageClaimWhere(
      "project_1",
      ProjectSetupStage.PROFESSIONALS_ASSIGNED
    ),
    {
      id: "project_1",
      deletedAt: null,
      status: ProjectStatus.DRAFT,
      setupStage:
        ProjectSetupStage.PROFESSIONALS_ASSIGNED,
    }
  );
});

test("project status transition is limited to the observed source status", () => {
  assert.deepEqual(
    buildProjectStatusTransitionWhere("project_1", [
      ProjectStatus.DRAFT,
    ]),
    {
      id: "project_1",
      deletedAt: null,
      status: {
        in: [ProjectStatus.DRAFT],
      },
    }
  );
});

test("milestone state claim excludes soft-deleted rows", () => {
  assert.deepEqual(
    buildMilestoneStateClaimWhere("milestone_1", [
      MilestoneStatus.IN_PROGRESS,
    ]),
    {
      id: "milestone_1",
      deletedAt: null,
      status: {
        in: [MilestoneStatus.IN_PROGRESS],
      },
    }
  );
});
