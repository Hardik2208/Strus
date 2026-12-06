import assert from "node:assert/strict";
import test from "node:test";

import {
  DEFAULT_UPLOAD_CONCURRENCY,
  withConcurrency,
  withConcurrencyStrict,
} from "../src/core/utils/concurrency.js";

test("withConcurrencyStrict preserves input order", async () => {
  const items = [1, 2, 3, 4, 5];

  const results = await withConcurrencyStrict(
    items,
    async (item) => {
      // Random delay to force out-of-order completion.
      await new Promise((resolve) =>
        setTimeout(resolve, Math.random() * 20)
      );
      return item * 10;
    },
    3
  );

  assert.deepEqual(results, [10, 20, 30, 40, 50]);
});

test("withConcurrencyStrict handles a single item", async () => {
  const results = await withConcurrencyStrict(
    [42],
    async (item) => item + 1,
    3
  );

  assert.deepEqual(results, [43]);
});

test("withConcurrencyStrict handles an empty array", async () => {
  const results = await withConcurrencyStrict(
    [],
    async (item: number) => item,
    3
  );

  assert.deepEqual(results, []);
});

test("withConcurrencyStrict respects the concurrency limit", async () => {
  let inFlight = 0;
  let maxInFlight = 0;

  const items = Array.from({ length: 10 }, (_, i) => i);

  await withConcurrencyStrict(
    items,
    async (item) => {
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);

      await new Promise((resolve) => setTimeout(resolve, 10));

      inFlight--;
      return item;
    },
    3
  );

  assert.ok(
    maxInFlight <= 3,
    `Expected max in-flight <= 3, got ${maxInFlight}`
  );
  assert.ok(
    maxInFlight >= 2,
    `Expected some parallelism, got max in-flight ${maxInFlight}`
  );
});

test("withConcurrencyStrict throws on the first failure", async () => {
  const items = [1, 2, 3, 4, 5];

  await assert.rejects(
    () =>
      withConcurrencyStrict(
        items,
        async (item) => {
          if (item === 3) {
            throw new Error("upload failed");
          }
          return item;
        },
        2
      ),
    /upload failed/
  );
});

test("withConcurrency captures per-item errors without throwing", async () => {
  const items = [1, 2, 3, 4, 5];

  const results = await withConcurrency(
    items,
    async (item) => {
      if (item === 2 || item === 4) {
        throw new Error(`failed-${item}`);
      }
      return item * 10;
    },
    2
  );

  assert.equal(results.length, 5);

  assert.equal(results[0]!.error, null);
  assert.equal(results[0]!.value, 10);

  assert.ok(results[1]!.error);
  assert.match(results[1]!.error!.message, /failed-2/);

  assert.equal(results[2]!.error, null);
  assert.equal(results[2]!.value, 30);

  assert.ok(results[3]!.error);
  assert.match(results[3]!.error!.message, /failed-4/);

  assert.equal(results[4]!.error, null);
  assert.equal(results[4]!.value, 50);
});

test("withConcurrencyStrict handles multiple failures", async () => {
  const items = [1, 2, 3, 4, 5];

  await assert.rejects(
    () =>
      withConcurrencyStrict(
        items,
        async (item) => {
          if (item === 2 || item === 4) {
            throw new Error(`failed-${item}`);
          }
          return item;
        },
        2
      ),
    /failed-/
  );
});

test("default upload concurrency is a safe bounded value", () => {
  assert.equal(DEFAULT_UPLOAD_CONCURRENCY, 3);
  assert.ok(DEFAULT_UPLOAD_CONCURRENCY >= 1);
  assert.ok(DEFAULT_UPLOAD_CONCURRENCY <= 10);
});

test("withConcurrencyStrict does not exceed concurrency for large batches", async () => {
  let inFlight = 0;
  let maxInFlight = 0;

  const items = Array.from({ length: 50 }, (_, i) => i);

  await withConcurrencyStrict(
    items,
    async (item) => {
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 1));
      inFlight--;
      return item;
    },
    5
  );

  assert.ok(
    maxInFlight <= 5,
    `Expected max in-flight <= 5, got ${maxInFlight}`
  );
});
