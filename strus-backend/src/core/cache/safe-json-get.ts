import { redis } from "./redis.js";
import { parseCachedJson } from "./parse-cached-json.js";

export async function safeJsonGet<T>(
  key: string
): Promise<T | null> {
  const cached = await redis.get(key);

  if (!cached) {
    return null;
  }

  const parsed = parseCachedJson<T>(cached);

  if (parsed === null) {
    // A corrupt cache entry must not turn a read request into a 500.
    await redis.del(key);
  }

  return parsed;
}
