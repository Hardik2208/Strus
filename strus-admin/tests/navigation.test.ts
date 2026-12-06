import test from "node:test";
import assert from "node:assert/strict";

import {
  ADMIN_NAVIGATION,
  canAccessNavigationItem,
  getNavigationItem,
  getVisibleNavigationItems,
} from "../src/features/navigation/admin-navigation";
import type {
  AdminNavigationItem,
  AdminNavigationKey,
} from "../src/features/navigation/admin-navigation";
import { PLATFORM_ADMIN_ROLES } from "../src/features/admin/types/platform-admin.types";

test("every required console section is present exactly once", () => {
  assert.deepEqual(
    ADMIN_NAVIGATION.map((item) => item.key),
    [
      "dashboard",
      "statistics",
      "users",
      "disputes",
      "administrators",
      "audit-logs",
    ]
  );

  const paths = ADMIN_NAVIGATION.map((item) => item.path);
  assert.equal(new Set(paths).size, paths.length);
});

test("all console sections are functional", () => {
  const available = ADMIN_NAVIGATION.filter(
    (item) => item.available
  ).map((item) => item.key);

  assert.deepEqual(available, [
    "dashboard",
    "statistics",
    "users",
    "disputes",
    "administrators",
    "audit-logs",
  ]);
});

test("every console section has a description", () => {
  for (const item of ADMIN_NAVIGATION) {
    assert.ok(
      item.description.length > 0,
      `${item.key} must describe its purpose`
    );
  }
});

test("sections expose backend-enforced role rules", () => {
  for (const item of ADMIN_NAVIGATION) {
    if (item.key === "users") {
      assert.deepEqual(item.requiredRoles, [
        "PLATFORM_SUPER_ADMIN",
        "PLATFORM_ADMIN",
      ]);
      continue;
    }

    if (item.key === "disputes") {
      assert.deepEqual(item.requiredRoles, [
        "PLATFORM_SUPER_ADMIN",
        "PLATFORM_ADMIN",
        "PLATFORM_REVIEWER",
      ]);
      continue;
    }

    if (item.key === "administrators") {
      assert.deepEqual(item.requiredRoles, ["PLATFORM_SUPER_ADMIN"]);
      assert.equal(item.requirePrimaryOwner, true);
      continue;
    }

    if (item.key === "audit-logs") {
      assert.deepEqual(item.requiredRoles, [
        "PLATFORM_SUPER_ADMIN",
        "PLATFORM_ADMIN",
      ]);
      continue;
    }

    assert.equal(
      item.requiredRoles,
      undefined,
      `${item.key} must not invent a permission rule`
    );
  }
});

test("reviewers do not see administrators or audit history", () => {
  const reviewerItems = getVisibleNavigationItems(
    "PLATFORM_REVIEWER",
    false
  ).map((item) => item.key);

  assert.deepEqual(reviewerItems, [
    "dashboard",
    "statistics",
    "disputes",
  ]);
});

test("super administrators who are not the primary owner do not see administrators", () => {
  const items = getVisibleNavigationItems(
    "PLATFORM_SUPER_ADMIN",
    false
  ).map((item) => item.key);

  assert.ok(!items.includes("administrators"));
});

test("the primary owner sees administrators", () => {
  const items = getVisibleNavigationItems(
    "PLATFORM_SUPER_ADMIN",
    true
  ).map((item) => item.key);

  assert.ok(items.includes("administrators"));
});

test("super administrators and platform administrators see user management", () => {
  for (const role of [
    "PLATFORM_SUPER_ADMIN",
    "PLATFORM_ADMIN",
  ] as const) {
    const keys = getVisibleNavigationItems(role, false).map(
      (item) => item.key
    );

    assert.ok(keys.includes("users"));
  }
});

test("every role still sees the console shell", () => {
  for (const role of PLATFORM_ADMIN_ROLES) {
    const keys = getVisibleNavigationItems(role, false).map(
      (item) => item.key
    );

    assert.ok(keys.includes("dashboard"));
  }
});

test("every role still sees the console shell", () => {
  for (const role of PLATFORM_ADMIN_ROLES) {
    const keys = getVisibleNavigationItems(role).map(
      (item) => item.key
    );

    assert.ok(keys.includes("dashboard"));
  }
});

test("the navigation gate supports future role restrictions", () => {
  const restricted: AdminNavigationItem = {
    ...getNavigationItem("disputes")!,
    requiredRoles: ["PLATFORM_SUPER_ADMIN"],
  };

  assert.equal(
    canAccessNavigationItem("PLATFORM_SUPER_ADMIN", restricted),
    true
  );
  assert.equal(
    canAccessNavigationItem("PLATFORM_ADMIN", restricted),
    false
  );
  assert.equal(
    canAccessNavigationItem("PLATFORM_REVIEWER", restricted),
    false
  );
});

test("navigation lookup only resolves known keys", () => {
  assert.equal(getNavigationItem("dashboard")?.label, "Dashboard");
  assert.equal(
    getNavigationItem("not-a-section" as AdminNavigationKey),
    undefined
  );
});
