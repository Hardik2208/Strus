/**
 * Focused static/unit regressions for invitation integrity, guarded deletes,
 * and bounded scans. No database, Redis, or network access is required.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  isPrismaUniqueConstraintError,
  PRISMA_UNIQUE_CONSTRAINT_ERROR,
} from "../src/core/errors/prisma-error.js";
import { ErrorCode } from "../src/core/errors/ErrorCodes.js";

const source = (relativePath: string) =>
  readFileSync(
    new URL(`../${relativePath}`, import.meta.url),
    "utf8"
  );

test("P2002 guard maps only Prisma unique constraint errors", () => {
  assert.equal(
    PRISMA_UNIQUE_CONSTRAINT_ERROR,
    "P2002"
  );

  assert.equal(
    isPrismaUniqueConstraintError({ code: "P2002" }),
    true
  );
  assert.equal(
    isPrismaUniqueConstraintError({
      code: "P2002",
      meta: { target: ["agreementId", "userId"] },
    }),
    true
  );
  assert.equal(
    isPrismaUniqueConstraintError({ code: "P2025" }),
    false
  );
  assert.equal(
    isPrismaUniqueConstraintError("P2002"),
    false
  );
  assert.equal(
    isPrismaUniqueConstraintError(null),
    false
  );
  assert.equal(
    isPrismaUniqueConstraintError(undefined),
    false
  );
});

test("partial unique migration documents both pending invitation constraints", () => {
  const migration = source(
    "prisma/migrations/20261128221500_add_invitation_integrity_and_scan_indexes/migration.sql"
  );

  assert.ok(
    migration.includes(
      'CREATE UNIQUE INDEX "agreement_participant_pending_invitation_unique" ON "agreement_participants"("agreementId", "userId") WHERE ("invitation_status" = \'PENDING\')'
    )
  );
  assert.ok(
    migration.includes(
      'CREATE UNIQUE INDEX "workspace_invitation_pending_unique" ON "workspace_invitations"("workspace_id", "invited_user_id") WHERE ("status" = \'PENDING\')'
    )
  );

  const schema = source("prisma/schema.prisma");
  assert.ok(
    schema.includes('previewFeatures = ["partialIndexes"]')
  );
  assert.ok(
    schema.includes(
      '@@unique([agreementId, userId], map: "agreement_participant_pending_invitation_unique", where: { invitationStatus: "PENDING" })'
    )
  );
  assert.ok(
    schema.includes(
      '@@unique([workspaceId, invitedUserId], map: "workspace_invitation_pending_unique", where: { status: "PENDING" })'
    )
  );
});

test("invitation duplicate checks run inside the caller transaction", () => {
  const agreementRepository = source(
    "src/modules/agreement/repositories/agreement-participant.repository.ts"
  );
  const agreementService = source(
    "src/modules/agreement/services/agreement-participant.service.ts"
  );

  for (const method of [
    "findPendingInvitation",
    "findAcceptedProfessional",
    "findLatestInvitation",
  ]) {
    assert.ok(
      agreementRepository.includes(
        `static async ${method}(`
      ),
      `${method} must exist`
    );
  }

  assert.ok(
    agreementRepository.includes(
      "const db = tx ?? prisma;"
    )
  );
  assert.ok(
    agreementService.includes(
      "dto.userId,\n      tx\n    );"
    )
  );
  assert.ok(
    agreementService.includes(
      "isPrismaUniqueConstraintError(error)"
    )
  );
  assert.equal(
    ErrorCode.INVITATION_ALREADY_EXISTS,
    "INVITATION_ALREADY_EXISTS"
  );

  const workspaceRepository = source(
    "src/modules/workspace/repositories/workspace.repository.ts"
  );
  const workspaceService = source(
    "src/modules/workspace/services/workspace.service.ts"
  );

  assert.ok(
    workspaceRepository.includes(
      "static async findPendingInvitation("
    )
  );
  assert.ok(
    workspaceService.includes(
      "user.id,\n  tx\n);"
    )
  );
  assert.ok(
    workspaceService.includes(
      "isPrismaUniqueConstraintError(error)"
    )
  );
});

test("participant removal blocks on milestone rows including soft-deleted ones", () => {
  const repository = source(
    "src/modules/agreement/repositories/agreement-participant.repository.ts"
  );
  const service = source(
    "src/modules/agreement/services/agreement-participant.service.ts"
  );

  assert.ok(
    repository.includes(
      "countMilestonesByParticipant("
    )
  );
  assert.ok(
    repository.includes(
      "return db.milestone.count({"
    )
  );
  // The guard deliberately has no deletedAt filter.
  assert.ok(
    !repository.includes(
      "agreementParticipantId,\n        deletedAt"
    )
  );

  assert.ok(
    service.includes(
      "milestoneCount > 0"
    )
  );
  assert.ok(
    service.includes(
      ErrorCode.PARTICIPANT_HAS_MILESTONES
    )
  );
  assert.ok(
    service.includes(
      "Reassign or delete those milestones first."
    )
  );
});

test("workspace deletion preflights dependent projects in the transaction", () => {
  const repository = source(
    "src/modules/workspace/repositories/workspace.repository.ts"
  );
  const service = source(
    "src/modules/workspace/services/workspace.service.ts"
  );

  assert.ok(
    repository.includes(
      "findDeletionDependencies("
    )
  );
  assert.ok(
    repository.includes(
      "tx.project.count({"
    )
  );
  assert.ok(
    repository.includes("take: limit")
  );

  assert.ok(
    service.includes(
      "dependencies.count > 0"
    )
  );
  assert.ok(
    service.includes(
      ErrorCode.WORKSPACE_HAS_DEPENDENCIES
    )
  );
  assert.ok(
    service.includes("projectCount: dependencies.count")
  );
  assert.ok(
    service.includes("truncated:")
  );
});

test("expiry and dashboard scans are bounded", () => {
  const scheduler = source(
    "src/modules/execution/jobs/execution.scheduler.ts"
  );
  const negotiationJob = source(
    "src/modules/execution/jobs/negotiation-expiration.job.ts"
  );
  const negotiationRepository = source(
    "src/modules/negotiation/repositories/negotiation.repository.ts"
  );
  const actionRequestRepository = source(
    "src/modules/action-request/repositories/action-request.repository.ts"
  );
  const clientDashboard = source(
    "src/modules/dashboard/repositories/client-dashboard.repository.ts"
  );
  const professionalDashboard = source(
    "src/modules/dashboard/repositories/professional-dashboard.repository.ts"
  );

  assert.ok(scheduler.includes("const batchSize = 100"));
  assert.ok(scheduler.includes("const maxBatches = 100"));
  assert.ok(
    scheduler.includes(
      "ActionRequestRepository.findExpired("
    )
  );

  assert.ok(negotiationJob.includes("const batchSize = 100"));
  assert.ok(
    negotiationJob.includes("const maxBatches = 100")
  );
  assert.ok(
    negotiationRepository.includes(
      "static async findExpiredNegotiations("
    )
  );
  assert.ok(
    negotiationRepository.includes("take,")
  );
  assert.ok(
    actionRequestRepository.includes("take,")
  );

  assert.ok(
    clientDashboard.includes(
      "const DASHBOARD_SCAN_LIMIT = 100"
    )
  );
  assert.equal(
    clientDashboard.match(
      /take: DASHBOARD_SCAN_LIMIT/g
    )?.length,
    3
  );

  assert.ok(
    professionalDashboard.includes(
      "const DASHBOARD_SCAN_LIMIT = 100"
    )
  );
  assert.equal(
    professionalDashboard.match(
      /take: DASHBOARD_SCAN_LIMIT/g
    )?.length,
    3
  );
});
