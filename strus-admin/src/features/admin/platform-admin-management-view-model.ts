import {
  getAdminErrorMessage,
  normalizeApiError,
} from "../../lib/api/api-error";
import type { PlatformAdminRole } from "./types/platform-admin.types";
import type { StatusBadgeTone } from "../../components/ui/StatusBadge";
import {
  PLATFORM_ADMIN_ROLE_LABELS,
  PLATFORM_ADMIN_STATUS_LABELS,
  isPlatformAdminRole,
  isPlatformAdminStatus,
  type PlatformAdminStatus,
} from "./types/platform-admin.types";
import type {
  AdministratorActionAvailability,
  PlatformAdminListItem,
} from "./types/platform-admin-management.types";
import { getAdministratorActionAvailability } from "./types/platform-admin-management.types";

export interface AdministratorsSearchState {
  q: string;
  role: PlatformAdminRole | "";
  status: PlatformAdminStatus | "";
  cursor: string;
}

export function canManageAdministrators(
  role: PlatformAdminRole,
  isPrimaryOwner: boolean
): boolean {
  return isPrimaryOwner && role === "PLATFORM_SUPER_ADMIN";
}

export function formatAdministratorRole(role: PlatformAdminRole): string {
  return PLATFORM_ADMIN_ROLE_LABELS[role];
}

export function formatAdministratorStatus(
  status: PlatformAdminStatus
): string {
  return PLATFORM_ADMIN_STATUS_LABELS[status];
}

export function getAdministratorStatusTone(
  status: PlatformAdminStatus
): StatusBadgeTone {
  if (status === "ACTIVE") return "success";
  if (status === "SUSPENDED") return "warning";
  return "danger";
}

export function formatAdministratorDate(
  value: string | null,
  options: {
    locale?: string;
    timeZone?: string;
  } = {}
): string {
  if (!value) {
    return "—";
  }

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

export function getAdministratorDisplayName(
  administrator: Pick<
    PlatformAdminListItem,
    "userId" | "user"
  > & { userId: string; user: { email: string; profile: { fullName: string | null; username: string | null } | null } }
): string {
  return (
    administrator.user.profile?.fullName ||
    administrator.user.profile?.username ||
    administrator.user.email ||
    administrator.userId
  );
}

export function getAdministratorInitials(
  administrator: Pick<
    PlatformAdminListItem,
    "userId" | "user"
  > & { userId: string; user: { email: string; profile: { fullName: string | null } | null } }
): string {
  const name = administrator.user.profile?.fullName?.trim();

  if (name) {
    const parts = name.split(/\s+/).filter(Boolean);

    return parts
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join("");
  }

  return administrator.user.email.charAt(0).toUpperCase() || "U";
}

export function buildAdministratorsSearchParams(
  state: AdministratorsSearchState
): URLSearchParams {
  const params = new URLSearchParams();
  const q = state.q.trim();

  if (q) {
    params.set("q", q);
  }

  if (state.role) {
    params.set("role", state.role);
  }

  if (state.status) {
    params.set("status", state.status);
  }

  if (state.cursor) {
    params.set("cursor", state.cursor);
  }

  return params;
}

export function parseAdministratorsSearchParams(
  params: URLSearchParams
): AdministratorsSearchState {
  const roleValue = params.get("role") ?? "";
  const statusValue = params.get("status") ?? "";

  return {
    q: params.get("q") ?? "",
    role: isPlatformAdminRole(roleValue) ? roleValue : "",
    status: isPlatformAdminStatus(statusValue) ? statusValue : "",
    cursor: params.get("cursor") ?? "",
  };
}

export function getAdministratorsEmptyState(input: {
  itemCount: number;
  hasQuery: boolean;
  hasRoleFilter: boolean;
  hasStatusFilter: boolean;
}): "no-administrators" | "no-matches" | null {
  if (input.itemCount > 0) {
    return null;
  }

  return input.hasQuery || input.hasRoleFilter || input.hasStatusFilter
    ? "no-matches"
    : "no-administrators";
}

export function getAdministratorActionErrorMessage(
  error: unknown
): string {
  const normalized = normalizeApiError(error);

  if (normalized.code === "PLATFORM_PRIMARY_OWNER_REQUIRED") {
    return "Only the designated primary platform owner can perform this operation.";
  }

  if (normalized.code === "PLATFORM_PRIMARY_OWNER_PROTECTED") {
    return "The primary platform owner is protected and cannot be modified.";
  }

  if (normalized.code === "PLATFORM_ROLE_NOT_ASSIGNABLE") {
    return "Platform super administrator cannot be assigned through this operation.";
  }

  if (normalized.code === "PLATFORM_SELF_ACTION_FORBIDDEN") {
    return "Administrators cannot perform this action on themselves.";
  }

  if (normalized.code === "PLATFORM_LAST_SUPER_ADMIN") {
    return "The last active super administrator cannot be changed.";
  }

  if (normalized.code === "PLATFORM_USER_NOT_ELIGIBLE") {
    return normalized.message;
  }

  if (normalized.code === "PLATFORM_INVALID_TRANSITION") {
    return normalized.message;
  }

  if (normalized.code === "PLATFORM_PROVISIONING_REFUSED") {
    return normalized.message;
  }

  return getAdminErrorMessage(error);
}

export function isActionSubmittable(
  reason: string,
  isSubmitting: boolean
): boolean {
  return !isSubmitting && reason.trim().length > 0;
}

export function getAdministratorsPageLabel(
  previousCursorCount: number
): string {
  return `Page ${Math.max(previousCursorCount, 1)}`;
}

export type { AdministratorActionAvailability, PlatformAdminListItem };
export { getAdministratorActionAvailability };
