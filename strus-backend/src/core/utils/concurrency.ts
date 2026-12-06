/**
 * Bounded concurrency utilities for parallel I/O operations.
 *
 * Provides `withConcurrency` which executes an async function over an array
 * of items while limiting the number of concurrent in-flight operations.
 * Results are returned in the same order as the input array.
 *
 * Errors are not swallowed: if any item fails, the error propagates and
 * already-completed results are available to the caller for cleanup.
 */

interface ConcurrencyResult<U> {
  index: number;
  value: U | null;
  error: Error | null;
}

/**
 * Executes `fn` over `items` with at most `concurrency` concurrent
 * operations. Results are returned in input order. If an operation fails,
 * its error is captured in the result object rather than thrown immediately,
 * allowing the caller to decide whether to continue or abort.
 */
export async function withConcurrency<T, U>(
  items: T[],
  fn: (item: T, index: number) => Promise<U>,
  concurrency: number
): Promise<Array<ConcurrencyResult<U>>> {
  const results: Array<ConcurrencyResult<U>> = new Array(items.length);

  if (items.length === 0) {
    return results;
  }

  let queueIndex = 0;

  const worker = async (): Promise<void> => {
    while (queueIndex < items.length) {
      const index = queueIndex++;
      const item = items[index] as T;

      try {
        const value = await fn(item, index);
        results[index] = { index, value, error: null };
      } catch (error) {
        results[index] = {
          index,
          value: null,
          error: error instanceof Error ? error : new Error(String(error)),
        };
      }
    }
  };

  const workers = Array.from(
    { length: Math.min(concurrency, items.length) },
    () => worker()
  );

  await Promise.all(workers);

  return results;
}

/**
 * Executes `fn` over `items` with bounded concurrency. If any operation
 * fails, the first error is thrown. Results are returned in input order.
 *
 * Callers should inspect results for `error: null` to determine which
 * items succeeded, which is useful for cleanup of partially uploaded
 * external assets.
 */
export async function withConcurrencyStrict<T, U>(
  items: T[],
  fn: (item: T, index: number) => Promise<U>,
  concurrency: number
): Promise<U[]> {
  const results = await withConcurrency<T, U>(items, fn, concurrency);

  const firstError = results.find((r) => r.error !== null);

  if (firstError) {
    throw firstError.error;
  }

  return results.map((r) => r.value as U);
}

/**
 * Default concurrency for Cloudinary uploads. Limits outbound HTTP
 * connections to Cloudinary while still allowing parallel uploads.
 */
export const DEFAULT_UPLOAD_CONCURRENCY = 3;
