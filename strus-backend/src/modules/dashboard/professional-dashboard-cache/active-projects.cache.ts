import { redis } from "../../../core/cache/redis.js";
import { safeJsonGet } from "../../../core/cache/safe-json-get.js";

export class ProfessionalDashboardActiveProjectsCache {
  private static readonly PREFIX =
    "dashboard:professional:active-projects";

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
  ): Promise<void> {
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
  ): Promise<void> {
    await redis.del(
      this.key(userId)
    );
  }
}