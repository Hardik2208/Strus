import { redis } from "../../../core/cache/redis.js";
import { safeJsonGet } from "../../../core/cache/safe-json-get.js";

import type {
  DisputeListResponse,
} from "../interfaces/dispute-list-response.interface.js";

import type {
  DisputeResponse,
} from "../interfaces/dispute-response.interface.js";

const DISPUTE_TTL =
  60 * 5;

export class DisputeCache {

  // ==================================================
  // Cache Key
  // ==================================================

  private static key(
    milestoneId: string,
    page: number,
    limit: number
  ): string {

    return [

      "disputes",

      milestoneId,

      page,

      limit,

    ].join(":");

  }

  // ==================================================
  // Get
  // ==================================================

  static async get(
    milestoneId: string,
    page: number,
    limit: number
  ): Promise<
    DisputeListResponse | null
  > {

    return safeJsonGet<DisputeListResponse>(
      this.key(milestoneId, page, limit)
    );

  }

  // ==================================================
  // Set
  // ==================================================

  static async set(
    milestoneId: string,
    page: number,
    limit: number,
    response: DisputeListResponse
  ): Promise<void> {

    await redis.setEx(

      this.key(
        milestoneId,
        page,
        limit
      ),

      DISPUTE_TTL,

      JSON.stringify(
        response
      ),

    );

  }

  // ==================================================
  // Invalidate Milestone
  // ==================================================

  static async invalidateMilestone(
    milestoneId: string
  ): Promise<void> {

    const pattern =
      `disputes:${milestoneId}:*`;

    const keys: string[] =
      [];

    for await (
      const key of redis.scanIterator({
        MATCH: pattern,
      })
    ) {
      if (
        Array.isArray(key)
      ) {
        keys.push(
          ...key
        );
      } else {
        keys.push(
          key
        );
      }
    }

    if (
      keys.length > 0
    ) {

      await redis.del(
        keys
      );

    }

  }

  // ==================================================
  // Invalidate All
  // ==================================================

  static async invalidateAll(): Promise<void> {

    const keys: string[] =
      [];

    for (const pattern of [
      "disputes:*",
      "dispute:*",
    ]) {
      for await (
        const key of redis.scanIterator({
          MATCH: pattern,
        })
      ) {
        if (
          Array.isArray(key)
        ) {
          keys.push(
            ...key
          );
        } else {
          keys.push(
            key
          );
        }
      }
    }

    if (
      keys.length > 0
    ) {

      await redis.del(
        keys
      );

    }

  }

  // ==================================================
  // Dispute Cache Key
  // ==================================================

  private static disputeKey(
    disputeId: string
  ): string {

    return [

      "dispute",

      disputeId,

    ].join(":");

  }

  // ==================================================
  // Get Dispute
  // ==================================================

  static async getDispute(
    disputeId: string
  ): Promise<
    DisputeResponse | null
  > {

    return safeJsonGet<DisputeResponse>(
      this.disputeKey(disputeId)
    );

  }

  // ==================================================
  // Set Dispute
  // ==================================================

  static async setDispute(
    disputeId: string,
    response: DisputeResponse
  ): Promise<void> {

    await redis.setEx(

      this.disputeKey(
        disputeId
      ),

      DISPUTE_TTL,

      JSON.stringify(
        response
      ),

    );

  }

  // ==================================================
  // Invalidate Dispute
  // ==================================================

  static async invalidateDispute(
    disputeId: string
  ): Promise<void> {

    await redis.del(
      this.disputeKey(
        disputeId
      )
    );

  }

}