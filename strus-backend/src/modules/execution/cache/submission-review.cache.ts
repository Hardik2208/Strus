import { redis } from "../../../core/cache/redis.js";
import { safeJsonGet } from "../../../core/cache/safe-json-get.js";

export class SubmissionReviewCache {
  private static readonly PREFIX =
    "submission-review";

  private static readonly TTL =
    60 * 10;

  // ==================================================
  // Pending Reviews
  // ==================================================

  static pendingReviewsKey(
    workspaceId: string
  ): string {
    return `${this.PREFIX}:workspace:${workspaceId}:pending`;
  }

  // ==================================================
  // Submission Review
  // ==================================================

  static reviewKey(
    submissionId: string
  ): string {
    return `${this.PREFIX}:submission:${submissionId}`;
  }

  // ==================================================
  // Get Pending Reviews
  // ==================================================

  static async getPendingReviews<T>(
    workspaceId: string
  ): Promise<T | null> {
    return safeJsonGet<T>(
      this.pendingReviewsKey(workspaceId)
    );
  }

  // ==================================================
  // Cache Pending Reviews
  // ==================================================

  static async setPendingReviews(
    workspaceId: string,
    value: unknown
  ): Promise<void> {
    await redis.set(
      this.pendingReviewsKey(
        workspaceId
      ),
      JSON.stringify(value),
      {
        EX: this.TTL,
      }
    );
  }

  // ==================================================
  // Get Review
  // ==================================================

  static async getReview<T>(
    submissionId: string
  ): Promise<T | null> {
    return safeJsonGet<T>(
      this.reviewKey(submissionId)
    );
  }

  // ==================================================
  // Cache Review
  // ==================================================

  static async setReview(
    submissionId: string,
    value: unknown
  ): Promise<void> {
    await redis.set(
      this.reviewKey(
        submissionId
      ),
      JSON.stringify(value),
      {
        EX: this.TTL,
      }
    );
  }

  // ==================================================
  // Invalidate
  // ==================================================

  static async invalidate(
    submissionId: string,
    workspaceId: string
  ): Promise<void> {
    await Promise.all([
      redis.del(
        this.reviewKey(
          submissionId
        )
      ),

      redis.del(
        this.pendingReviewsKey(
          workspaceId
        )
      ),
    ]);
  }
}