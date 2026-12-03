import type {
  PlatformAdminRole,
  PlatformAdminStatus,
} from "./platform-admin.types";

export interface PlatformAdminListItem {
  id: string;
  userId: string;
  role: PlatformAdminRole;
  status: PlatformAdminStatus;
  isPrimaryOwner: boolean;
  createdById: string | null;
  suspendedAt: string | null;
  revokedAt: string | null;
  lastRoleChangedAt: string | null;
  createdAt: string;
  updatedAt: string;
  user: {
    id: string;
    email: string;
    status: string;
    verificationLevel: string;
    profileCompleted: boolean;
    lastLoginAt: string | null;
    createdAt: string;
    deletedAt: string | null;
    profile: {
      username: string;
      firstName: string;
      lastName: string;
      fullName: string;
      avatarUrl: string | null;
    } | null;
  };
}

export interface PlatformAdminDetail extends PlatformAdminListItem {
  counts: {
    sessions: number;
    workspaceMemberships: number;
    ownedWorkspaces: number;
  };
  auditHistory: Array<{
    id: string;
    action: string;
    actorType: string;
    actorAdminId: string | null;
    declaredOperator: string | null;
    source: string;
    targetAdminId: string | null;
    targetUserId: string | null;
    metadata: unknown;
    requestId: string | null;
    createdAt: string;
  }>;
}

export interface PlatformAdminCandidate {
  id: string;
  email: string;
  status: string;
  verificationLevel: string;
  deletedAt: string | null;
  createdAt: string;
  profileCompleted: boolean;
  profile: {
    username: string;
    firstName: string;
    lastName: string;
    fullName: string;
    avatarUrl: string | null;
  } | null;
  platformAdmin: {
    id: string;
    role: PlatformAdminRole;
    status: PlatformAdminStatus;
    isPrimaryOwner: boolean;
  } | null;
}

export interface PlatformAdminListResponse {
  items: PlatformAdminListItem[];
  nextCursor: string | null;
  hasMore: boolean;
}

export interface CreatePlatformAdminInput {
  userId?: string;
  email?: string;
  role: PlatformAdminRole;
  reason: string;
}

export interface ChangePlatformAdminRoleInput {
  role: PlatformAdminRole;
  reason: string;
}

export interface PlatformAdminActionInput {
  reason: string;
}

export interface RegrantPlatformAdminInput {
  role: PlatformAdminRole;
  reason: string;
}

export const PLATFORM_ADMIN_MANAGEMENT_ROLES = [
  "PLATFORM_ADMIN",
  "PLATFORM_REVIEWER",
] as const;

export type PlatformAdminManagementRole =
  (typeof PLATFORM_ADMIN_MANAGEMENT_ROLES)[number];

export function isPlatformAdminManagementRole(
  value: string
): value is PlatformAdminManagementRole {
  return (PLATFORM_ADMIN_MANAGEMENT_ROLES as readonly string[]).includes(
    value
  );
}

export interface AdministratorActionAvailability {
  canChangeRole: boolean;
  canSuspend: boolean;
  canRestore: boolean;
  canRevoke: boolean;
  canRegrant: boolean;
  message: string | null;
}

export function getAdministratorActionAvailability(
  administrator: PlatformAdminListItem,
  actorIsPrimaryOwner: boolean
): AdministratorActionAvailability {
  if (!actorIsPrimaryOwner) {
    return {
      canChangeRole: false,
      canSuspend: false,
      canRestore: false,
      canRevoke: false,
      canRegrant: false,
      message:
        "Only the designated primary platform owner can manage administrators.",
    };
  }

  if (administrator.isPrimaryOwner) {
    return {
      canChangeRole: false,
      canSuspend: false,
      canRestore: false,
      canRevoke: false,
      canRegrant: false,
      message:
        "The primary platform owner is protected and cannot be modified.",
    };
  }

  if (administrator.status === "ACTIVE") {
    return {
      canChangeRole: true,
      canSuspend: true,
      canRestore: false,
      canRevoke: true,
      canRegrant: false,
      message: null,
    };
  }

  if (administrator.status === "SUSPENDED") {
    return {
      canChangeRole: false,
      canSuspend: false,
      canRestore: true,
      canRevoke: false,
      canRegrant: false,
      message: null,
    };
  }

  if (administrator.status === "REVOKED") {
    return {
      canChangeRole: false,
      canSuspend: false,
      canRestore: false,
      canRevoke: false,
      canRegrant: true,
      message: null,
    };
  }

  return {
    canChangeRole: false,
    canSuspend: false,
    canRestore: false,
    canRevoke: false,
    canRegrant: false,
    message: "This administrator cannot be modified.",
  };
}
