export const PLATFORM_AUDIT_ACTIONS = [
  "ADMIN_BOOTSTRAPPED",
  "ADMIN_PROVISIONED",
  "ADMIN_OWNER_DESIGNATED",
  "ADMIN_ROLE_CHANGED",
  "ADMIN_SUSPENDED",
  "ADMIN_RESTORED",
  "ADMIN_REVOKED",
  "ADMIN_REGRANTED",
  "USER_SUSPENDED",
  "USER_REACTIVATED",
] as const;

export type PlatformAuditAction =
  (typeof PLATFORM_AUDIT_ACTIONS)[number];

export const PLATFORM_AUDIT_ACTION_LABELS: Record<
  PlatformAuditAction,
  string
> = {
  ADMIN_BOOTSTRAPPED: "Administrator bootstrapped",
  ADMIN_PROVISIONED: "Administrator provisioned",
  ADMIN_OWNER_DESIGNATED: "Primary owner designated",
  ADMIN_ROLE_CHANGED: "Administrator role changed",
  ADMIN_SUSPENDED: "Administrator suspended",
  ADMIN_RESTORED: "Administrator restored",
  ADMIN_REVOKED: "Administrator revoked",
  ADMIN_REGRANTED: "Administrator regranted",
  USER_SUSPENDED: "User suspended",
  USER_REACTIVATED: "User reactivated",
};

export const PLATFORM_AUDIT_ACTOR_TYPES = [
  "PLATFORM_ADMIN",
  "CLI_OPERATOR",
  "SYSTEM",
] as const;

export type PlatformAuditActorType =
  (typeof PLATFORM_AUDIT_ACTOR_TYPES)[number];

export const PLATFORM_AUDIT_ACTOR_TYPE_LABELS: Record<
  PlatformAuditActorType,
  string
> = {
  PLATFORM_ADMIN: "Platform administrator",
  CLI_OPERATOR: "CLI operator",
  SYSTEM: "System",
};

export const PLATFORM_AUDIT_SOURCES = [
  "ADMIN_API",
  "PROVISIONING_CLI",
  "SYSTEM_JOB",
] as const;

export type PlatformAuditSource =
  (typeof PLATFORM_AUDIT_SOURCES)[number];

export const PLATFORM_AUDIT_SOURCE_LABELS: Record<
  PlatformAuditSource,
  string
> = {
  ADMIN_API: "Admin API",
  PROVISIONING_CLI: "Provisioning CLI",
  SYSTEM_JOB: "System job",
};

export interface AdminAuditProfile {
  username: string;
  firstName: string;
  lastName: string;
  fullName: string;
}

export interface AdminAuditAdminSummary {
  id: string;
  role: string;
  status: string;
  user: {
    id: string;
    email: string;
    profile: AdminAuditProfile | null;
  };
}

export interface AdminAuditItem {
  id: string;
  actorType: PlatformAuditActorType;
  actorAdminId: string | null;
  declaredOperator: string | null;
  source: PlatformAuditSource;
  targetAdminId: string | null;
  targetUserId: string | null;
  action: PlatformAuditAction;
  metadata: Record<string, unknown> | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
  actorAdmin: AdminAuditAdminSummary | null;
  targetAdmin: AdminAuditAdminSummary | null;
}

export interface AdminAuditListResponse {
  items: AdminAuditItem[];
  nextCursor: string | null;
  hasMore: boolean;
}

export interface AdminAuditListQuery {
  action?: PlatformAuditAction;
  actorType?: PlatformAuditActorType;
  source?: PlatformAuditSource;
  actorAdminId?: string;
  targetAdminId?: string;
  targetUserId?: string;
  from?: string;
  to?: string;
  cursor?: string;
  limit?: number;
}

export function isPlatformAuditAction(
  value: string
): value is PlatformAuditAction {
  return (
    PLATFORM_AUDIT_ACTIONS as readonly string[]
  ).includes(value);
}

export function isPlatformAuditActorType(
  value: string
): value is PlatformAuditActorType {
  return (
    PLATFORM_AUDIT_ACTOR_TYPES as readonly string[]
  ).includes(value);
}

export function isPlatformAuditSource(
  value: string
): value is PlatformAuditSource {
  return (
    PLATFORM_AUDIT_SOURCES as readonly string[]
  ).includes(value);
}
