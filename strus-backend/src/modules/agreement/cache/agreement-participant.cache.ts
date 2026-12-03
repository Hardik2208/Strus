import { redis } from "../../../core/cache/redis.js";
import { safeJsonGet } from "../../../core/cache/safe-json-get.js";

const TTL = 60 * 10;

export class AgreementParticipantCache {
  private static key(
    agreementId: string
  ) {
    return `agreement:${agreementId}:participants`;
  }

  static async get(
    agreementId: string
  ) {
    return safeJsonGet<any>(
      this.key(agreementId)
    );
  }

  static async set(
    agreementId: string,
    value: unknown
  ) {
    await redis.set(
      this.key(agreementId),
      JSON.stringify(value),
      {
        EX: TTL,
      }
    );
  }

  static async invalidate(
    agreementId: string
  ) {
    await redis.del(
      this.key(agreementId)
    );
  }
}