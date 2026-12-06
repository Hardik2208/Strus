import test from "node:test";
import assert from "node:assert/strict";

import {
  formatAmount,
  formatBytes,
  formatCount,
  formatDays,
  formatGeneratedAt,
  formatHours,
  formatMonth,
  formatPercent,
} from "../src/features/admin/statistics/admin-statistics-view-model";

test("counts and amounts use fixed en-US formatting", () => {
  assert.equal(formatCount(1234), "1,234");
  assert.equal(formatCount(0), "0");
  assert.equal(formatAmount("9000.00"), "9,000.00");
  assert.equal(formatAmount("11085.71"), "11,085.71");
});

test("invalid monetary and count values render a safe placeholder", () => {
  assert.equal(formatAmount("not-a-number"), "—");
  assert.equal(formatCount(Number.NaN), "—");
});

test("percentages, hours and days keep one decimal", () => {
  assert.equal(formatPercent(57.1), "57.1%");
  assert.equal(formatPercent(0), "0%");
  assert.equal(formatPercent(Number.NaN), "—");
  assert.equal(formatHours(1.5), "1.5 h");
  assert.equal(formatDays(21.1), "21.1 d");
});

test("byte sizes scale into readable units", () => {
  assert.equal(formatBytes("0"), "0 B");
  assert.equal(formatBytes("512"), "512 B");
  assert.equal(formatBytes("1024"), "1.0 KB");
  assert.equal(formatBytes("1119757"), "1.1 MB");
  assert.equal(formatBytes("invalid"), "—");
  assert.equal(formatBytes("-1"), "—");
});

test("trend months are formatted deterministically in UTC", () => {
  assert.equal(formatMonth("2026-01"), "Jan 2026");
  assert.equal(formatMonth("2026-12"), "Dec 2026");
  assert.equal(formatMonth("2026-13"), "2026-13");
  assert.equal(formatMonth("not-a-month"), "not-a-month");
});

test("snapshot timestamps are formatted in UTC", () => {
  assert.equal(
    formatGeneratedAt("2026-12-05T05:38:16.747Z"),
    "Dec 5, 2026, 5:38 AM"
  );
  assert.equal(formatGeneratedAt("not-a-date"), "Unknown");
});
