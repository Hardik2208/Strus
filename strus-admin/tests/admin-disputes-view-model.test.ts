import test from "node:test";
import assert from "node:assert/strict";

import {
  buildDisputesSearchParams,
  canReadDisputes,
  formatBytes,
  formatDisputeDate,
  formatDisputeOrigin,
  formatDisputeStatus,
  getDisputeReviewAvailability,
  getDisputeStatusTone,
  parseDisputesSearchParams,
} from "../src/features/admin/disputes/admin-disputes-view-model";

test("every active platform role may read disputes", () => {
  assert.equal(canReadDisputes("PLATFORM_SUPER_ADMIN"), true);
  assert.equal(canReadDisputes("PLATFORM_ADMIN"), true);
  assert.equal(canReadDisputes("PLATFORM_REVIEWER"), true);
});

test("dispute labels and tones map without inventing states", () => {
  assert.equal(formatDisputeStatus("OPEN"), "Open");
  assert.equal(
    formatDisputeStatus("UNDER_REVIEW"),
    "Under review"
  );
  assert.equal(
    formatDisputeStatus("RESOLUTION_PROPOSED"),
    "Resolution proposed"
  );
  assert.equal(formatDisputeStatus("CLOSED"), "Closed");

  assert.equal(
    formatDisputeOrigin("PRE_SUBMISSION"),
    "Pre-submission"
  );
  assert.equal(
    formatDisputeOrigin("POST_SUBMISSION"),
    "Post-submission"
  );

  assert.equal(getDisputeStatusTone("OPEN"), "warning");
  assert.equal(getDisputeStatusTone("UNDER_REVIEW"), "info");
  assert.equal(
    getDisputeStatusTone("RESOLUTION_PROPOSED"),
    "info"
  );
  assert.equal(getDisputeStatusTone("CLOSED"), "neutral");
});

test("only OPEN disputes can begin review", () => {
  assert.equal(
    getDisputeReviewAvailability("OPEN").canBeginReview,
    true
  );

  for (const status of [
    "UNDER_REVIEW",
    "RESOLUTION_PROPOSED",
    "CLOSED",
  ] as const) {
    const availability =
      getDisputeReviewAvailability(status);

    assert.equal(availability.canBeginReview, false);
    assert.ok(availability.message);
  }
});

test("dispute search params round-trip and ignore unsupported values", () => {
  const params = buildDisputesSearchParams({
    q: "  payment  ",
    status: "OPEN",
    origin: "POST_SUBMISSION",
    cursor: "cursor-value",
  });

  assert.equal(params.get("q"), "payment");
  assert.equal(params.get("status"), "OPEN");
  assert.equal(params.get("origin"), "POST_SUBMISSION");
  assert.equal(params.get("cursor"), "cursor-value");

  assert.deepEqual(parseDisputesSearchParams(params), {
    q: "payment",
    status: "OPEN",
    origin: "POST_SUBMISSION",
    cursor: "cursor-value",
  });

  assert.deepEqual(
    parseDisputesSearchParams(
      new URLSearchParams({
        status: "RESOLVED",
        origin: "UNKNOWN",
      })
    ),
    {
      q: "",
      status: "",
      origin: "",
      cursor: "",
    }
  );
});

test("evidence sizes and dates format safely", () => {
  assert.equal(formatBytes(0), "0 B");
  assert.equal(formatBytes(1023), "1023 B");
  assert.equal(formatBytes(1024), "1.0 KB");
  assert.equal(formatBytes(1024 * 1024), "1.0 MB");
  assert.equal(formatBytes(Number.NaN), "—");

  assert.equal(
    formatDisputeDate("2026-12-31T23:30:00.000Z", {
      locale: "en-GB",
      timeZone: "UTC",
    }),
    "31 Dec 2026"
  );
  assert.equal(formatDisputeDate(null), "—");
  assert.equal(formatDisputeDate("not-a-date"), "Unknown");
});
