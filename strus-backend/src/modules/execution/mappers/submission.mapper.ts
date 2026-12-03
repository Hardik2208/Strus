import type {
  Milestone,
  MilestoneSubmission,
  SubmissionAttachment,
  UserProfile,
  User,
} from "../../../generated/prisma/client.js";

import { MilestoneMapper } from "./milestone.mapper.js";

type SubmissionUser = User & {
  profile: UserProfile | null;
};

export class SubmissionMapper {
  // ==================================================
  // Submission
  // ==================================================

  static toResponse(
    submission: MilestoneSubmission & {
      attachments: SubmissionAttachment[];

      submittedBy: SubmissionUser;

      reviewedBy: SubmissionUser | null;
    }
  ) {
    return {
      id: submission.id,

      submissionNumber:
        submission.submissionNumber,

      content:
        submission.content,

      status:
        submission.status,

      timing:
        submission.timing,

      submittedAt:
        submission.submittedAt,

      reviewedAt:
        submission.reviewedAt,

      attachments:
        submission.attachments.map(
          (attachment) => ({
            id: attachment.id,

            originalName:
              attachment.originalName,

            mimeType:
              attachment.mimeType,

            extension:
              attachment.extension,

            attachmentType:
              attachment.attachmentType,

            size:
              Number(
                attachment.size
              ),
          })
        ),

      submittedBy:
        submission.submittedBy
          ? {
              id:
                submission.submittedBy.id,

              firstName:
                submission
                  .submittedBy
                  .profile
                  ?.firstName,

              lastName:
                submission
                  .submittedBy
                  .profile
                  ?.lastName,

              username:
                submission
                  .submittedBy
                  .profile
                  ?.username,
            }
          : null,

      reviewedBy:
        submission.reviewedBy
          ? {
              id:
                submission.reviewedBy.id,

              firstName:
                submission
                  .reviewedBy
                  .profile
                  ?.firstName,

              lastName:
                submission
                  .reviewedBy
                  .profile
                  ?.lastName,

              username:
                submission
                  .reviewedBy
                  .profile
                  ?.username,
            }
          : null,

      createdAt:
        submission.createdAt,

      updatedAt:
        submission.updatedAt,
    };
  }

  // ==================================================
  // Collection
  // ==================================================

  static toResponseList(
    submissions: Array<
      MilestoneSubmission & {
        attachments: SubmissionAttachment[];

        submittedBy: SubmissionUser;

        reviewedBy: SubmissionUser | null;
      }
    >
  ) {
    return submissions.map(
      (submission) =>
        this.toResponse(
          submission
        )
    );
  }

  // ==================================================
  // Pending Reviews
  // ==================================================

  /**
   * Pending reviews are intentionally projected. Raw Prisma rows contain a
   * BigInt attachment size and a permanent Cloudinary URL; neither belongs in
   * an API response.
   */
  static toPendingReviewResponse(
    review: MilestoneSubmission & {
      milestone: Milestone;

      submittedBy: SubmissionUser;

      attachments: SubmissionAttachment[];
    }
  ) {
    return {
      id: review.id,

      submissionNumber:
        review.submissionNumber,

      content: review.content,

      status: review.status,

      timing: review.timing,

      submittedAt:
        review.submittedAt,

      reviewedAt:
        review.reviewedAt,

      milestone:
        MilestoneMapper.toResponse(
          review.milestone
        ),

      submittedBy: {
        id: review.submittedBy.id,

        firstName:
          review.submittedBy.profile
            ?.firstName,

        lastName:
          review.submittedBy.profile
            ?.lastName,

        username:
          review.submittedBy.profile
            ?.username,
      },

      attachments:
        review.attachments.map(
          (attachment) => ({
            id: attachment.id,

            originalName:
              attachment.originalName,

            mimeType:
              attachment.mimeType,

            extension:
              attachment.extension,

            attachmentType:
              attachment.attachmentType,

            size:
              Number(attachment.size),
          })
        ),
    };
  }

  static toPendingReviewResponseList(
    reviews: Array<
      MilestoneSubmission & {
        milestone: Milestone;

        submittedBy: SubmissionUser;

        attachments: SubmissionAttachment[];
      }
    >
  ) {
    return reviews.map((review) =>
      this.toPendingReviewResponse(review)
    );
  }
}