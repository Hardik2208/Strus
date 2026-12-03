import {
  PLATFORM_ADMIN_ROLE_LABELS,
  PLATFORM_ADMIN_STATUS_LABELS,
  type PlatformAdminRole,
  type PlatformAdminStatus,
} from "../../features/admin/types/platform-admin.types";
import type {
  AuthenticatedUser,
} from "../../features/auth/types/admin-auth.types";
import type { PlatformAdminMe } from "../../features/admin/types/platform-admin.types";

export interface AdminDashboardView {
  email: string;
  roleLabel: string;
  statusLabel: string;
  administratorId: string;
  accountId: string;
  grantedOn: string;
  sessionId: string;
}

export function formatAdminRole(role: PlatformAdminRole): string {
  return PLATFORM_ADMIN_ROLE_LABELS[role];
}

export function formatAdminStatus(
  status: PlatformAdminStatus
): string {
  return PLATFORM_ADMIN_STATUS_LABELS[status];
}

export type AdminStatusTone = "success" | "warning" | "danger";

export function getAdminStatusTone(
  status: PlatformAdminStatus
): AdminStatusTone {
  if (status === "ACTIVE") return "success";
  if (status === "SUSPENDED") return "warning";
  return "danger";
}

export function formatAdminDate(
  value: string,
  options: {
    locale?: string;
    timeZone?: string;
  } = {}
): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Unknown";
  }

  return new Intl.DateTimeFormat(options.locale ?? "en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: options.timeZone,
  }).format(date);
}

export function toAdminDashboardView(
  admin: PlatformAdminMe,
  user: AuthenticatedUser,
  options: {
    locale?: string;
    timeZone?: string;
  } = {}
): AdminDashboardView {
  return {
    email: admin.user.email || user.email,
    roleLabel: formatAdminRole(admin.role),
    statusLabel: formatAdminStatus(admin.status),
    administratorId: admin.id,
    accountId: admin.userId,
    grantedOn: formatAdminDate(admin.createdAt, options),
    sessionId: user.sessionId,
  };
}
