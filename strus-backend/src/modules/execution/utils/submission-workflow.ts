import {
  MilestoneStatus,
  SubmissionStatus,
} from "../../../generated/prisma/enums.js";

export const SUBMISSION_MAX_ATTACHMENTS = 10;
export const SUBMISSION_MAX_TOTAL_UPLOAD_BYTES =
  300 * 1024 * 1024;
export const SUBMISSION_MAX_CONTENT_LENGTH = 10000;
export const SUBMISSION_AUTHENTICATED_FOLDER =
  "strus/submissions/authenticated";

export const SUBMISSION_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/svg+xml",
  "video/mp4",
  "video/quicktime",
  "video/webm",
  "video/x-msvideo",
  "video/x-matroska",
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "text/plain",
  "text/csv",
  "application/json",
  "text/markdown",
  "application/zip",
  "application/x-zip-compressed",
  "application/x-rar-compressed",
  "application/vnd.rar",
  "application/x-7z-compressed",
  "application/octet-stream",
]);

export const isAllowedSubmissionMimeType = (
  mimeType: string
): boolean => SUBMISSION_MIME_TYPES.has(mimeType);

export const isAssignedSubmissionProfessional = (
  assignedUserId: string,
  userId: string
): boolean => assignedUserId === userId;

export const isMilestoneAcceptingSubmissions = (
  status: MilestoneStatus,
  startedAt: Date | null
): boolean =>
  status === MilestoneStatus.IN_PROGRESS &&
  Boolean(startedAt);

export const isBlockingSubmissionStatus = (
  status?: SubmissionStatus | null
): boolean =>
  status === SubmissionStatus.SUBMITTED ||
  status === SubmissionStatus.UNDER_REVIEW;

export const nextSubmissionNumber = (
  latestNumber?: number | null
): number => (latestNumber ?? 0) + 1;

export const nextRevisionNumber = (
  latestNumber?: number | null
): number => (latestNumber ?? 0) + 1;

export const buildSubmissionHistoryQuery = (
  milestoneId: string
) => ({
  where: {
    milestoneId,
    deletedAt: null,
  },
  orderBy: {
    submissionNumber: "desc" as const,
  },
});

export const buildRevisionRequestUpdates = (
  reviewedAt: Date,
  userId: string
) => ({
  submission: {
    status: SubmissionStatus.REVISION_REQUESTED,
    reviewedAt,
    reviewedById: userId,
  },
  milestone: {
    revisionCount: {
      increment: 1,
    },
    status: MilestoneStatus.IN_PROGRESS,
    updatedById: userId,
  },
});

/**
 * When the client asks for one revision too many, the current submission is
 * rejected and the milestone becomes negotiation-eligible. This is persisted
 * by the same transaction that handles the review attempt.
 */
export const buildRevisionLimitRejectionUpdates = (
  reviewedAt: Date,
  userId: string
) => ({
  submission: {
    status: SubmissionStatus.REJECTED,
    reviewedAt,
    reviewedById: userId,
  },
  milestone: {
    status: MilestoneStatus.REVISION_LIMIT_REACHED,
    updatedById: userId,
  },
});

export const normalizeUploadExtension = (
  format: string | undefined
): string => {
  if (!format) return "";

  return /^[a-zA-Z0-9]{1,10}$/.test(format)
    ? format.toLowerCase()
    : "";
};

export const getSubmissionAttachmentDeliveryMode = (
  publicId: string
): "upload" | "authenticated" =>
  publicId.startsWith(
    `${SUBMISSION_AUTHENTICATED_FOLDER}/`
  )
    ? "authenticated"
    : "upload";

export const isSubmissionNumberConstraintTarget = (
  target: unknown
): boolean => {
  const normalize = (value: string) =>
    value.toLowerCase().replaceAll("_", "");

  if (typeof target === "string") {
    const normalized = normalize(target);
    return (
      normalized.includes("milestoneid") &&
      normalized.includes("submissionnumber")
    );
  }

  if (Array.isArray(target)) {
    const fields = target
      .filter(
        (item): item is string =>
          typeof item === "string"
      )
      .map(normalize);
    return (
      fields.some((field) =>
        field.includes("milestoneid")
      ) &&
      fields.some((field) =>
        field.includes("submissionnumber")
      )
    );
  }

  return false;
};

