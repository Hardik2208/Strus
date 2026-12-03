import test from "node:test";
import assert from "node:assert/strict";

import { resolveAdminRoute } from "../src/app/routes/admin-route-decision";
import type { AdminAuthStatus } from "../src/features/auth/store/admin-auth.store";

const statuses: AdminAuthStatus[] = [
  "loading",
  "anonymous",
  "authenticated",
  "forbidden",
  "expired",
  "error",
];

test("the access-denied screen is reachable without an authenticated session", () => {
  for (const status of statuses) {
    assert.equal(
      resolveAdminRoute(status, "access-denied"),
      "allow",
      `access-denied must be reachable while ${status}`
    );
  }
});

test("protected routes wait for the backend access check", () => {
  assert.equal(
    resolveAdminRoute("loading", "protected"),
    "loading"
  );
});

test("protected routes allow only an authenticated administrator", () => {
  assert.equal(
    resolveAdminRoute("authenticated", "protected"),
    "allow"
  );

  for (const status of [
    "anonymous",
    "expired",
  ] satisfies AdminAuthStatus[]) {
    assert.equal(
      resolveAdminRoute(status, "protected"),
      "login",
      `${status} must redirect to login`
    );
  }

  assert.equal(
    resolveAdminRoute("forbidden", "protected"),
    "access-denied"
  );

  assert.equal(resolveAdminRoute("error", "protected"), "error");
});

test("the login screen redirects settled authenticated sessions away", () => {
  assert.equal(
    resolveAdminRoute("authenticated", "public"),
    "dashboard"
  );

  assert.equal(
    resolveAdminRoute("forbidden", "public"),
    "access-denied"
  );

  for (const status of [
    "anonymous",
    "expired",
    "error",
  ] satisfies AdminAuthStatus[]) {
    assert.equal(
      resolveAdminRoute(status, "public"),
      "allow",
      `${status} must be allowed to see the login form`
    );
  }
});

test("a loading bootstrap never flashes the login form", () => {
  assert.equal(resolveAdminRoute("loading", "public"), "loading");
});
