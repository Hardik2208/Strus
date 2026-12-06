import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

import { Prisma } from "../src/generated/prisma/client.js";

const source = (relativePath: string) =>
  readFileSync(
    new URL(`../src/${relativePath}`, import.meta.url),
    "utf8"
  );

function sumDecimals(values: string[]): Prisma.Decimal {
  return values.reduce(
    (total, value) => total.plus(new Prisma.Decimal(value)),
    new Prisma.Decimal(0)
  );
}

test("exact decimal equality holds for values that float addition breaks", () => {
  // 0.1 + 0.2 !== 0.3 in IEEE-754.
  const floatSum = 0.1 + 0.2;
  assert.notEqual(floatSum, 0.3);

  const decimalSum = sumDecimals(["0.1", "0.2"]);
  assert.equal(
    decimalSum.equals(new Prisma.Decimal("0.3")),
    true
  );
});

test("small decimal differences are detected exactly", () => {
  const total = sumDecimals(["100.00", "200.00"]);
  const budget = new Prisma.Decimal("300.01");

  assert.equal(total.equals(budget), false);
});

test("multiple milestone allocations sum exactly", () => {
  const allocations = [
    "33333.33",
    "33333.33",
    "33333.34",
  ];

  const total = sumDecimals(allocations);

  assert.equal(
    total.equals(new Prisma.Decimal("100000.00")),
    true
  );
});

test("large monetary values compare exactly", () => {
  const total = sumDecimals([
    "9007199254740993.00",
  ]);

  assert.equal(
    total.equals(
      new Prisma.Decimal("9007199254740993.00")
    ),
    true
  );
});

test("values beyond JavaScript safe integer precision are distinguished", () => {
  // Both round to the same float, so Number() cannot tell them apart.
  const a = "9007199254740993";
  const b = "9007199254740992";

  assert.equal(Number(a), Number(b));

  assert.equal(
    new Prisma.Decimal(a).equals(new Prisma.Decimal(b)),
    false
  );
});

test("trailing zeroes do not affect decimal equality", () => {
  assert.equal(
    new Prisma.Decimal("100.00").equals(
      new Prisma.Decimal("100")
    ),
    true
  );
});

test("invalid allocation totals are rejected by exact comparison", () => {
  const total = sumDecimals(["50.00", "49.99"]);
  const budget = new Prisma.Decimal("100.00");

  assert.equal(total.equals(budget), false);
});

test("boundary: zero and exact budget match", () => {
  assert.equal(
    new Prisma.Decimal("0").equals(new Prisma.Decimal("0.00")),
    true
  );

  assert.equal(
    sumDecimals(["1000000.00"]).equals(
      new Prisma.Decimal("1000000.00")
    ),
    true
  );
});

test("both execution paths use exact Decimal equality", () => {
  const executionService = source(
    "modules/execution/services/execution.service.ts"
  );
  const executionPlanService = source(
    "modules/execution/services/execution-plan.service.ts"
  );

  assert.ok(
    executionService.includes("totalAllocation.equals(agreement.budget)"),
    "execution.service must use Decimal.equals"
  );
  assert.ok(
    executionPlanService.includes(
      "totalAllocation.equals(agreement.budget)"
    ),
    "execution-plan.service must use Decimal.equals"
  );

  // Neither path may compare money via Number().
  assert.ok(
    !executionService.includes("Number(totalAllocation)"),
    "execution.service must not use Number() for money"
  );
  assert.ok(
    !executionPlanService.includes("Number(totalAllocation)"),
    "execution-plan.service must not use Number() for money"
  );
  assert.ok(
    !executionPlanService.includes("Number(agreement.budget)"),
    "execution-plan.service must not use Number() for the budget"
  );
});
