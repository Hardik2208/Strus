export interface AdminDashboardScope {
  users: boolean;
  administrators: boolean;
  disputes: boolean;
  actionRequests: boolean;
  audit: boolean;
  projects: boolean;
  projectValue: boolean;
}

export interface AdminDashboardUserCounts {
  total: number;
  active: number;
  suspended: number;
  deleted: number;
}

export interface AdminDashboardAdministratorCounts {
  total: number;
  active: number;
  suspended: number;
  revoked: number;
  primaryOwners: number;
}

export interface AdminDashboardDisputeCounts {
  total: number;
  open: number;
  underReview: number;
  resolutionProposed: number;
  closed: number;
}

export interface AdminDashboardActionRequestCounts {
  total: number;
  pending: number;
  completed: number;
  expired: number;
  cancelled: number;
}

export interface AdminDashboardProjectCounts {
  total: number;
  active: number;
  completed: number;
  draft: number;
  cancelled: number;
  terminated: number;
}

export interface AdminDashboardProjectValue {
  active: string;
  completed: string;
  total: string;
}

export interface AdminDashboardSnapshot {
  generatedAt: string;
  scope: AdminDashboardScope;
  users?: AdminDashboardUserCounts;
  administrators?: AdminDashboardAdministratorCounts;
  disputes: AdminDashboardDisputeCounts;
  actionRequests: AdminDashboardActionRequestCounts;
  projects: AdminDashboardProjectCounts;
  projectValue: AdminDashboardProjectValue;
}
