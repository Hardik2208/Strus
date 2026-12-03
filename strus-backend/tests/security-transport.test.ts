import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import type {
  NextFunction,
  Request,
  Response,
} from "express";

import { errorMiddleware } from "../src/core/middleware/error.middleware.js";

const source = (relativePath: string): string =>
  readFileSync(
    new URL(`../src/${relativePath}`, import.meta.url),
    "utf8"
  );

test("API responses get a restrictive Permissions-Policy", () => {
  const policy = source(
    "core/plugins/permissions-policy.ts"
  );
  const app = source("app.ts");

  assert.ok(policy.includes("Permissions-Policy"));
  for (const feature of [
    "camera",
    "microphone",
    "geolocation",
    "payment",
    "usb",
  ]) {
    assert.ok(policy.includes(`${feature}=()`));
  }
  assert.ok(app.includes("permissionsPolicyMiddleware"));
});

test("JSON and form body limits are explicit", () => {
  const app = source("app.ts");

  assert.ok(app.includes('express.json({ limit: "100kb" })'));
  assert.ok(app.includes('limit: "100kb"'));
});

test("oversized JSON bodies map to a 413 response", () => {
  let status: number | null = null;
  let body: Record<string, unknown> | null = null;

  const response = {
    status(code: number) {
      status = code;
      return this;
    },
    json(payload: Record<string, unknown>) {
      body = payload;
      return this;
    },
  } as unknown as Response;

  errorMiddleware(
    { type: "entity.too.large" },
    {} as Request,
    response,
    (() => undefined) as NextFunction
  );

  assert.equal(status, 413);
  assert.equal(body?.success, false);
  assert.equal(
    body?.code,
    "VALIDATION_ERROR"
  );
});
