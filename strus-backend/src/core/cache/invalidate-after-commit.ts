import { logger } from "../logger/logger.js";

export async function invalidateAfterCommit(
  operation: string,
  invalidations: Array<() => Promise<unknown>>
): Promise<void> {
  try {
    await Promise.all(
      invalidations.map((invalidate) => invalidate())
    );
  } catch (error) {
    logger.error(
      { err: error, operation },
      "Post-commit cache invalidation failed."
    );
  }
}
