import { redis } from "../../../core/cache/redis.js";
import { safeJsonGet } from "../../../core/cache/safe-json-get.js";

export class ClientDashboardWorkspacesCache {
  private static readonly PREFIX =
    "dashboard:client:workspaces";

  private static readonly TTL =
    60 * 10;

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