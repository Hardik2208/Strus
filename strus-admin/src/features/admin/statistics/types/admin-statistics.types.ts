export interface AdminStatisticsScope {
  people: boolean;
  audit: boolean;
  administrators: boolean;
}

export interface AdminProjectCounts {
  total: number;
  active: number;
  completed: number;
  draft: number;
  cancelled: number;
  terminated: number;
}

export interface AdminProjectValue {
  active: string;
  completed: string;
  total: string;
  averageActive: string;
  averageCompleted: string;
}

export interface AdminProjectStatistics {
  counts: AdminProjectCounts;
  value: AdminProjectValue;
  completionRate: number;
}

export interface AdminMilestoneCounts {
  total: number;
  notStarted: number;
  inProgress: number;
  submitted: number;
  revisionRequested: number;
  revisionLimitReached: number;
  negotiation: number;
  underDispute: number;
  completed: number;
}

export interface AdminSubmissionCounts {
  total: number;
  submitted: number;
  underReview: number;
  approved: number;
  revisionRequested: number;
  rejected: number;
  onTime: number;
  late: number;
}

export interface AdminMilestoneStatistics {
  counts: AdminMilestoneCounts;
  completionRate: number;
  allocatedDays: number;
  revisionCount: number;
  averagePerProject: number;
  extensions: {
    total: number;
    daysAdded: number;
  };
  revisions: number;
  submissions: AdminSubmissionCounts;
  attachments: {
    count: number;
    totalBytes: string;
  };
}

export interface AdminSettlementCounts {
  fullPayment: number;
  partialPayment: number;
  noPayment: number;
}

export interface AdminNegotiationCounts {
  total: number;
  pending: number;
  accepted: number;
  declined: number;
  expired: number;
  settlements: AdminSettlementCounts;
}

export interface AdminDisputeStatistics {
  total: number;
  open: number;
  underReview: number;
  resolutionProposed: number;
  closed: number;
  preSubmission: number;
  postSubmission: number;
  resolved: number;
  averageHoldHours: number;
  openRate: number;
  outcomes: AdminSettlementCounts;
  negotiations: AdminNegotiationCounts;
}

export interface AdminActionParticipantCounts {
  total: number;
  pending: number;
  responded: number;
  expired: number;
  continue: number;
  terminate: number;
}

export interface AdminActionRequestStatistics {
  total: number;
  pending: number;
  completed: number;
  expired: number;
  cancelled: number;
  negotiationContinuation: number;
  disputeContinuation: number;
  participants: AdminActionParticipantCounts;
}

export interface AdminInvitationCounts {
  total: number;
  pending: number;
  accepted: number;
  declined: number;
  withdrawn: number;
}

export interface AdminAgreementStatistics {
  total: number;
  totalBudget: string;
  averageBudget: string;
  averageExpectedDurationDays: number;
  invitations: AdminInvitationCounts;
}

export interface AdminCollaborationStatistics {
  messages: number;
  events: number;
}

export interface AdminUserCounts {
  total: number;
  active: number;
  suspended: number;
  deleted: number;
  profileCompleted: number;
  verification: {
    email: number;
    phone: number;
    kyc: number;
  };
}

export interface AdminWorkspaceCounts {
  total: number;
  personal: number;
  team: number;
}

export interface AdminSessionCounts {
  total: number;
  active: number;
  revoked: number;
  expired: number;
}

export interface AdminDeviceCounts {
  total: number;
  web: number;
  windows: number;
  macos: number;
  linux: number;
  ios: number;
  android: number;
}

export interface AdminWorkspaceInvitationCounts {
  total: number;
  pending: number;
  accepted: number;
  declined: number;
  expired: number;
}

export interface AdminReputationSummary {
  profiles: number;
  averageScore: string;
  totalProjects: number;
  successfulProjects: number;
  successRate: number;
}

export interface AdminReputationStatistics {
  clients: AdminReputationSummary;
  professionals: AdminReputationSummary;
}

export interface AdminPeopleStatistics {
  users: AdminUserCounts;
  clients: number;
  professionals: number;
  workspaces: AdminWorkspaceCounts;
  activeSessions: number;
  sessions: AdminSessionCounts;
  devices: AdminDeviceCounts;
  oauthAccounts: number;
  workspaceInvitations: AdminWorkspaceInvitationCounts;
  reputation: AdminReputationStatistics;
}

export interface AdminAdministratorStatistics {
  total: number;
  active: number;
  suspended: number;
  revoked: number;
  primaryOwners: number;
}

export interface AdminAuditActionCount {
  action: string;
  count: number;
}

export interface AdminAuditStatistics {
  total: number;
  last30Days: number;
  byAction: AdminAuditActionCount[];
}

export interface AdminTrendPoint {
  month: string;
  projectsCreated: number;
  projectsCompleted: number;
  usersCreated: number;
  disputesCreated: number;
  agreementsCreated: number;
}

export interface AdminStatisticsSnapshot {
  generatedAt: string;
  scope: AdminStatisticsScope;
  projects: AdminProjectStatistics;
  milestones: AdminMilestoneStatistics;
  disputes: AdminDisputeStatistics;
  actionRequests: AdminActionRequestStatistics;
  agreements: AdminAgreementStatistics;
  collaboration: AdminCollaborationStatistics;
  trends: AdminTrendPoint[];
  people?: AdminPeopleStatistics;
  audit?: AdminAuditStatistics;
  administrators?: AdminAdministratorStatistics;
}
