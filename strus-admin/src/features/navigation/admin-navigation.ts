import {
  Activity,
  LayoutDashboard,
  Scale,
  ScrollText,
  ShieldCheck,
  Users,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

import type { PlatformAdminRole } from "../../features/admin/types/platform-admin.types";

export type AdminNavigationKey =
  | "dashboard"
  | "statistics"
  | "users"
  | "disputes"
  | "administrators"
  | "audit-logs";

export interface AdminNavigationItem {
  key: AdminNavigationKey;
  label: string;
  path: string;
  description: string;
  icon: LucideIcon;
  available: boolean;
  /**
   * Optional role gate for future modules. Undefined means module-level
   * permissions are not defined yet. The backend remains the security
   * boundary. Populate this only when a later phase defines and enforces the
   * matching backend permission.
   */
  requiredRoles?: readonly PlatformAdminRole[];
  /**
   * When true, the item is only visible to the designated primary platform
   * owner, not to every administrator with a matching role. Backend
   * authorisation remains mandatory regardless of navigation visibility.
   */
  requirePrimaryOwner?: boolean;
}

export const ADMIN_NAVIGATION: readonly AdminNavigationItem[] = [
  {
    key: "dashboard",
    label: "Dashboard",
    path: "/",
    description: "Administrator identity and console overview.",
    icon: LayoutDashboard,
    available: true,
  },
  {
    key: "statistics",
    label: "Statistics",
    path: "/statistics",
    description: "Platform-wide business and operational statistics.",
    icon: Activity,
    available: true,
  },
  {
    key: "users",
    label: "Users",
    path: "/users",
    description: "Search accounts and manage access.",
    icon: Users,
    available: true,
    requiredRoles: [
      "PLATFORM_SUPER_ADMIN",
      "PLATFORM_ADMIN",
    ],
  },
  {
    key: "disputes",
    label: "Disputes",
    path: "/disputes",
    description: "Triage disputes and inspect execution evidence.",
    icon: Scale,
    available: true,
    requiredRoles: [
      "PLATFORM_SUPER_ADMIN",
      "PLATFORM_ADMIN",
      "PLATFORM_REVIEWER",
    ],
  },
  {
    key: "administrators",
    label: "Administrators",
    path: "/administrators",
    description: "Platform administrator provisioning and transitions.",
    icon: ShieldCheck,
    available: true,
    requiredRoles: ["PLATFORM_SUPER_ADMIN"],
    requirePrimaryOwner: true,
  },
  {
    key: "audit-logs",
    label: "Audit Logs",
    path: "/audit-logs",
    description: "Read-only platform administration audit history.",
    icon: ScrollText,
    available: true,
    requiredRoles: [
      "PLATFORM_SUPER_ADMIN",
      "PLATFORM_ADMIN",
    ],
  },
];

export function canAccessNavigationItem(
  role: PlatformAdminRole,
  item: AdminNavigationItem,
  isPrimaryOwner?: boolean
): boolean {
  if (item.requirePrimaryOwner && !isPrimaryOwner) {
    return false;
  }

  if (!item.requiredRoles) {
    return true;
  }

  return item.requiredRoles.includes(role);
}

export function getVisibleNavigationItems(
  role: PlatformAdminRole,
  isPrimaryOwner?: boolean
): AdminNavigationItem[] {
  return ADMIN_NAVIGATION.filter((item) =>
    canAccessNavigationItem(role, item, isPrimaryOwner)
  );
}

export function getNavigationItem(
  key: AdminNavigationKey
): AdminNavigationItem | undefined {
  return ADMIN_NAVIGATION.find((item) => item.key === key);
}
