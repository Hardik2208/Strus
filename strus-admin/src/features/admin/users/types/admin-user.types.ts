export const USER_STATUSES = [
  "ACTIVE",
  "SUSPENDED",
  "DELETED",
] as const;

export type UserStatus = (typeof USER_STATUSES)[number];

export const VERIFICATION_LEVELS = [
  "EMAIL",
  "PHONE",
  "KYC",
] as const;

export type VerificationLevel =
  (typeof VERIFICATION_LEVELS)[number];

export const USER_STATUS_LABELS: Record<UserStatus, string> = {
  ACTIVE: "Active",
  SUSPENDED: "Suspended",
  DELETED: "Deleted",
};

export const VERIFICATION_LEVEL_LABELS: Record<
  VerificationLevel,
  string
> = {
  EMAIL: "Email",
  PHONE: "Phone",
  KYC: "KYC",
};

export interface AdminUserProfile {
  username: string;
  firstName: string;
  lastName: string;
  fullName: string;
  avatarUrl: string | null;
}

export interface AdminUserListItem {
  id: string;
  email: string;
  status: UserStatus;
  verificationLevel: VerificationLevel;
  profileCompleted: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  profile: AdminUserProfile | null;
}

export interface AdminUserDetail extends AdminUserListItem {
  passwordChangedAt: string | null;
  counts: {
    workspaceMemberships: number;
    ownedWorkspaces: number;
    projects: number;
    activeSessions: number;
  };
}

export interface AdminUserListResponse {
  items: AdminUserListItem[];
  nextCursor: string | null;
  hasMore: boolean;
}

export interface AdminUserListQuery {
  q?: string;
  status?: UserStatus;
  cursor?: string;
  limit?: number;
}

export interface AdminUserActionPayload {
  reason: string;
}

export function isUserStatus(
  value: string
): value is UserStatus {
  return (USER_STATUSES as readonly string[]).includes(value);
}

export function isVerificationLevel(
  value: string
): value is VerificationLevel {
  return (
    VERIFICATION_LEVELS as readonly string[]
  ).includes(value);
}
