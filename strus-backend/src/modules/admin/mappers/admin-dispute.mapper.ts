import type { Prisma } from "../../../generated/prisma/client.js";

import {
  ADMIN_DISPUTE_DETAIL_SELECT,
  ADMIN_DISPUTE_LIST_SELECT,
} from "../repositories/admin-dispute.repository.js";

type AdminDisputeListRow = Prisma.DisputeGetPayload<{
  select: typeof ADMIN_DISPUTE_LIST_SELECT;
}>;

type AdminDisputeDetailRow = Prisma.DisputeGetPayload<{
  select: typeof ADMIN_DISPUTE_DETAIL_SELECT;
}>;

type UserSummary = AdminDisputeListRow["createdBy"];

function toIso(value: Date | null): string | null {
  return value ? value.toISOString() : null;
}

function toProfile(
  profile: UserSummary["profile"]
) {
  if (!profile) {
    return null;
  }

  const fullName = `${profile.firstName} ${profile.lastName}`.trim();

  return {
    username: profile.username,
    firstName: profile.firstName,
    lastName: profile.lastName,
    fullName: fullName || profile.username,
  };
}

function toUser(user: UserSummary) {
  return {
    id: user.id,
    email: user.email,
    profile: toProfile(user.profile),
  };
}

export class AdminDisputeMapper {
  static toListItem(row: AdminDisputeListRow) {
    return {
      id: row.id,
      milestoneId: row.milestoneId,
      createdById: row.createdById,
      status: row.status,
      origin: row.origin,
      reason: row.reason,
      requestedResolution: row.requestedResolution,
      holdStartedAt: toIso(row.holdStartedAt),
      resolvedAt: toIso(row.resolvedAt),
      closedAt: toIso(row.closedAt),
      negotiationCount: row.negotiationCount,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      createdBy: toUser(row.createdBy),
      milestone: {
        id: row.milestone.id,
        order: row.milestone.order,
        status: row.milestone.status,
        project: {
          id: row.milestone.project.id,
          title: row.milestone.project.title,
          status: row.milestone.project.status,
        },
      },
    };
  }

  static toDetail(row: AdminDisputeDetailRow) {
    const base = AdminDisputeMapper.toListItem(row);

    return {
      ...base,
      milestone: {
        ...base.milestone,
        allocatedDays: row.milestone.allocatedDays,
        extensionDays: row.milestone.extensionDays,
        revisionLimit: row.milestone.revisionLimit,
        revisionCount: row.milestone.revisionCount,
        startedAt: toIso(row.milestone.startedAt),
        submittedAt: toIso(row.milestone.submittedAt),
        completedAt: toIso(row.milestone.completedAt),
        createdAt: row.milestone.createdAt.toISOString(),
        updatedAt: row.milestone.updatedAt.toISOString(),
        project: {
          ...base.milestone.project,
          createdAt: row.milestone.project.createdAt.toISOString(),
        },
        professional: {
          id: row.milestone.agreementParticipant.id,
          role: row.milestone.agreementParticipant.role,
          userId: row.milestone.agreementParticipant.userId,
          user: toUser(
            row.milestone.agreementParticipant.user
          ),
        },
      },
      submissions: row.milestone.submissions.map((submission) => ({
        id: submission.id,
        submissionNumber: submission.submissionNumber,
        content: submission.content,
        status: submission.status,
        timing: submission.timing,
        submittedAt: submission.submittedAt.toISOString(),
        reviewedAt: toIso(submission.reviewedAt),
        submittedBy: toUser(submission.submittedBy),
        attachments: submission.attachments.map((attachment) => ({
          id: attachment.id,
          originalName: attachment.originalName,
          mimeType: attachment.mimeType,
          extension: attachment.extension,
          attachmentType: attachment.attachmentType,
          size: Number(attachment.size),
          uploadedAt: attachment.uploadedAt.toISOString(),
          accessPath: `/admin/disputes/${row.id}/submissions/${submission.id}/attachments/${attachment.id}/url`,
        })),
        revisionRequest: submission.revisionRequest
          ? {
              id: submission.revisionRequest.id,
              revisionNumber:
                submission.revisionRequest.revisionNumber,
              content: submission.revisionRequest.content,
              requestedById:
                submission.revisionRequest.requestedById,
              createdAt:
                submission.revisionRequest.createdAt.toISOString(),
            }
          : null,
      })),
      negotiations: row.milestone.negotiations.map((negotiation) => ({
        id: negotiation.id,
        negotiationNumber: negotiation.negotiationNumber,
        proposedSettlement: negotiation.proposedSettlement,
        proposedPercentage: negotiation.proposedPercentage,
        proposedAmount:
          negotiation.proposedAmount === null
            ? null
            : negotiation.proposedAmount.toString(),
        reason: negotiation.reason,
        status: negotiation.status,
        waitingStatus: negotiation.waitingStatus,
        respondedAt: toIso(negotiation.respondedAt),
        responseDeadline:
          negotiation.responseDeadline.toISOString(),
        createdAt: negotiation.createdAt.toISOString(),
        updatedAt: negotiation.updatedAt.toISOString(),
        initiatedBy: toUser(negotiation.initiatedBy),
      })),
      executionAudits: row.milestone.executionAudits.map((audit) => ({
        id: audit.id,
        action: audit.action,
        metadata: audit.metadata,
        actorId: audit.actorId,
        createdAt: audit.createdAt.toISOString(),
      })),
      result: row.result
        ? {
            id: row.result.id,
            decision: row.result.decision,
            explanation: row.result.explanation,
            resultPublishedAt:
              row.result.resultPublishedAt.toISOString(),
            createdAt: row.result.createdAt.toISOString(),
            actionRequest: row.result.actionRequest
              ? {
                  id: row.result.actionRequest.id,
                  type: row.result.actionRequest.type,
                  status: row.result.actionRequest.status,
                  deadline:
                    row.result.actionRequest.deadline.toISOString(),
                  completedAt: toIso(
                    row.result.actionRequest.completedAt
                  ),
                  createdAt:
                    row.result.actionRequest.createdAt.toISOString(),
                  updatedAt:
                    row.result.actionRequest.updatedAt.toISOString(),
                  participants:
                    row.result.actionRequest.participants.map(
                      (participant) => ({
                        id: participant.id,
                        userId: participant.userId,
                        decision: participant.decision,
                        status: participant.status,
                        respondedAt: toIso(
                          participant.respondedAt
                        ),
                      })
                    ),
                }
              : null,
          }
        : null,
    };
  }
}
