import {
  ExecutionAuditAction,
  type SubmissionTiming,
} from "../../../generated/prisma/enums.js";

import { MilestoneDeadlineUtil } from "./milestone-deadline.util.js";

/**
 * Pure helpers for milestone extensions. Business rules stay backend-owned:
 * allocatedDays is never changed, extensionDays accumulates, and every
 * extension is a separate immutable record.
 */

export function buildMilestoneExtensionUpdate(
  daysAdded: number,
  userId: string
) {
  return {
    extensionDays: {
      increment: daysAdded,
    },
    updatedBy: {
      connect: {
        id: userId,
      },
    },
  };
}

export function buildExtensionAuditPayload(
  projectId: string,
  userId: string,
  milestoneId: string,
  daysAdded: number,
  totalExtensionDays: number,
  reason: string
) {
  return {
    project: {
      connect: {
        id: projectId,
      },
    },
    actor: {
      connect: {
        id: userId,
      },
    },
    milestone: {
      connect: {
        id: milestoneId,
      },
    },
    action: ExecutionAuditAction.EXTENSION_GRANTED,
    metadata: {
      daysAdded,
      totalExtensionDays,
      reason: reason.trim(),
    },
  };
}

export function normalizeExtensionReason(reason: unknown): string {
  if (typeof reason !== "string") {
    throw new TypeError("Extension reason must be a string.");
  }

  return reason.trim();
}

export function isMilestoneInProject(
  milestoneProjectId: string,
  projectId: string
): boolean {
  return milestoneProjectId === projectId;
}

export function collectExtensionCacheKeys(
  projectId: string,
  milestoneId: string
): string[] {
  return [
    `project:${projectId}:execution-plan`,
    `milestone:${milestoneId}`,
  ];
}

export function buildEffectiveDeadlineInfo(
  startedAt: Date | null,
  allocatedDays: number,
  extensionDays: number
): {
  effectiveTotalDays: number;
  effectiveDeadline: Date | null;
} {
  return {
    effectiveTotalDays: allocatedDays + extensionDays,
    effectiveDeadline: startedAt
      ? MilestoneDeadlineUtil.calculateDeadline(
          startedAt,
          allocatedDays,
          extensionDays
        )
      : null,
  };
}

export function determineSubmissionTiming(
  submittedAt: Date,
  startedAt: Date,
  allocatedDays: number,
  extensionDays: number
): SubmissionTiming {
  return MilestoneDeadlineUtil.isLate(
    submittedAt,
    startedAt,
    allocatedDays,
    extensionDays
  )
    ? "LATE"
    : "ON_TIME";
}
