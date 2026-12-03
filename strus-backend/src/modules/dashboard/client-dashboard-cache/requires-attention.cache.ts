import { redis } from "../../../core/cache/redis.js";
import { safeJsonGet } from "../../../core/cache/safe-json-get.js";

export class ClientDashboardRequiresAttentionCache {
  private static readonly PREFIX =
    "dashboard:client:attention";

  private static readonly TTL =
    60 * 5;

  private static key(
    userId: string
  ): string {
    return `${this.PREFIX}:${userId}`;
  }

  static async get<T>(
    userId: string
  ): Promise<T | null> {
    return safeJsonGet<T>(this.key(userId));
  }

  static async set(
    userId: string,
    value: unknown
  ) {
    await redis.set(
      this.key(userId),
      JSON.stringify(value),
      {
        EX: this.TTL,
      }
    );
  }

  static async invalidate(
    userId: string
  ) {
    await redis.del(
      this.key(userId)
    );
  }
}