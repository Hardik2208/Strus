export const PLATFORM_ADMIN_ROLES = [
  "PLATFORM_SUPER_ADMIN",
  "PLATFORM_ADMIN",
  "PLATFORM_REVIEWER",
] as const;

export type PlatformAdminRole =
  (typeof PLATFORM_ADMIN_ROLES)[number];

export const PLATFORM_ADMIN_STATUSES = [
  "ACTIVE",
  "SUSPENDED",
  "REVOKED",
] as const;

export type PlatformAdminStatus =
  (typeof PLATFORM_ADMIN_STATUSES)[number];

/**
 * Mirrors GET /api/v1/admin/me.
 *
 * This is deliberately a local contract type rather than an import from
 * strus-backend. The admin application remains independently buildable, and
 * the backend mapper is the authority for the payload shape.
 */
export interface PlatformAdminMe {
  id: string;
  userId: string;
  role: PlatformAdminRole;
  status: PlatformAdminStatus;
  isPrimaryOwner: boolean;
  createdAt: string;
  user: {
    id: string;
    email: string;
  };
}

export const PLATFORM_ADMIN_ROLE_LABELS: Record<
  PlatformAdminRole,
  string
> = {
  PLATFORM_SUPER_ADMIN: "Super administrator",
  PLATFORM_ADMIN: "Administrator",
  PLATFORM_REVIEWER: "Reviewer",
};

export const PLATFORM_ADMIN_STATUS_LABELS: Record<
  PlatformAdminStatus,
  string
> = {
  ACTIVE: "Active",
  SUSPENDED: "Suspended",
  REVOKED: "Revoked",
};

export function isPlatformAdminRole(
  value: string
): value is PlatformAdminRole {
  return (PLATFORM_ADMIN_ROLES as readonly string[]).includes(value);
}

export function isPlatformAdminStatus(
  value: string
): value is PlatformAdminStatus {
  return (PLATFORM_ADMIN_STATUSES as readonly string[]).includes(value);
}
