import test from "node:test";
import assert from "node:assert/strict";

import {
  formatAdminDate,
  formatAdminRole,
  formatAdminStatus,
  getAdminStatusTone,
  toAdminDashboardView,
} from "../src/features/admin/admin-dashboard-view";
import type { PlatformAdminMe } from "../src/features/admin/types/platform-admin.types";
import type { AuthenticatedUser } from "../src/features/auth/types/admin-auth.types";

const admin: PlatformAdminMe = {
  id: "admin_1",
  userId: "user_1",
  role: "PLATFORM_ADMIN",
  status: "ACTIVE",
  isPrimaryOwner: false,
  createdAt: "2026-01-15T10:00:00.000Z",
  user: {
    id: "user_1",
    email: "admin@strus.example",
  },
};

const user: AuthenticatedUser = {
  id: "user_1",
  sessionId: "session_1",
  deviceId: "device_1",
  email: "admin@strus.example",
  profileCompleted: true,
};

test("formats every platform role and status without inventing values", () => {
  assert.equal(
    formatAdminRole("PLATFORM_SUPER_ADMIN"),
    "Super administrator"
  );
  assert.equal(formatAdminRole("PLATFORM_ADMIN"), "Administrator");
  assert.equal(formatAdminRole("PLATFORM_REVIEWER"), "Reviewer");

  assert.equal(formatAdminStatus("ACTIVE"), "Active");
  assert.equal(formatAdminStatus("SUSPENDED"), "Suspended");
  assert.equal(formatAdminStatus("REVOKED"), "Revoked");
});

test("maps status to the matching badge tone", () => {
  assert.equal(getAdminStatusTone("ACTIVE"), "success");
  assert.equal(getAdminStatusTone("SUSPENDED"), "warning");
  assert.equal(getAdminStatusTone("REVOKED"), "danger");
});

test("maps only backend-provided administrator fields to the dashboard", () => {
  const view = toAdminDashboardView(admin, user, {
    locale: "en-US",
    timeZone: "UTC",
  });

  assert.deepEqual(view, {
    email: "admin@strus.example",
    roleLabel: "Administrator",
    statusLabel: "Active",
    administratorId: "admin_1",
    accountId: "user_1",
    grantedOn: "Jan 15, 2026",
    sessionId: "session_1",
  });
});

test("uses the authenticated account email when the admin payload omits it", () => {
  const view = toAdminDashboardView(
    {
      ...admin,
      user: { ...admin.user, email: "" },
    },
    user,
    { locale: "en-US", timeZone: "UTC" }
  );

  assert.equal(view.email, "admin@strus.example");
});

test("an invalid grant date renders a safe placeholder", () => {
  assert.equal(formatAdminDate("not-a-date"), "Unknown");
});

test("date formatting is deterministic for a fixed timezone", () => {
  assert.equal(
    formatAdminDate("2026-12-31T23:30:00.000Z", {
      locale: "en-GB",
      timeZone: "UTC",
    }),
    "31 Dec 2026"
  );
});
