/**
 * Benchmark: sequential vs bounded-concurrency uploads.
 *
 * Simulates Cloudinary upload latency (100ms per file) and compares the
 * elapsed time for 1, 3, and 5 files using:
 *   - Sequential (original behavior)
 *   - Bounded concurrency (DEFAULT_UPLOAD_CONCURRENCY = 3)
 *
 * Run: npx tsx scripts/benchmark-uploads.ts
 */

import {
  DEFAULT_UPLOAD_CONCURRENCY,
  withConcurrencyStrict,
} from "../src/core/utils/concurrency.js";

const SIMULATED_UPLOAD_MS = 100;

async function simulateUpload(): Promise<void> {
  await new Promise((resolve) =>
    setTimeout(resolve, SIMULATED_UPLOAD_MS)
  );
}

async function sequentialUploads(count: number): Promise<number> {
  const start = performance.now();

  for (let i = 0; i < count; i++) {
    await simulateUpload();
  }

  return performance.now() - start;
}

async function concurrentUploads(count: number): Promise<number> {
  const start = performance.now();

  const items = Array.from({ length: count }, (_, i) => i);

  await withConcurrencyStrict(
    items,
    async () => {
      await simulateUpload();
    },
    DEFAULT_UPLOAD_CONCURRENCY
  );

  return performance.now() - start;
}

async function main(): Promise<void> {
  console.log(
    `Simulated upload latency: ${SIMULATED_UPLOAD_MS}ms per file`
  );
  console.log(
    `Bounded concurrency: ${DEFAULT_UPLOAD_CONCURRENCY}`
  );
  console.log("");

  console.log(
    "Files | Sequential (ms) | Concurrent (ms) | Speedup"
  );
  console.log(
    "------|-----------------|-----------------|--------"
  );

  for (const count of [1, 3, 5]) {
    // Warm up
    await sequentialUploads(1);
    await concurrentUploads(1);

    const seq = await sequentialUploads(count);
    const con = await concurrentUploads(count);

    const speedup = seq / con;

    console.log(
      `${String(count).padStart(5)} | ${seq
        .toFixed(1)
        .padStart(15)} | ${con
        .toFixed(1)
        .padStart(15)} | ${speedup.toFixed(2)}x`
    );
  }

  console.log("");
  console.log(
    "Note: Real Cloudinary latency varies. The concurrency limit (3) bounds"
  );
  console.log(
    "outbound connections while allowing parallel uploads."
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
