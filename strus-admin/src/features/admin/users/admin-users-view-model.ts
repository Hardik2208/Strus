import {
  getAdminErrorMessage,
  normalizeApiError,
} from "../../../lib/api/api-error";
import type { PlatformAdminRole } from "../types/platform-admin.types";
import type { StatusBadgeTone } from "../../../components/ui/StatusBadge";
import {
  USER_STATUS_LABELS,
  VERIFICATION_LEVEL_LABELS,
  isUserStatus,
  type AdminUserListItem,
  type UserStatus,
  type VerificationLevel,
} from "./types/admin-user.types";

export type UsersEmptyState = "no-users" | "no-matches" | null;

export interface UsersSearchState {
  q: string;
  status: UserStatus | "";
  cursor: string;
}

export interface UserActionAvailability {
  canSuspend: boolean;
  canReactivate: boolean;
  message: string | null;
}

export function canReadUsers(
  role: PlatformAdminRole
): boolean {
  return (
    role === "PLATFORM_SUPER_ADMIN" ||
    role === "PLATFORM_ADMIN"
  );
}

export function canManageUsers(
  role: PlatformAdminRole
): boolean {
  return role === "PLATFORM_SUPER_ADMIN";
}

export function formatUserStatus(status: UserStatus): string {
  return USER_STATUS_LABELS[status];
}

export function formatVerificationLevel(
  level: VerificationLevel
): string {
  return VERIFICATION_LEVEL_LABELS[level];
}

export function getUserStatusTone(
  status: UserStatus
): StatusBadgeTone {
  if (status === "ACTIVE") return "success";
  if (status === "SUSPENDED") return "warning";
  return "danger";
}

export function formatUserDate(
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

export function formatUserDateTime(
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
    hour: "2-digit",
    minute: "2-digit",
    timeZone: options.timeZone,
  }).format(date);
}

export function getUserDisplayName(
  user: Pick<AdminUserListItem, "id" | "email" | "profile">
): string {
  return (
    user.profile?.fullName ||
    user.profile?.username ||
    user.email ||
    user.id
  );
}

export function getUserInitials(
  user: Pick<AdminUserListItem, "email" | "profile">
): string {
  const name = user.profile?.fullName?.trim();

  if (name) {
    const parts = name.split(/\s+/).filter(Boolean);

    return parts
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join("");
  }

  return user.email.charAt(0).toUpperCase() || "U";
}

export function buildUsersSearchParams(
  state: UsersSearchState
): URLSearchParams {
  const params = new URLSearchParams();
  const q = state.q.trim();

  if (q) {
    params.set("q", q);
  }

  if (state.status) {
    params.set("status", state.status);
  }

  if (state.cursor) {
    params.set("cursor", state.cursor);
  }

  return params;
}

export function parseUsersSearchParams(
  params: URLSearchParams
): UsersSearchState {
  const statusValue = params.get("status") ?? "";

  return {
    q: params.get("q") ?? "",
    status: isUserStatus(statusValue) ? statusValue : "",
    cursor: params.get("cursor") ?? "",
  };
}

export function getUsersEmptyState(input: {
  itemCount: number;
  hasQuery: boolean;
  hasStatusFilter: boolean;
}): UsersEmptyState {
  if (input.itemCount > 0) {
    return null;
  }

  return input.hasQuery || input.hasStatusFilter
    ? "no-matches"
    : "no-users";
}

export function getUserActionAvailability(
  status: UserStatus,
  canManage: boolean
): UserActionAvailability {
  if (!canManage) {
    return {
      canSuspend: false,
      canReactivate: false,
      message:
        "Only an active platform super administrator can change account status.",
    };
  }

  if (status === "ACTIVE") {
    return {
      canSuspend: true,
      canReactivate: false,
      message: null,
    };
  }

  if (status === "SUSPENDED") {
    return {
      canSuspend: false,
      canReactivate: true,
      message: null,
    };
  }

  return {
    canSuspend: false,
    canReactivate: false,
    message: "Deleted accounts cannot be suspended or reactivated.",
  };
}

export function isActionSubmittable(
  reason: string,
  isSubmitting: boolean
): boolean {
  return !isSubmitting && reason.trim().length > 0;
}

export function getUserActionErrorMessage(
  error: unknown
): string {
  const normalized = normalizeApiError(error);

  if (normalized.code === "PLATFORM_INVALID_TRANSITION") {
    return normalized.message;
  }

  if (normalized.code === "PLATFORM_USER_NOT_ELIGIBLE") {
    return normalized.message;
  }

  return getAdminErrorMessage(error);
}

export function formatCount(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

export function getUsersPageLabel(
  previousCursorCount: number
): string {
  return `Page ${Math.max(previousCursorCount, 1)}`;
}
