import { prisma } from "../../../core/database/prisma.js";

import type { Prisma } from "../../../generated/prisma/client.js";

import {
  ActionDecision,
  ActionParticipantStatus,
  ActionRequestStatus,
  ActionRequestType,
  AgreementInvitationStatus,
  AgreementParticipantRole,
  DevicePlatform,
  DisputeDecision,
  DisputeOrigin,
  DisputeStatus,
  MessageStatus,
  MilestoneStatus,
  NegotiationStatus,
  ProjectStatus,
  SessionStatus,
  SettlementProposal,
  SubmissionStatus,
  SubmissionTiming,
  UserStatus,
  VerificationLevel,
  WorkspaceInvitationStatus,
  WorkspaceType,
} from "../../../generated/prisma/enums.js";

function toAmount(value: Prisma.Decimal | null): string {
  return value ? value.toFixed(2) : "0.00";
}

function toBytes(value: bigint | null): string {
  return value === null ? "0" : value.toString();
}

function toRate(numerator: number, denominator: number): number {
  if (denominator <= 0) {
    return 0;
  }

  return Math.round((numerator / denominator) * 1000) / 10;
}

function lastMonths(count: number): string[] {
  const now = new Date();
  const months: string[] = [];

  for (let index = count - 1; index >= 0; index -= 1) {
    const date = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - index, 1)
    );

    months.push(
      `${date.getUTCFullYear()}-${String(
        date.getUTCMonth() + 1
      ).padStart(2, "0")}`
    );
  }

  return months;
}

function toMonthlyMap(
  rows: Array<{ month: string; count: bigint }>
): Map<string, number> {
  return new Map(
    rows.map((row) => [row.month, Number(row.count)])
  );
}

/**
 * Platform-wide business statistics. Every query is bounded and aggregates
 * in the database; no raw source rows are loaded into memory.
 *
 * Monetary values come from Agreement.budget because the platform does not
 * record payments or transactions. They are contract values, not settled
 * money.
 */
export class AdminStatisticsRepository {
  static async snapshot() {
    const now = new Date();
    const months = lastMonths(12);
    const trendStart = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1)
    );
    const last30Days = new Date(
      now.getTime() - 30 * 24 * 60 * 60 * 1000
    );

    const [
      projectGroups,
      activeProjectValue,
      completedProjectValue,
      totalProjectValue,
      agreementTotals,
      milestoneGroups,
      milestoneTotals,
      extensionTotals,
      revisionCount,
      submissionGroups,
      submissionTimings,
      attachmentTotals,
      disputeGroups,
      disputeOrigins,
      disputeTotals,
      disputeResultCount,
      negotiationGroups,
      actionRequestGroups,
      actionRequestTypeGroups,
      userGroups,
      profileCompletedCount,
      clientGroups,
      professionalGroups,
      workspaceGroups,
      activeSessions,
      invitationGroups,
      messageCount,
      eventCount,
      adminGroups,
      primaryOwners,
      auditTotal,
      auditLast30,
      auditGroups,
      verificationGroups,
      sessionGroups,
      deviceGroups,
      oauthAccountCount,
      workspaceInvitationGroups,
      disputeOutcomeGroups,
      negotiationSettlementGroups,
      actionParticipantStatusGroups,
      actionParticipantDecisionGroups,
      clientReputation,
      professionalReputation,
      projectTrend,
      completedProjectTrend,
      userTrend,
      disputeTrend,
      agreementTrend,
    ] = await Promise.all([
      prisma.project.groupBy({
        by: ["status"],
        where: {
          deletedAt: null,
        },
        _count: {
          _all: true,
        },
      }),
      prisma.agreement.aggregate({
        _sum: {
          budget: true,
        },
        _avg: {
          budget: true,
        },
        where: {
          project: {
            is: {
              status: ProjectStatus.ACTIVE,
              deletedAt: null,
            },
          },
        },
      }),
      prisma.agreement.aggregate({
        _sum: {
          budget: true,
        },
        _avg: {
          budget: true,
        },
        where: {
          project: {
            is: {
              status: ProjectStatus.COMPLETED,
              deletedAt: null,
            },
          },
        },
      }),
      prisma.agreement.aggregate({
        _sum: {
          budget: true,
        },
        where: {
          project: {
            is: {
              status: {
                in: [
                  ProjectStatus.ACTIVE,
                  ProjectStatus.COMPLETED,
                ],
              },
              deletedAt: null,
            },
          },
        },
      }),
      prisma.agreement.aggregate({
        _count: {
          _all: true,
        },
        _sum: {
          budget: true,
        },
        _avg: {
          budget: true,
          expectedDuration: true,
        },
      }),
      prisma.milestone.groupBy({
        by: ["status"],
        where: {
          deletedAt: null,
        },
        _count: {
          _all: true,
        },
      }),
      prisma.milestone.aggregate({
        _count: {
          _all: true,
        },
        _sum: {
          allocatedDays: true,
          revisionCount: true,
        },
        where: {
          deletedAt: null,
        },
      }),
      prisma.milestoneExtension.aggregate({
        _count: {
          _all: true,
        },
        _sum: {
          daysAdded: true,
        },
      }),
      prisma.revisionRequest.count(),
      prisma.milestoneSubmission.groupBy({
        by: ["status"],
        where: {
          deletedAt: null,
        },
        _count: {
          _all: true,
        },
      }),
      prisma.milestoneSubmission.groupBy({
        by: ["timing"],
        where: {
          deletedAt: null,
        },
        _count: {
          _all: true,
        },
      }),
      prisma.submissionAttachment.aggregate({
        _count: {
          _all: true,
        },
        _sum: {
          size: true,
        },
      }),
      prisma.dispute.groupBy({
        by: ["status"],
        _count: {
          _all: true,
        },
      }),
      prisma.dispute.groupBy({
        by: ["origin"],
        _count: {
          _all: true,
        },
      }),
      prisma.dispute.aggregate({
        _count: {
          _all: true,
        },
        _avg: {
          holdDurationSeconds: true,
        },
      }),
      prisma.disputeResult.count(),
      prisma.negotiation.groupBy({
        by: ["status"],
        _count: {
          _all: true,
        },
      }),
      prisma.actionRequest.groupBy({
        by: ["status"],
        _count: {
          _all: true,
        },
      }),
      prisma.actionRequest.groupBy({
        by: ["type"],
        _count: {
          _all: true,
        },
      }),
      prisma.user.groupBy({
        by: ["status"],
        _count: {
          _all: true,
        },
      }),
      prisma.user.count({
        where: {
          profileCompleted: true,
        },
      }),
      prisma.agreementParticipant.groupBy({
        by: ["userId"],
        where: {
          role: AgreementParticipantRole.CLIENT,
        },
      }),
      prisma.agreementParticipant.groupBy({
        by: ["userId"],
        where: {
          role: AgreementParticipantRole.PROFESSIONAL,
        },
      }),
      prisma.workspace.groupBy({
        by: ["workspaceType"],
        _count: {
          _all: true,
        },
      }),
      prisma.session.count({
        where: {
          status: SessionStatus.ACTIVE,
        },
      }),
      prisma.agreementParticipant.groupBy({
        by: ["invitationStatus"],
        _count: {
          _all: true,
        },
      }),
      prisma.message.count({
        where: {
          status: {
            not: MessageStatus.DELETED,
          },
        },
      }),
      prisma.event.count(),
      prisma.platformAdmin.groupBy({
        by: ["status"],
        _count: {
          _all: true,
        },
      }),
      prisma.platformAdmin.count({
        where: {
          isPrimaryOwner: true,
          status: "ACTIVE",
        },
      }),
      prisma.platformAuditLog.count(),
      prisma.platformAuditLog.count({
        where: {
          createdAt: {
            gte: last30Days,
          },
        },
      }),
      prisma.platformAuditLog.groupBy({
        by: ["action"],
        _count: {
          _all: true,
        },
      }),
      prisma.user.groupBy({
        by: ["verificationLevel"],
        _count: {
          _all: true,
        },
      }),
      prisma.session.groupBy({
        by: ["status"],
        _count: {
          _all: true,
        },
      }),
      prisma.device.groupBy({
        by: ["platform"],
        _count: {
          _all: true,
        },
      }),
      prisma.oAuthAccount.count(),
      prisma.workspaceInvitation.groupBy({
        by: ["status"],
        _count: {
          _all: true,
        },
      }),
      prisma.disputeResult.groupBy({
        by: ["decision"],
        _count: {
          _all: true,
        },
      }),
      prisma.negotiation.groupBy({
        by: ["proposedSettlement"],
        _count: {
          _all: true,
        },
      }),
      prisma.actionRequestParticipant.groupBy({
        by: ["status"],
        _count: {
          _all: true,
        },
      }),
      prisma.actionRequestParticipant.groupBy({
        by: ["decision"],
        _count: {
          _all: true,
        },
      }),
      prisma.clientReputation.aggregate({
        _count: {
          _all: true,
        },
        _avg: {
          score: true,
        },
        _sum: {
          totalProjects: true,
          successfulProjects: true,
        },
      }),
      prisma.professionalReputation.aggregate({
        _count: {
          _all: true,
        },
        _avg: {
          score: true,
        },
        _sum: {
          totalProjects: true,
          completedProjects: true,
        },
      }),
      prisma.$queryRaw<
        Array<{ month: string; count: bigint }>
      >`
        SELECT
          TO_CHAR(DATE_TRUNC('month', "created_at"), 'YYYY-MM') AS "month",
          COUNT(*)::bigint AS "count"
        FROM "projects"
        WHERE
          "deleted_at" IS NULL
          AND "created_at" >= ${trendStart}
        GROUP BY 1
        ORDER BY 1
      `,
      prisma.$queryRaw<
        Array<{ month: string; count: bigint }>
      >`
        SELECT
          TO_CHAR(DATE_TRUNC('month', "created_at"), 'YYYY-MM') AS "month",
          COUNT(DISTINCT "projectId")::bigint AS "count"
        FROM "project_audits"
        WHERE
          "action"::text = 'COMPLETED'
          AND "created_at" >= ${trendStart}
        GROUP BY 1
        ORDER BY 1
      `,
      prisma.$queryRaw<
        Array<{ month: string; count: bigint }>
      >`
        SELECT
          TO_CHAR(DATE_TRUNC('month', "created_at"), 'YYYY-MM') AS "month",
          COUNT(*)::bigint AS "count"
        FROM "users"
        WHERE "created_at" >= ${trendStart}
        GROUP BY 1
        ORDER BY 1
      `,
      prisma.$queryRaw<
        Array<{ month: string; count: bigint }>
      >`
        SELECT
          TO_CHAR(DATE_TRUNC('month', "createdAt"), 'YYYY-MM') AS "month",
          COUNT(*)::bigint AS "count"
        FROM "Dispute"
        WHERE "createdAt" >= ${trendStart}
        GROUP BY 1
        ORDER BY 1
      `,
      prisma.$queryRaw<
        Array<{ month: string; count: bigint }>
      >`
        SELECT
          TO_CHAR(DATE_TRUNC('month', "created_at"), 'YYYY-MM') AS "month",
          COUNT(*)::bigint AS "count"
        FROM "agreements"
        WHERE "created_at" >= ${trendStart}
        GROUP BY 1
        ORDER BY 1
      `,
    ]);

    const projectCounts = {
      total: 0,
      active: 0,
      completed: 0,
      draft: 0,
      cancelled: 0,
      terminated: 0,
    };

    for (const row of projectGroups) {
      projectCounts.total += row._count._all;

      if (row.status === ProjectStatus.ACTIVE) {
        projectCounts.active = row._count._all;
      } else if (row.status === ProjectStatus.COMPLETED) {
        projectCounts.completed = row._count._all;
      } else if (row.status === ProjectStatus.DRAFT) {
        projectCounts.draft = row._count._all;
      } else if (row.status === ProjectStatus.CANCELLED) {
        projectCounts.cancelled = row._count._all;
      } else if (
        row.status === ProjectStatus.MUTUALLY_TERMINATED ||
        row.status === ProjectStatus.DISPUTE_TERMINATED
      ) {
        projectCounts.terminated += row._count._all;
      }
    }

    const milestoneCounts = {
      total: 0,
      notStarted: 0,
      inProgress: 0,
      submitted: 0,
      revisionRequested: 0,
      revisionLimitReached: 0,
      negotiation: 0,
      underDispute: 0,
      completed: 0,
    };

    for (const row of milestoneGroups) {
      milestoneCounts.total += row._count._all;

      if (row.status === MilestoneStatus.NOT_STARTED) {
        milestoneCounts.notStarted = row._count._all;
      } else if (row.status === MilestoneStatus.IN_PROGRESS) {
        milestoneCounts.inProgress = row._count._all;
      } else if (row.status === MilestoneStatus.SUBMITTED) {
        milestoneCounts.submitted = row._count._all;
      } else if (
        row.status === MilestoneStatus.REVISION_REQUESTED
      ) {
        milestoneCounts.revisionRequested = row._count._all;
      } else if (
        row.status === MilestoneStatus.REVISION_LIMIT_REACHED
      ) {
        milestoneCounts.revisionLimitReached =
          row._count._all;
      } else if (row.status === MilestoneStatus.NEGOTIATION) {
        milestoneCounts.negotiation = row._count._all;
      } else if (row.status === MilestoneStatus.UNDER_DISPUTE) {
        milestoneCounts.underDispute = row._count._all;
      } else if (row.status === MilestoneStatus.COMPLETED) {
        milestoneCounts.completed = row._count._all;
      }
    }

    const submissionCounts = {
      total: 0,
      submitted: 0,
      underReview: 0,
      approved: 0,
      revisionRequested: 0,
      rejected: 0,
      onTime: 0,
      late: 0,
    };

    for (const row of submissionGroups) {
      submissionCounts.total += row._count._all;

      if (row.status === SubmissionStatus.SUBMITTED) {
        submissionCounts.submitted = row._count._all;
      } else if (row.status === SubmissionStatus.UNDER_REVIEW) {
        submissionCounts.underReview = row._count._all;
      } else if (row.status === SubmissionStatus.APPROVED) {
        submissionCounts.approved = row._count._all;
      } else if (
        row.status === SubmissionStatus.REVISION_REQUESTED
      ) {
        submissionCounts.revisionRequested = row._count._all;
      } else if (row.status === SubmissionStatus.REJECTED) {
        submissionCounts.rejected = row._count._all;
      }
    }

    for (const row of submissionTimings) {
      if (row.timing === SubmissionTiming.ON_TIME) {
        submissionCounts.onTime = row._count._all;
      } else if (row.timing === SubmissionTiming.LATE) {
        submissionCounts.late = row._count._all;
      }
    }

    const disputeCounts = {
      total: disputeTotals._count._all,
      open: 0,
      underReview: 0,
      resolutionProposed: 0,
      closed: 0,
      preSubmission: 0,
      postSubmission: 0,
      resolved: disputeResultCount,
      averageHoldHours: Math.round(
        ((disputeTotals._avg.holdDurationSeconds ?? 0) / 3600) *
          10
      ) / 10,
    };

    for (const row of disputeGroups) {
      if (row.status === DisputeStatus.OPEN) {
        disputeCounts.open = row._count._all;
      } else if (row.status === DisputeStatus.UNDER_REVIEW) {
        disputeCounts.underReview = row._count._all;
      } else if (
        row.status === DisputeStatus.RESOLUTION_PROPOSED
      ) {
        disputeCounts.resolutionProposed = row._count._all;
      } else if (row.status === DisputeStatus.CLOSED) {
        disputeCounts.closed = row._count._all;
      }
    }

    for (const row of disputeOrigins) {
      if (row.origin === DisputeOrigin.PRE_SUBMISSION) {
        disputeCounts.preSubmission = row._count._all;
      } else if (row.origin === DisputeOrigin.POST_SUBMISSION) {
        disputeCounts.postSubmission = row._count._all;
      }
    }

    const negotiationCounts = {
      total: 0,
      pending: 0,
      accepted: 0,
      declined: 0,
      expired: 0,
    };

    for (const row of negotiationGroups) {
      negotiationCounts.total += row._count._all;

      if (row.status === NegotiationStatus.PENDING) {
        negotiationCounts.pending = row._count._all;
      } else if (row.status === NegotiationStatus.ACCEPTED) {
        negotiationCounts.accepted = row._count._all;
      } else if (row.status === NegotiationStatus.DECLINED) {
        negotiationCounts.declined = row._count._all;
      } else if (row.status === NegotiationStatus.EXPIRED) {
        negotiationCounts.expired = row._count._all;
      }
    }

    const actionRequestCounts = {
      total: 0,
      pending: 0,
      completed: 0,
      expired: 0,
      cancelled: 0,
      negotiationContinuation: 0,
      disputeContinuation: 0,
    };

    for (const row of actionRequestGroups) {
      actionRequestCounts.total += row._count._all;

      if (row.status === ActionRequestStatus.PENDING) {
        actionRequestCounts.pending = row._count._all;
      } else if (row.status === ActionRequestStatus.COMPLETED) {
        actionRequestCounts.completed = row._count._all;
      } else if (row.status === ActionRequestStatus.EXPIRED) {
        actionRequestCounts.expired = row._count._all;
      } else if (row.status === ActionRequestStatus.CANCELLED) {
        actionRequestCounts.cancelled = row._count._all;
      }
    }

    for (const row of actionRequestTypeGroups) {
      if (row.type === ActionRequestType.NEGOTIATION_CONTINUATION) {
        actionRequestCounts.negotiationContinuation =
          row._count._all;
      } else if (
        row.type === ActionRequestType.DISPUTE_CONTINUATION
      ) {
        actionRequestCounts.disputeContinuation =
          row._count._all;
      }
    }

    const userCounts = {
      total: 0,
      active: 0,
      suspended: 0,
      deleted: 0,
      profileCompleted: profileCompletedCount,
    };

    for (const row of userGroups) {
      userCounts.total += row._count._all;

      if (row.status === UserStatus.ACTIVE) {
        userCounts.active = row._count._all;
      } else if (row.status === UserStatus.SUSPENDED) {
        userCounts.suspended = row._count._all;
      } else if (row.status === UserStatus.DELETED) {
        userCounts.deleted = row._count._all;
      }
    }

    const workspaceCounts = {
      total: 0,
      personal: 0,
      team: 0,
    };

    for (const row of workspaceGroups) {
      workspaceCounts.total += row._count._all;

      if (row.workspaceType === WorkspaceType.PERSONAL) {
        workspaceCounts.personal = row._count._all;
      } else if (row.workspaceType === WorkspaceType.TEAM) {
        workspaceCounts.team = row._count._all;
      }
    }

    const invitationCounts = {
      total: 0,
      pending: 0,
      accepted: 0,
      declined: 0,
      withdrawn: 0,
    };

    for (const row of invitationGroups) {
      invitationCounts.total += row._count._all;

      if (
        row.invitationStatus ===
        AgreementInvitationStatus.PENDING
      ) {
        invitationCounts.pending = row._count._all;
      } else if (
        row.invitationStatus ===
        AgreementInvitationStatus.ACCEPTED
      ) {
        invitationCounts.accepted = row._count._all;
      } else if (
        row.invitationStatus ===
        AgreementInvitationStatus.DECLINED
      ) {
        invitationCounts.declined = row._count._all;
      } else if (
        row.invitationStatus ===
        AgreementInvitationStatus.WITHDRAWN
      ) {
        invitationCounts.withdrawn = row._count._all;
      }
    }

    const administratorCounts = {
      total: 0,
      active: 0,
      suspended: 0,
      revoked: 0,
      primaryOwners,
    };

    for (const row of adminGroups) {
      administratorCounts.total += row._count._all;

      if (row.status === "ACTIVE") {
        administratorCounts.active = row._count._all;
      } else if (row.status === "SUSPENDED") {
        administratorCounts.suspended = row._count._all;
      } else if (row.status === "REVOKED") {
        administratorCounts.revoked = row._count._all;
      }
    }

    const auditByAction = auditGroups
      .map((row) => ({
        action: row.action,
        count: row._count._all,
      }))
      .sort((left, right) => right.count - left.count);

    const verificationCounts = {
      email: 0,
      phone: 0,
      kyc: 0,
    };

    for (const row of verificationGroups) {
      if (row.verificationLevel === VerificationLevel.EMAIL) {
        verificationCounts.email = row._count._all;
      } else if (
        row.verificationLevel === VerificationLevel.PHONE
      ) {
        verificationCounts.phone = row._count._all;
      } else if (
        row.verificationLevel === VerificationLevel.KYC
      ) {
        verificationCounts.kyc = row._count._all;
      }
    }

    const sessionCounts = {
      total: 0,
      active: 0,
      revoked: 0,
      expired: 0,
    };

    for (const row of sessionGroups) {
      sessionCounts.total += row._count._all;

      if (row.status === SessionStatus.ACTIVE) {
        sessionCounts.active = row._count._all;
      } else if (row.status === SessionStatus.REVOKED) {
        sessionCounts.revoked = row._count._all;
      } else if (row.status === SessionStatus.EXPIRED) {
        sessionCounts.expired = row._count._all;
      }
    }

    const deviceCounts = {
      total: 0,
      web: 0,
      windows: 0,
      macos: 0,
      linux: 0,
      ios: 0,
      android: 0,
    };

    for (const row of deviceGroups) {
      deviceCounts.total += row._count._all;

      if (row.platform === DevicePlatform.WEB) {
        deviceCounts.web = row._count._all;
      } else if (row.platform === DevicePlatform.WINDOWS) {
        deviceCounts.windows = row._count._all;
      } else if (row.platform === DevicePlatform.MACOS) {
        deviceCounts.macos = row._count._all;
      } else if (row.platform === DevicePlatform.LINUX) {
        deviceCounts.linux = row._count._all;
      } else if (row.platform === DevicePlatform.IOS) {
        deviceCounts.ios = row._count._all;
      } else if (row.platform === DevicePlatform.ANDROID) {
        deviceCounts.android = row._count._all;
      }
    }

    const workspaceInvitationCounts = {
      total: 0,
      pending: 0,
      accepted: 0,
      declined: 0,
      expired: 0,
    };

    for (const row of workspaceInvitationGroups) {
      workspaceInvitationCounts.total += row._count._all;

      if (
        row.status === WorkspaceInvitationStatus.PENDING
      ) {
        workspaceInvitationCounts.pending = row._count._all;
      } else if (
        row.status === WorkspaceInvitationStatus.ACCEPTED
      ) {
        workspaceInvitationCounts.accepted = row._count._all;
      } else if (
        row.status === WorkspaceInvitationStatus.DECLINED
      ) {
        workspaceInvitationCounts.declined = row._count._all;
      } else if (
        row.status === WorkspaceInvitationStatus.EXPIRED
      ) {
        workspaceInvitationCounts.expired = row._count._all;
      }
    }

    const disputeOutcomes = {
      fullPayment: 0,
      partialPayment: 0,
      noPayment: 0,
    };

    for (const row of disputeOutcomeGroups) {
      if (row.decision === DisputeDecision.FULL_PAYMENT) {
        disputeOutcomes.fullPayment = row._count._all;
      } else if (
        row.decision === DisputeDecision.PARTIAL_PAYMENT
      ) {
        disputeOutcomes.partialPayment = row._count._all;
      } else if (
        row.decision === DisputeDecision.NO_PAYMENT
      ) {
        disputeOutcomes.noPayment = row._count._all;
      }
    }

    const negotiationSettlements = {
      fullPayment: 0,
      partialPayment: 0,
      noPayment: 0,
    };

    for (const row of negotiationSettlementGroups) {
      if (
        row.proposedSettlement ===
        SettlementProposal.FULL_PAYMENT
      ) {
        negotiationSettlements.fullPayment = row._count._all;
      } else if (
        row.proposedSettlement ===
        SettlementProposal.PARTIAL_PAYMENT
      ) {
        negotiationSettlements.partialPayment =
          row._count._all;
      } else if (
        row.proposedSettlement ===
        SettlementProposal.NO_PAYMENT
      ) {
        negotiationSettlements.noPayment = row._count._all;
      }
    }

    const actionParticipantCounts = {
      total: 0,
      pending: 0,
      responded: 0,
      expired: 0,
      continue: 0,
      terminate: 0,
    };

    for (const row of actionParticipantStatusGroups) {
      actionParticipantCounts.total += row._count._all;

      if (row.status === ActionParticipantStatus.PENDING) {
        actionParticipantCounts.pending = row._count._all;
      } else if (
        row.status === ActionParticipantStatus.RESPONDED
      ) {
        actionParticipantCounts.responded = row._count._all;
      } else if (
        row.status === ActionParticipantStatus.EXPIRED
      ) {
        actionParticipantCounts.expired = row._count._all;
      }
    }

    for (const row of actionParticipantDecisionGroups) {
      if (row.decision === ActionDecision.CONTINUE) {
        actionParticipantCounts.continue = row._count._all;
      } else if (
        row.decision === ActionDecision.TERMINATE
      ) {
        actionParticipantCounts.terminate = row._count._all;
      }
    }

    const toReputation = (input: {
      profiles: number;
      averageScore: Prisma.Decimal | null;
      totalProjects: number;
      successfulProjects: number;
    }) => ({
      profiles: input.profiles,
      averageScore: toAmount(input.averageScore),
      totalProjects: input.totalProjects,
      successfulProjects: input.successfulProjects,
      successRate: toRate(
        input.successfulProjects,
        input.totalProjects
      ),
    });

    const projectTrendMap = toMonthlyMap(projectTrend);
    const completedProjectTrendMap =
      toMonthlyMap(completedProjectTrend);
    const userTrendMap = toMonthlyMap(userTrend);
    const disputeTrendMap = toMonthlyMap(disputeTrend);
    const agreementTrendMap = toMonthlyMap(agreementTrend);

    return {
      projects: {
        counts: projectCounts,
        value: {
          active: toAmount(activeProjectValue._sum.budget),
          completed: toAmount(
            completedProjectValue._sum.budget
          ),
          total: toAmount(totalProjectValue._sum.budget),
          averageActive: toAmount(
            activeProjectValue._avg.budget
          ),
          averageCompleted: toAmount(
            completedProjectValue._avg.budget
          ),
        },
        completionRate: toRate(
          projectCounts.completed,
          projectCounts.active + projectCounts.completed
        ),
      },
      milestones: {
        counts: milestoneCounts,
        completionRate: toRate(
          milestoneCounts.completed,
          milestoneCounts.total
        ),
        allocatedDays: milestoneTotals._sum.allocatedDays ?? 0,
        revisionCount: milestoneTotals._sum.revisionCount ?? 0,
        averagePerProject:
          projectCounts.total > 0
            ? Math.round(
                (milestoneCounts.total / projectCounts.total) *
                  10
              ) / 10
            : 0,
        extensions: {
          total: extensionTotals._count._all,
          daysAdded: extensionTotals._sum.daysAdded ?? 0,
        },
        revisions: revisionCount,
        submissions: submissionCounts,
        attachments: {
          count: attachmentTotals._count._all,
          totalBytes: toBytes(attachmentTotals._sum.size),
        },
      },
      disputes: {
        ...disputeCounts,
        openRate: toRate(
          disputeCounts.open + disputeCounts.underReview,
          disputeCounts.total
        ),
        outcomes: disputeOutcomes,
        negotiations: {
          ...negotiationCounts,
          settlements: negotiationSettlements,
        },
      },
      actionRequests: {
        ...actionRequestCounts,
        participants: actionParticipantCounts,
      },
      agreements: {
        total: agreementTotals._count._all,
        totalBudget: toAmount(agreementTotals._sum.budget),
        averageBudget: toAmount(agreementTotals._avg.budget),
        averageExpectedDurationDays:
          Math.round(
            (agreementTotals._avg.expectedDuration ?? 0) * 10
          ) / 10,
        invitations: invitationCounts,
      },
      collaboration: {
        messages: messageCount,
        events: eventCount,
      },
      people: {
        users: {
          ...userCounts,
          verification: verificationCounts,
        },
        clients: clientGroups.length,
        professionals: professionalGroups.length,
        workspaces: workspaceCounts,
        activeSessions,
        sessions: sessionCounts,
        devices: deviceCounts,
        oauthAccounts: oauthAccountCount,
        workspaceInvitations: workspaceInvitationCounts,
        reputation: {
          clients: toReputation({
            profiles: clientReputation._count._all,
            averageScore: clientReputation._avg.score,
            totalProjects:
              clientReputation._sum.totalProjects ?? 0,
            successfulProjects:
              clientReputation._sum.successfulProjects ?? 0,
          }),
          professionals: toReputation({
            profiles: professionalReputation._count._all,
            averageScore:
              professionalReputation._avg.score,
            totalProjects:
              professionalReputation._sum.totalProjects ?? 0,
            successfulProjects:
              professionalReputation._sum
                .completedProjects ?? 0,
          }),
        },
      },
      administrators: administratorCounts,
      audit: {
        total: auditTotal,
        last30Days: auditLast30,
        byAction: auditByAction,
      },
      trends: months.map((month) => ({
        month,
        projectsCreated: projectTrendMap.get(month) ?? 0,
        projectsCompleted:
          completedProjectTrendMap.get(month) ?? 0,
        usersCreated: userTrendMap.get(month) ?? 0,
        disputesCreated: disputeTrendMap.get(month) ?? 0,
        agreementsCreated: agreementTrendMap.get(month) ?? 0,
      })),
    };
  }
}
