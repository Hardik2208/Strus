import type { StatusBadgeTone } from "../../../components/ui/StatusBadge";
import type { PlatformAdminRole } from "../types/platform-admin.types";
import {
  PLATFORM_AUDIT_ACTION_LABELS,
  PLATFORM_AUDIT_ACTOR_TYPE_LABELS,
  PLATFORM_AUDIT_SOURCE_LABELS,
  isPlatformAuditAction,
  isPlatformAuditActorType,
  isPlatformAuditSource,
  type AdminAuditItem,
  type PlatformAuditAction,
  type PlatformAuditActorType,
  type PlatformAuditSource,
} from "./types/admin-audit.types";

export interface AuditSearchState {
  action: PlatformAuditAction | "";
  actorType: PlatformAuditActorType | "";
  source: PlatformAuditSource | "";
  from: string;
  to: string;
  cursor: string;
}

export function canReadAudit(
  role: PlatformAdminRole
): boolean {
  return (
    role === "PLATFORM_SUPER_ADMIN" ||
    role === "PLATFORM_ADMIN"
  );
}

export function formatAuditAction(
  action: PlatformAuditAction
): string {
  return PLATFORM_AUDIT_ACTION_LABELS[action];
}

export function formatAuditActorType(
  actorType: PlatformAuditActorType
): string {
  return PLATFORM_AUDIT_ACTOR_TYPE_LABELS[actorType];
}

export function formatAuditSource(
  source: PlatformAuditSource
): string {
  return PLATFORM_AUDIT_SOURCE_LABELS[source];
}

export function getAuditActionTone(
  action: PlatformAuditAction
): StatusBadgeTone {
  if (
    action === "ADMIN_REVOKED" ||
    action === "ADMIN_SUSPENDED" ||
    action === "USER_SUSPENDED"
  ) {
    return "danger";
  }

  if (
    action === "ADMIN_RESTORED" ||
    action === "ADMIN_REGRANTED" ||
    action === "USER_REACTIVATED"
  ) {
    return "success";
  }

  if (
    action === "ADMIN_ROLE_CHANGED" ||
    action === "ADMIN_OWNER_DESIGNATED"
  ) {
    return "info";
  }

  return "neutral";
}

export function formatAuditDateTime(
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
    second: "2-digit",
    timeZone: options.timeZone,
  }).format(date);
}

export function getAuditActorLabel(
  item: AdminAuditItem
): string {
  if (item.actorAdmin) {
    const profile = item.actorAdmin.user.profile;

    return (
      profile?.fullName ||
      profile?.username ||
      item.actorAdmin.user.email
    );
  }

  if (item.declaredOperator) {
    return `CLI: ${item.declaredOperator}`;
  }

  return "System";
}

export function getAuditTargetLabel(
  item: AdminAuditItem
): string {
  if (item.targetAdmin) {
    const profile = item.targetAdmin.user.profile;

    return (
      profile?.fullName ||
      profile?.username ||
      item.targetAdmin.user.email
    );
  }

  if (item.targetUserId) {
    return item.targetUserId;
  }

  return "—";
}

export function buildAuditSearchParams(
  state: AuditSearchState
): URLSearchParams {
  const params = new URLSearchParams();

  if (state.action) {
    params.set("action", state.action);
  }

  if (state.actorType) {
    params.set("actorType", state.actorType);
  }

  if (state.source) {
    params.set("source", state.source);
  }

  if (state.from) {
    params.set("from", state.from);
  }

  if (state.to) {
    params.set("to", state.to);
  }

  if (state.cursor) {
    params.set("cursor", state.cursor);
  }

  return params;
}

export function parseAuditSearchParams(
  params: URLSearchParams
): AuditSearchState {
  const actionValue = params.get("action") ?? "";
  const actorTypeValue = params.get("actorType") ?? "";
  const sourceValue = params.get("source") ?? "";

  return {
    action: isPlatformAuditAction(actionValue)
      ? actionValue
      : "",
    actorType: isPlatformAuditActorType(actorTypeValue)
      ? actorTypeValue
      : "",
    source: isPlatformAuditSource(sourceValue)
      ? sourceValue
      : "",
    from: params.get("from") ?? "",
    to: params.get("to") ?? "",
    cursor: params.get("cursor") ?? "",
  };
}

export function toAuditDateBound(
  value: string,
  boundary: "start" | "end"
): string | undefined {
  if (!value) {
    return undefined;
  }

  const suffix =
    boundary === "start" ? "T00:00:00.000Z" : "T23:59:59.999Z";
  const date = new Date(`${value}${suffix}`);

  return Number.isNaN(date.getTime())
    ? undefined
    : date.toISOString();
}

export function stringifyAuditMetadata(
  metadata: Record<string, unknown> | null
): string {
  if (!metadata) {
    return "—";
  }

  try {
    return JSON.stringify(metadata, null, 2);
  } catch {
    return String(metadata);
  }
}

export function getAuditPageLabel(
  previousCursorCount: number
): string {
  return `Page ${Math.max(previousCursorCount, 1)}`;
}
