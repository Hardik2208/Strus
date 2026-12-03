import test from "node:test";
import assert from "node:assert/strict";

import {
  buildUsersSearchParams,
  canManageUsers,
  canReadUsers,
  formatUserDate,
  formatUserDateTime,
  formatUserStatus,
  formatVerificationLevel,
  getUserActionAvailability,
  getUserActionErrorMessage,
  getUserDisplayName,
  getUserInitials,
  getUserStatusTone,
  getUsersEmptyState,
  getUsersPageLabel,
  isActionSubmittable,
  parseUsersSearchParams,
} from "../src/features/admin/users/admin-users-view-model";
import type { AdminUserListItem } from "../src/features/admin/users/types/admin-user.types";

function user(
  overrides: Partial<AdminUserListItem> = {}
): AdminUserListItem {
  return {
    id: "5a14fa6a-59cf-4fd5-b987-62c927de9df9",
    email: "user@strus.local",
    status: "ACTIVE",
    verificationLevel: "EMAIL",
    profileCompleted: true,
    lastLoginAt: "2026-12-01T10:00:00.000Z",
    createdAt: "2026-11-01T10:00:00.000Z",
    updatedAt: "2026-12-01T10:00:00.000Z",
    deletedAt: null,
    profile: {
      username: "phase2d",
      firstName: "Phase",
      lastName: "TwoD",
      fullName: "Phase TwoD",
      avatarUrl: null,
    },
    ...overrides,
  };
}

test("read and manage permissions match the backend policy", () => {
  assert.equal(canReadUsers("PLATFORM_SUPER_ADMIN"), true);
  assert.equal(canReadUsers("PLATFORM_ADMIN"), true);
  assert.equal(canReadUsers("PLATFORM_REVIEWER"), false);

  assert.equal(canManageUsers("PLATFORM_SUPER_ADMIN"), true);
  assert.equal(canManageUsers("PLATFORM_ADMIN"), false);
  assert.equal(canManageUsers("PLATFORM_REVIEWER"), false);
});

test("status labels and tones are stable", () => {
  assert.equal(formatUserStatus("ACTIVE"), "Active");
  assert.equal(formatUserStatus("SUSPENDED"), "Suspended");
  assert.equal(formatUserStatus("DELETED"), "Deleted");

  assert.equal(getUserStatusTone("ACTIVE"), "success");
  assert.equal(getUserStatusTone("SUSPENDED"), "warning");
  assert.equal(getUserStatusTone("DELETED"), "danger");

  assert.equal(formatVerificationLevel("KYC"), "KYC");
});

test("display name and initials fall back safely", () => {
  assert.equal(getUserDisplayName(user()), "Phase TwoD");
  assert.equal(getUserInitials(user()), "PT");

  const withoutProfile = user({ profile: null });

  assert.equal(getUserDisplayName(withoutProfile), "user@strus.local");
  assert.equal(getUserInitials(withoutProfile), "U");
});

test("dates are formatted and missing dates are explicit", () => {
  assert.equal(
    formatUserDate("2026-12-02T10:00:00.000Z", {
      timeZone: "UTC",
    }),
    "Dec 2, 2026"
  );

  assert.equal(formatUserDate(null), "—");
  assert.equal(formatUserDate("not-a-date"), "Unknown");
  assert.equal(
    formatUserDateTime("2026-12-02T10:00:00.000Z", {
      timeZone: "UTC",
    }),
    "Dec 2, 2026, 10:00 AM"
  );
});

test("search params round-trip only valid filters", () => {
  const params = buildUsersSearchParams({
    q: "  phase  ",
    status: "SUSPENDED",
    cursor: "abc",
  });

  assert.equal(params.get("q"), "phase");
  assert.equal(params.get("status"), "SUSPENDED");
  assert.equal(params.get("cursor"), "abc");

  assert.deepEqual(parseUsersSearchParams(params), {
    q: "phase",
    status: "SUSPENDED",
    cursor: "abc",
  });

  assert.deepEqual(
    parseUsersSearchParams(
      new URLSearchParams("status=NOT_A_STATUS")
    ),
    {
      q: "",
      status: "",
      cursor: "",
    }
  );
});

test("empty states distinguish no users from no matches", () => {
  assert.equal(
    getUsersEmptyState({
      itemCount: 0,
      hasQuery: false,
      hasStatusFilter: false,
    }),
    "no-users"
  );

  assert.equal(
    getUsersEmptyState({
      itemCount: 0,
      hasQuery: true,
      hasStatusFilter: false,
    }),
    "no-matches"
  );

  assert.equal(
    getUsersEmptyState({
      itemCount: 2,
      hasQuery: true,
      hasStatusFilter: true,
    }),
    null
  );
});

test("actions follow account status and role", () => {
  assert.deepEqual(getUserActionAvailability("ACTIVE", true), {
    canSuspend: true,
    canReactivate: false,
    message: null,
  });

  assert.deepEqual(
    getUserActionAvailability("SUSPENDED", true),
    {
      canSuspend: false,
      canReactivate: true,
      message: null,
    }
  );

  const deleted = getUserActionAvailability("DELETED", true);
  assert.equal(deleted.canSuspend, false);
  assert.equal(deleted.canReactivate, false);
  assert.ok(deleted.message);

  const readOnly = getUserActionAvailability("ACTIVE", false);
  assert.equal(readOnly.canSuspend, false);
  assert.equal(readOnly.canReactivate, false);
  assert.ok(readOnly.message);
});

test("submission requires a non-empty reason", () => {
  assert.equal(isActionSubmittable("", false), false);
  assert.equal(isActionSubmittable("   ", false), false);
  assert.equal(isActionSubmittable("policy review", false), true);
  assert.equal(
    isActionSubmittable("policy review", true),
    false
  );
});

test("transition errors keep the backend message", () => {
  assert.equal(
    getUserActionErrorMessage({
      code: "PLATFORM_INVALID_TRANSITION",
      message: "User is already suspended.",
    }),
    "User is already suspended."
  );

  assert.equal(
    getUserActionErrorMessage({
      code: "PLATFORM_USER_NOT_ELIGIBLE",
      message: "Deleted users cannot be suspended.",
    }),
    "Deleted users cannot be suspended."
  );

  assert.equal(
    getUserActionErrorMessage({
      code: "NETWORK_ERROR",
      message: "ignored",
    }),
    "Unable to reach the Strus API. Check your connection and try again."
  );
});

test("page label is always at least page one", () => {
  assert.equal(getUsersPageLabel(1), "Page 1");
  assert.equal(getUsersPageLabel(4), "Page 4");
});
