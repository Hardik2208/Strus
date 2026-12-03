import { logger } from "../../../core/logger/index.js";

import { SubmissionAutoApprovalRepository } from "../repositories/submission-auto-approval.repository.js";
import { SubmissionReviewService } from "../services/submission-review.service.js";

export class SubmissionAutoApprovalJob {
  // ==================================================
  // Execute
  // ==================================================

  static async execute(): Promise<void> {
    const batchSize = 100;
    let cursor: string | undefined;
    let processed = 0;

    while (true) {
      const submissions =
        await SubmissionAutoApprovalRepository.findExpiredSubmissions(
          batchSize,
          cursor
        );

      if (submissions.length === 0) {
        break;
      }

      if (processed === 0) {
        logger.info(
          "Running automatic submission approval."
        );
      }

      for (const submission of submissions) {
        try {
          await SubmissionReviewService.autoApprove(
            submission.id
          );

          processed += 1;

          logger.info(
            {
              submissionId:
                submission.id,
            },
            "Submission auto approved."
          );
        } catch (error) {
          logger.error(
            {
              error,
              submissionId:
                submission.id,
            },
            "Failed to auto approve submission."
          );
        }
      }

      const lastSubmission =
        submissions[submissions.length - 1];

      if (!lastSubmission) {
        break;
      }

      cursor = lastSubmission.id;

      if (submissions.length < batchSize) {
        break;
      }
    }

    logger.info(
      {
        processed,
      },
      "Automatic submission approval completed."
    );
  }
}