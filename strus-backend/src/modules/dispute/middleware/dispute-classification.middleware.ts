import type {
  Prisma,
} from "../../../generated/prisma/client.js";

import {
  DisputeOrigin,
} from "../../../generated/prisma/enums.js";

import { prisma } from "../../../core/database/prisma.js";
import { AppError } from "../../../core/errors/AppError.js";
import { ErrorCode } from "../../../core/errors/ErrorCodes.js";

import {
  DisputeHelperRepository,
} from "../repositories/dispute-helper.repository.js";

import {
  evaluateDisputeEligibility,
} from "../utils/dispute-eligibility.js";

export class DisputeClassificationMiddleware {

  // ==================================================
  // Determine Dispute Type
  // ==================================================

  static async determineDisputeType(
    milestoneId: string,
    db: Prisma.TransactionClient | typeof prisma = prisma
  ): Promise<DisputeOrigin> {

    // ================================================
    // Load Milestone
    // ================================================

    const milestone =
      await DisputeHelperRepository.findMilestoneForDispute(
        milestoneId,
        db
      );

    if (!milestone) {

      throw new AppError(
        "Milestone not found.",
        404,
        ErrorCode.MILESTONE_NOT_FOUND
      );

    }

    // ================================================
    // Classify From Transaction-Scoped State
    // ================================================

    const eligibility =
      evaluateDisputeEligibility({
        milestoneStatus:
          milestone.status,

        latestSubmissionStatus:
          milestone.submissions[0]?.status ?? null,

        hasExistingDispute:
          Boolean(milestone.dispute),
      });

    if (!eligibility.eligible) {

      if (eligibility.reason === "A dispute already exists for this milestone.") {
        throw new AppError(
          eligibility.reason,
          409,
          ErrorCode.CONFLICT
        );
      }

      throw new AppError(
        eligibility.reason ??
          "This milestone is not eligible for dispute creation.",
        400,
        ErrorCode.INVALID_REQUEST
      );

    }

    return eligibility.origin as DisputeOrigin;

  }

}
