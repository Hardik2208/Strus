import { SubmissionStatus } from "../../../generated/prisma/enums.js";

export function buildPendingReviewsWhere(
  workspaceId: string,
  userId: string
) {
  return {
    deletedAt: null,
    status: {
      in: [
        SubmissionStatus.SUBMITTED,
        SubmissionStatus.UNDER_REVIEW,
      ],
    },
    milestone: {
      project: {
        workspaceId,
        createdById: userId,
        deletedAt: null,
      },
    },
  };
}
