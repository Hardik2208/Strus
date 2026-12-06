import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const invitationsMenuPath = fileURLToPath(
  new URL(
    "../src/components/invitations/InvitationsMenu.tsx",
    import.meta.url
  )
);

const notificationBellPath = fileURLToPath(
  new URL(
    "../src/features/events/components/NotificationBell.tsx",
    import.meta.url
  )
);

const topHeaderPath = fileURLToPath(
  new URL(
    "../src/components/navigation/TopHeader.tsx",
    import.meta.url
  )
);

function read(path: string): string {
  return readFileSync(path, "utf-8");
}

test("invitations and notifications use distinct icons", () => {
  const invitations = read(invitationsMenuPath);
  const notifications = read(notificationBellPath);

  // Invitations must not use the Bell icon.
  assert.ok(
    !invitations.includes("Bell"),
    "InvitationsMenu must not use the Bell icon"
  );

  // Invitations should use a distinct icon (Mail).
  assert.ok(
    invitations.includes("Mail"),
    "InvitationsMenu should use the Mail icon"
  );

  // Notifications keep the Bell icon.
  assert.ok(
    notifications.includes("Bell"),
    "NotificationBell must keep the Bell icon"
  );
});

test("both invitation and notification access remain in the header", () => {
  const header = read(topHeaderPath);

  assert.ok(
    header.includes("InvitationsMenu"),
    "TopHeader must render InvitationsMenu"
  );
  assert.ok(
    header.includes("NotificationBell"),
    "TopHeader must render NotificationBell"
  );
});

test("invitations menu preserves accessibility attributes", () => {
  const invitations = read(invitationsMenuPath);

  assert.ok(
    invitations.includes('aria-label="View Invitations"'),
    "InvitationsMenu must have an accessible label"
  );
  assert.ok(
    invitations.includes("aria-expanded"),
    "InvitationsMenu must expose aria-expanded"
  );
  assert.ok(
    invitations.includes("aria-haspopup"),
    "InvitationsMenu must expose aria-haspopup"
  );
});

test("notification bell preserves accessibility attributes", () => {
  const notifications = read(notificationBellPath);

  assert.ok(
    notifications.includes("aria-label"),
    "NotificationBell must have an accessible label"
  );
  assert.ok(
    notifications.includes("aria-expanded"),
    "NotificationBell must expose aria-expanded"
  );
  assert.ok(
    notifications.includes("aria-haspopup"),
    "NotificationBell must expose aria-haspopup"
  );
});

test("invitations menu preserves unread badge and empty state", () => {
  const invitations = read(invitationsMenuPath);

  assert.ok(
    invitations.includes("totalInvites"),
    "InvitationsMenu must compute a total invitation count"
  );
  assert.ok(
    invitations.includes("No pending invitations"),
    "InvitationsMenu must preserve its empty state"
  );
});

test("notification bell preserves unread count and error handling", () => {
  const notifications = read(notificationBellPath);

  assert.ok(
    notifications.includes("useUnreadCount"),
    "NotificationBell must load unread counts"
  );
  assert.ok(
    notifications.includes("isError"),
    "NotificationBell must handle error state"
  );
  assert.ok(
    notifications.includes("isLoading"),
    "NotificationBell must handle loading state"
  );
});
