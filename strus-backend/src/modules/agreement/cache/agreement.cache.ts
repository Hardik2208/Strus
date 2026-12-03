import { redis } from "../../../core/cache/redis.js";
import { safeJsonGet } from "../../../core/cache/safe-json-get.js";

const TTL = 60 * 10;

export class AgreementCache {
  // ==================================================
  // Project Agreement
  // ==================================================

  private static key(
    projectId: string
  ) {
    return `project:${projectId}:agreement`;
  }

  static async get(
    projectId: string
  ) {
    return safeJsonGet<any>(this.key(projectId));
  }

  static async set(
    projectId: string,
    value: unknown
  ) {
    await redis.set(
      this.key(projectId),
      JSON.stringify(value),
      {
        EX: TTL,
      }
    );
  }

  static async invalidate(
    projectId: string
  ) {
    await redis.del(
      this.key(projectId)
    );
  }
}