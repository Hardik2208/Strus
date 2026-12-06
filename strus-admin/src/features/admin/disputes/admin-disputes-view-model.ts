import type { StatusBadgeTone } from "../../../components/ui/StatusBadge";
import type { PlatformAdminRole } from "../types/platform-admin.types";
import {
  DISPUTE_ORIGIN_LABELS,
  DISPUTE_STATUS_LABELS,
  isDisputeOrigin,
  isDisputeStatus,
  type AdminDisputeUser,
  type DisputeOrigin,
  type DisputeStatus,
} from "./types/admin-dispute.types";

export interface DisputesSearchState {
  q: string;
  status: DisputeStatus | "";
  origin: DisputeOrigin | "";
  cursor: string;
}

export interface DisputeReviewAvailability {
  canBeginReview: boolean;
  message: string | null;
}

/**
 * Every active platform administrator may read the dispute queue. The
 * backend resolves the active PlatformAdmin row on each request.
 */
export function canReadDisputes(
  _role: PlatformAdminRole
): boolean {
  return true;
}

export function formatDisputeStatus(
  status: DisputeStatus
): string {
  return DISPUTE_STATUS_LABELS[status];
}

export function formatDisputeOrigin(
  origin: DisputeOrigin
): string {
  return DISPUTE_ORIGIN_LABELS[origin];
}

export function getDisputeStatusTone(
  status: DisputeStatus
): StatusBadgeTone {
  if (status === "OPEN") return "warning";
  if (status === "UNDER_REVIEW") return "info";
  if (status === "RESOLUTION_PROPOSED") return "info";
  return "neutral";
}

export function formatDisputeDate(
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

export function formatDisputeDateTime(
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

export function getDisputeUserDisplayName(
  user: AdminDisputeUser
): string {
  return (
    user.profile?.fullName ||
    user.profile?.username ||
    user.email ||
    user.id
  );
}

export function getDisputeUserInitials(
  user: AdminDisputeUser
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

export function buildDisputesSearchParams(
  state: DisputesSearchState
): URLSearchParams {
  const params = new URLSearchParams();
  const q = state.q.trim();

  if (q) {
    params.set("q", q);
  }

  if (state.status) {
    params.set("status", state.status);
  }

  if (state.origin) {
    params.set("origin", state.origin);
  }

  if (state.cursor) {
    params.set("cursor", state.cursor);
  }

  return params;
}

export function parseDisputesSearchParams(
  params: URLSearchParams
): DisputesSearchState {
  const statusValue = params.get("status") ?? "";
  const originValue = params.get("origin") ?? "";

  return {
    q: params.get("q") ?? "",
    status: isDisputeStatus(statusValue) ? statusValue : "",
    origin: isDisputeOrigin(originValue)
      ? originValue
      : "",
    cursor: params.get("cursor") ?? "",
  };
}

export function getDisputeReviewAvailability(
  status: DisputeStatus
): DisputeReviewAvailability {
  if (status === "OPEN") {
    return {
      canBeginReview: true,
      message: null,
    };
  }

  return {
    canBeginReview: false,
    message:
      "Only disputes in OPEN status can begin review. Ruling publication and continuation remain blocked until the business rules are approved.",
  };
}

export function formatBytes(value: number): string {
  if (!Number.isFinite(value) || value < 0) {
    return "—";
  }

  if (value < 1024) {
    return `${value} B`;
  }

  const units = ["KB", "MB", "GB"];
  let size = value / 1024;
  let unitIndex = 0;

  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024;
    unitIndex += 1;
  }

  return `${size.toFixed(size >= 10 ? 0 : 1)} ${
    units[unitIndex]
  }`;
}

export function getDisputesPageLabel(
  previousCursorCount: number
): string {
  return `Page ${Math.max(previousCursorCount, 1)}`;
}
