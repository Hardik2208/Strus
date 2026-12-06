import React, { useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Banknote,
  FileText,
  FolderKanban,
  MessageSquare,
  Paperclip,
  RefreshCw,
  Scale,
  ScrollText,
  ShieldCheck,
  UserCheck,
  Users,
} from "lucide-react";

import { Button } from "../../../../components/ui/Button";
import { Card } from "../../../../components/ui/Card";
import { ErrorState } from "../../../../components/ui/ErrorState";
import { PageHeader } from "../../../../components/ui/PageHeader";
import { RouteLoading } from "../../../../components/ui/RouteLoading";
import { getAdminErrorMessage } from "../../../../lib/api/api-error";
import { useAdminAuthStore } from "../../../auth/store/admin-auth.store";
import {
  formatAmount,
  formatBytes,
  formatCount,
  formatDays,
  formatGeneratedAt,
  formatHours,
  formatMonth,
  formatPercent,
} from "../admin-statistics-view-model";
import { adminStatisticsApi } from "../api/admin-statistics.api";
import type { AdminStatisticsSnapshot } from "../types/admin-statistics.types";
import styles from "./AdminStatisticsPage.module.css";

interface StatTile {
  label: string;
  value: string;
  hint?: string;
}

interface StatSectionProps {
  title: string;
  description: string;
  icon: React.ComponentType<{ size?: number }>;
  tiles: StatTile[];
  footnote?: string;
}

const StatSection: React.FC<StatSectionProps> = ({
  title,
  description,
  icon: Icon,
  tiles,
  footnote,
}) => (
  <Card className={styles.section}>
    <div className={styles.sectionHeader}>
      <span className={styles.sectionIcon} aria-hidden="true">
        <Icon size={18} />
      </span>

      <div>
        <h2>{title}</h2>
        <p>{description}</p>
      </div>
    </div>

    <div className={styles.tileGrid}>
      {tiles.map((tile) => (
        <div className={styles.tile} key={tile.label}>
          <span className={styles.tileLabel}>{tile.label}</span>
          <strong className={styles.tileValue}>
            {tile.value}
          </strong>
          {tile.hint && (
            <span className={styles.tileHint}>{tile.hint}</span>
          )}
        </div>
      ))}
    </div>

    {footnote && (
      <p className={styles.sectionFootnote}>{footnote}</p>
    )}
  </Card>
);

interface HighlightCardProps {
  title: string;
  icon: React.ComponentType<{ size?: number }>;
  value: string;
  rows: Array<{ label: string; value: string }>;
}

const HighlightCard: React.FC<HighlightCardProps> = ({
  title,
  icon: Icon,
  value,
  rows,
}) => (
  <Card className={styles.highlightCard}>
    <div className={styles.highlightHeader}>
      <span className={styles.highlightIcon} aria-hidden="true">
        <Icon size={18} />
      </span>
      <h2>{title}</h2>
    </div>

    <strong className={styles.highlightValue}>{value}</strong>

    <dl className={styles.highlightRows}>
      {rows.map((row) => (
        <div className={styles.highlightRow} key={row.label}>
          <dt>{row.label}</dt>
          <dd>{row.value}</dd>
        </div>
      ))}
    </dl>
  </Card>
);

const StatisticsSkeleton: React.FC = () => (
  <div className={styles.skeletonGrid} aria-hidden="true">
    {Array.from({ length: 6 }).map((_, index) => (
      <div className={styles.skeleton} key={index} />
    ))}
  </div>
);

export const AdminStatisticsPage: React.FC = () => {
  const admin = useAdminAuthStore((state) => state.admin);

  const [snapshot, setSnapshot] =
    useState<AdminStatisticsSnapshot | null>(null);
  const [loadedKey, setLoadedKey] = useState<number | null>(
    null
  );
  const [errorState, setErrorState] = useState<{
    key: number;
    message: string;
  } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const isLoading = loadedKey !== reloadKey;
  const error =
    errorState?.key === reloadKey
      ? errorState.message
      : null;

  useEffect(() => {
    if (!admin) {
      return;
    }

    let active = true;

    adminStatisticsApi
      .get()
      .then((response) => {
        if (!active) return;

        setSnapshot(response);
        setErrorState(null);
      })
      .catch((fetchError) => {
        if (!active) return;

        setErrorState({
          key: reloadKey,
          message: getAdminErrorMessage(fetchError),
        });
      })
      .finally(() => {
        if (active) {
          setLoadedKey(reloadKey);
        }
      });

    return () => {
      active = false;
    };
  }, [admin, reloadKey]);

  if (!admin) {
    return <RouteLoading />;
  }

  return (
    <div className={styles.page}>
      <PageHeader
        eyebrow="Platform statistics"
        title="Business statistics"
        description="Aggregated platform activity across projects, milestones, disputes, agreements, people and administration."
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={() => setReloadKey((key) => key + 1)}
            disabled={isLoading}
          >
            <RefreshCw size={14} />
            {isLoading ? "Refreshing…" : "Refresh"}
          </Button>
        }
      />

      {error && snapshot && (
        <div className={styles.errorBanner} role="alert">
          <AlertTriangle size={18} />
          <span>{error}</span>
        </div>
      )}

      {isLoading && !snapshot ? (
        <StatisticsSkeleton />
      ) : error && !snapshot ? (
        <ErrorState
          title="Could not load business statistics"
          message={error}
          onRetry={() => setReloadKey((key) => key + 1)}
          retrying={isLoading}
        />
      ) : snapshot ? (
        <>
          <section className={styles.highlightGrid}>
            <HighlightCard
              title="Projects"
              icon={FolderKanban}
              value={formatCount(snapshot.projects.counts.total)}
              rows={[
                {
                  label: "Active",
                  value: formatCount(
                    snapshot.projects.counts.active
                  ),
                },
                {
                  label: "Completed",
                  value: formatCount(
                    snapshot.projects.counts.completed
                  ),
                },
                {
                  label: "Other statuses",
                  value: formatCount(
                    snapshot.projects.counts.draft +
                      snapshot.projects.counts.cancelled +
                      snapshot.projects.counts.terminated
                  ),
                },
              ]}
            />

            <HighlightCard
              title="Contracted value"
              icon={Banknote}
              value={formatAmount(
                snapshot.projects.value.total
              )}
              rows={[
                {
                  label: "Active value",
                  value: formatAmount(
                    snapshot.projects.value.active
                  ),
                },
                {
                  label: "Completed value",
                  value: formatAmount(
                    snapshot.projects.value.completed
                  ),
                },
                {
                  label: "Completion rate",
                  value: formatPercent(
                    snapshot.projects.completionRate
                  ),
                },
              ]}
            />

            <HighlightCard
              title="Milestones"
              icon={FileText}
              value={formatCount(
                snapshot.milestones.counts.total
              )}
              rows={[
                {
                  label: "Completed",
                  value: formatCount(
                    snapshot.milestones.counts.completed
                  ),
                },
                {
                  label: "Under dispute",
                  value: formatCount(
                    snapshot.milestones.counts.underDispute
                  ),
                },
                {
                  label: "Completion rate",
                  value: formatPercent(
                    snapshot.milestones.completionRate
                  ),
                },
              ]}
            />

            <HighlightCard
              title="Agreements"
              icon={ScrollText}
              value={formatCount(snapshot.agreements.total)}
              rows={[
                {
                  label: "Total budget",
                  value: formatAmount(
                    snapshot.agreements.totalBudget
                  ),
                },
                {
                  label: "Average budget",
                  value: formatAmount(
                    snapshot.agreements.averageBudget
                  ),
                },
                {
                  label: "Avg duration",
                  value: formatDays(
                    snapshot.agreements
                      .averageExpectedDurationDays
                  ),
                },
              ]}
            />

            {snapshot.scope.people && snapshot.people && (
              <HighlightCard
                title="Users"
                icon={Users}
                value={formatCount(snapshot.people.users.total)}
                rows={[
                  {
                    label: "Active",
                    value: formatCount(
                      snapshot.people.users.active
                    ),
                  },
                  {
                    label: "Profile completed",
                    value: formatCount(
                      snapshot.people.users.profileCompleted
                    ),
                  },
                  {
                    label: "Active sessions",
                    value: formatCount(
                      snapshot.people.activeSessions
                    ),
                  },
                ]}
              />
            )}

            {snapshot.scope.administrators &&
              snapshot.administrators && (
                <HighlightCard
                  title="Administrators"
                  icon={ShieldCheck}
                  value={formatCount(
                    snapshot.administrators.total
                  )}
                  rows={[
                    {
                      label: "Active",
                      value: formatCount(
                        snapshot.administrators.active
                      ),
                    },
                    {
                      label: "Primary owners",
                      value: formatCount(
                        snapshot.administrators.primaryOwners
                      ),
                    },
                    {
                      label: "Revoked",
                      value: formatCount(
                        snapshot.administrators.revoked
                      ),
                    },
                  ]}
                />
              )}
          </section>

          <p className={styles.valueNote}>
            Monetary figures are derived from agreement budgets.
            The platform records contracts, not payments, so these
            are contracted values rather than settled transactions.
            {snapshot.generatedAt
              ? ` Snapshot generated ${formatGeneratedAt(
                  snapshot.generatedAt
                )} UTC.`
              : ""}
          </p>

          <div className={styles.sectionGrid}>
            <StatSection
              title="Project pipeline"
              description="Distribution of projects by lifecycle status."
              icon={FolderKanban}
              tiles={[
                {
                  label: "Total",
                  value: formatCount(
                    snapshot.projects.counts.total
                  ),
                },
                {
                  label: "Active",
                  value: formatCount(
                    snapshot.projects.counts.active
                  ),
                },
                {
                  label: "Completed",
                  value: formatCount(
                    snapshot.projects.counts.completed
                  ),
                },
                {
                  label: "Draft",
                  value: formatCount(
                    snapshot.projects.counts.draft
                  ),
                },
                {
                  label: "Cancelled",
                  value: formatCount(
                    snapshot.projects.counts.cancelled
                  ),
                },
                {
                  label: "Terminated",
                  value: formatCount(
                    snapshot.projects.counts.terminated
                  ),
                },
              ]}
              footnote="Terminated combines mutually terminated and dispute-terminated projects."
            />

            <StatSection
              title="Project value"
              description="Contract budgets attached to active and completed projects."
              icon={Banknote}
              tiles={[
                {
                  label: "Active value",
                  value: formatAmount(
                    snapshot.projects.value.active
                  ),
                },
                {
                  label: "Completed value",
                  value: formatAmount(
                    snapshot.projects.value.completed
                  ),
                },
                {
                  label: "Total contracted",
                  value: formatAmount(
                    snapshot.projects.value.total
                  ),
                },
                {
                  label: "Avg active",
                  value: formatAmount(
                    snapshot.projects.value.averageActive
                  ),
                },
                {
                  label: "Avg completed",
                  value: formatAmount(
                    snapshot.projects.value.averageCompleted
                  ),
                },
                {
                  label: "Completion rate",
                  value: formatPercent(
                    snapshot.projects.completionRate
                  ),
                },
              ]}
            />

            <StatSection
              title="Milestone execution"
              description="Milestone states, timing and revision pressure."
              icon={FileText}
              tiles={[
                {
                  label: "Total",
                  value: formatCount(
                    snapshot.milestones.counts.total
                  ),
                },
                {
                  label: "Not started",
                  value: formatCount(
                    snapshot.milestones.counts.notStarted
                  ),
                },
                {
                  label: "In progress",
                  value: formatCount(
                    snapshot.milestones.counts.inProgress
                  ),
                },
                {
                  label: "Submitted",
                  value: formatCount(
                    snapshot.milestones.counts.submitted
                  ),
                },
                {
                  label: "Revision requested",
                  value: formatCount(
                    snapshot.milestones.counts
                      .revisionRequested
                  ),
                },
                {
                  label: "Revision limit reached",
                  value: formatCount(
                    snapshot.milestones.counts
                      .revisionLimitReached
                  ),
                },
                {
                  label: "Negotiation",
                  value: formatCount(
                    snapshot.milestones.counts.negotiation
                  ),
                },
                {
                  label: "Under dispute",
                  value: formatCount(
                    snapshot.milestones.counts.underDispute
                  ),
                },
                {
                  label: "Completed",
                  value: formatCount(
                    snapshot.milestones.counts.completed
                  ),
                },
                {
                  label: "Allocated days",
                  value: formatCount(
                    snapshot.milestones.allocatedDays
                  ),
                },
                {
                  label: "Avg per project",
                  value: formatCount(
                    snapshot.milestones.averagePerProject
                  ),
                },
                {
                  label: "Extensions",
                  value: formatCount(
                    snapshot.milestones.extensions.total
                  ),
                },
                {
                  label: "Extension days",
                  value: formatCount(
                    snapshot.milestones.extensions.daysAdded
                  ),
                },
                {
                  label: "Revision requests",
                  value: formatCount(
                    snapshot.milestones.revisions
                  ),
                },
                {
                  label: "Completion rate",
                  value: formatPercent(
                    snapshot.milestones.completionRate
                  ),
                },
              ]}
            />

            <StatSection
              title="Submissions"
              description="Review outcomes and submission timeliness."
              icon={FileText}
              tiles={[
                {
                  label: "Total",
                  value: formatCount(
                    snapshot.milestones.submissions.total
                  ),
                },
                {
                  label: "Submitted",
                  value: formatCount(
                    snapshot.milestones.submissions.submitted
                  ),
                },
                {
                  label: "Under review",
                  value: formatCount(
                    snapshot.milestones.submissions.underReview
                  ),
                },
                {
                  label: "Approved",
                  value: formatCount(
                    snapshot.milestones.submissions.approved
                  ),
                },
                {
                  label: "Revision requested",
                  value: formatCount(
                    snapshot.milestones.submissions
                      .revisionRequested
                  ),
                },
                {
                  label: "Rejected",
                  value: formatCount(
                    snapshot.milestones.submissions.rejected
                  ),
                },
                {
                  label: "On time",
                  value: formatCount(
                    snapshot.milestones.submissions.onTime
                  ),
                },
                {
                  label: "Late",
                  value: formatCount(
                    snapshot.milestones.submissions.late
                  ),
                },
                {
                  label: "Attachments",
                  value: formatCount(
                    snapshot.milestones.attachments.count
                  ),
                },
                {
                  label: "Attachment size",
                  value: formatBytes(
                    snapshot.milestones.attachments
                      .totalBytes
                  ),
                },
              ]}
            />

            <StatSection
              title="Disputes"
              description="Dispute lifecycle, origin and resolution volume."
              icon={Scale}
              tiles={[
                {
                  label: "Total",
                  value: formatCount(snapshot.disputes.total),
                },
                {
                  label: "Open",
                  value: formatCount(snapshot.disputes.open),
                },
                {
                  label: "Under review",
                  value: formatCount(
                    snapshot.disputes.underReview
                  ),
                },
                {
                  label: "Resolution proposed",
                  value: formatCount(
                    snapshot.disputes.resolutionProposed
                  ),
                },
                {
                  label: "Closed",
                  value: formatCount(snapshot.disputes.closed),
                },
                {
                  label: "Pre-submission",
                  value: formatCount(
                    snapshot.disputes.preSubmission
                  ),
                },
                {
                  label: "Post-submission",
                  value: formatCount(
                    snapshot.disputes.postSubmission
                  ),
                },
                {
                  label: "Resolved",
                  value: formatCount(
                    snapshot.disputes.resolved
                  ),
                },
                {
                  label: "Avg hold",
                  value: formatHours(
                    snapshot.disputes.averageHoldHours
                  ),
                },
                {
                  label: "Open rate",
                  value: formatPercent(
                    snapshot.disputes.openRate
                  ),
                },
                {
                  label: "Full payment outcomes",
                  value: formatCount(
                    snapshot.disputes.outcomes.fullPayment
                  ),
                },
                {
                  label: "Partial payment outcomes",
                  value: formatCount(
                    snapshot.disputes.outcomes.partialPayment
                  ),
                },
                {
                  label: "No payment outcomes",
                  value: formatCount(
                    snapshot.disputes.outcomes.noPayment
                  ),
                },
              ]}
            />

            <StatSection
              title="Negotiations"
              description="Milestone negotiation outcomes and proposed settlements."
              icon={MessageSquare}
              tiles={[
                {
                  label: "Total",
                  value: formatCount(
                    snapshot.disputes.negotiations.total
                  ),
                },
                {
                  label: "Pending",
                  value: formatCount(
                    snapshot.disputes.negotiations.pending
                  ),
                },
                {
                  label: "Accepted",
                  value: formatCount(
                    snapshot.disputes.negotiations.accepted
                  ),
                },
                {
                  label: "Declined",
                  value: formatCount(
                    snapshot.disputes.negotiations.declined
                  ),
                },
                {
                  label: "Expired",
                  value: formatCount(
                    snapshot.disputes.negotiations.expired
                  ),
                },
                {
                  label: "Full payment proposed",
                  value: formatCount(
                    snapshot.disputes.negotiations
                      .settlements.fullPayment
                  ),
                },
                {
                  label: "Partial payment proposed",
                  value: formatCount(
                    snapshot.disputes.negotiations
                      .settlements.partialPayment
                  ),
                },
                {
                  label: "No payment proposed",
                  value: formatCount(
                    snapshot.disputes.negotiations
                      .settlements.noPayment
                  ),
                },
              ]}
            />

            <StatSection
              title="Action requests"
              description="Continuation requests raised by either party."
              icon={Activity}
              tiles={[
                {
                  label: "Total",
                  value: formatCount(
                    snapshot.actionRequests.total
                  ),
                },
                {
                  label: "Pending",
                  value: formatCount(
                    snapshot.actionRequests.pending
                  ),
                },
                {
                  label: "Completed",
                  value: formatCount(
                    snapshot.actionRequests.completed
                  ),
                },
                {
                  label: "Expired",
                  value: formatCount(
                    snapshot.actionRequests.expired
                  ),
                },
                {
                  label: "Cancelled",
                  value: formatCount(
                    snapshot.actionRequests.cancelled
                  ),
                },
                {
                  label: "Negotiation continuation",
                  value: formatCount(
                    snapshot.actionRequests
                      .negotiationContinuation
                  ),
                },
                {
                  label: "Dispute continuation",
                  value: formatCount(
                    snapshot.actionRequests
                      .disputeContinuation
                  ),
                },
                {
                  label: "Participants",
                  value: formatCount(
                    snapshot.actionRequests.participants.total
                  ),
                },
                {
                  label: "Awaiting response",
                  value: formatCount(
                    snapshot.actionRequests.participants.pending
                  ),
                },
                {
                  label: "Responded",
                  value: formatCount(
                    snapshot.actionRequests.participants
                      .responded
                  ),
                },
                {
                  label: "Participant expired",
                  value: formatCount(
                    snapshot.actionRequests.participants.expired
                  ),
                },
                {
                  label: "Chose continue",
                  value: formatCount(
                    snapshot.actionRequests.participants
                      .continue
                  ),
                },
                {
                  label: "Chose terminate",
                  value: formatCount(
                    snapshot.actionRequests.participants
                      .terminate
                  ),
                },
              ]}
            />

            <StatSection
              title="Agreements"
              description="Contract volume, budget distribution and invitations."
              icon={ScrollText}
              tiles={[
                {
                  label: "Total",
                  value: formatCount(snapshot.agreements.total),
                },
                {
                  label: "Total budget",
                  value: formatAmount(
                    snapshot.agreements.totalBudget
                  ),
                },
                {
                  label: "Average budget",
                  value: formatAmount(
                    snapshot.agreements.averageBudget
                  ),
                },
                {
                  label: "Avg duration",
                  value: formatDays(
                    snapshot.agreements
                      .averageExpectedDurationDays
                  ),
                },
                {
                  label: "Invitations",
                  value: formatCount(
                    snapshot.agreements.invitations.total
                  ),
                },
                {
                  label: "Pending invitations",
                  value: formatCount(
                    snapshot.agreements.invitations.pending
                  ),
                },
                {
                  label: "Accepted invitations",
                  value: formatCount(
                    snapshot.agreements.invitations.accepted
                  ),
                },
                {
                  label: "Declined invitations",
                  value: formatCount(
                    snapshot.agreements.invitations.declined
                  ),
                },
                {
                  label: "Withdrawn invitations",
                  value: formatCount(
                    snapshot.agreements.invitations.withdrawn
                  ),
                },
              ]}
            />

            <StatSection
              title="Collaboration"
              description="Messages and platform events generated by users."
              icon={MessageSquare}
              tiles={[
                {
                  label: "Messages",
                  value: formatCount(
                    snapshot.collaboration.messages
                  ),
                },
                {
                  label: "Events",
                  value: formatCount(
                    snapshot.collaboration.events
                  ),
                },
              ]}
            />

            {snapshot.scope.people && snapshot.people && (
              <StatSection
                title="People"
                description="Accounts, participant roles and workspace structure."
                icon={Users}
                tiles={[
                  {
                    label: "Users",
                    value: formatCount(
                      snapshot.people.users.total
                    ),
                  },
                  {
                    label: "Active users",
                    value: formatCount(
                      snapshot.people.users.active
                    ),
                  },
                  {
                    label: "Suspended users",
                    value: formatCount(
                      snapshot.people.users.suspended
                    ),
                  },
                  {
                    label: "Deleted users",
                    value: formatCount(
                      snapshot.people.users.deleted
                    ),
                  },
                  {
                    label: "Profiles completed",
                    value: formatCount(
                      snapshot.people.users.profileCompleted
                    ),
                  },
                  {
                    label: "Clients",
                    value: formatCount(snapshot.people.clients),
                  },
                  {
                    label: "Professionals",
                    value: formatCount(
                      snapshot.people.professionals
                    ),
                  },
                  {
                    label: "Workspaces",
                    value: formatCount(
                      snapshot.people.workspaces.total
                    ),
                  },
                  {
                    label: "Personal workspaces",
                    value: formatCount(
                      snapshot.people.workspaces.personal
                    ),
                  },
                  {
                    label: "Team workspaces",
                    value: formatCount(
                      snapshot.people.workspaces.team
                    ),
                  },
                  {
                    label: "Active sessions",
                    value: formatCount(
                      snapshot.people.activeSessions
                    ),
                  },
                  {
                    label: "Email verified",
                    value: formatCount(
                      snapshot.people.users.verification.email
                    ),
                  },
                  {
                    label: "Phone verified",
                    value: formatCount(
                      snapshot.people.users.verification.phone
                    ),
                  },
                  {
                    label: "KYC verified",
                    value: formatCount(
                      snapshot.people.users.verification.kyc
                    ),
                  },
                ]}
              />
            )}

            {snapshot.scope.people && snapshot.people && (
              <StatSection
                title="Verification & access"
                description="Identity verification, sessions and devices."
                icon={UserCheck}
                tiles={[
                  {
                    label: "Sessions",
                    value: formatCount(
                      snapshot.people.sessions.total
                    ),
                  },
                  {
                    label: "Active sessions",
                    value: formatCount(
                      snapshot.people.sessions.active
                    ),
                  },
                  {
                    label: "Revoked sessions",
                    value: formatCount(
                      snapshot.people.sessions.revoked
                    ),
                  },
                  {
                    label: "Expired sessions",
                    value: formatCount(
                      snapshot.people.sessions.expired
                    ),
                  },
                  {
                    label: "Devices",
                    value: formatCount(
                      snapshot.people.devices.total
                    ),
                  },
                  {
                    label: "Web devices",
                    value: formatCount(
                      snapshot.people.devices.web
                    ),
                  },
                  {
                    label: "Windows devices",
                    value: formatCount(
                      snapshot.people.devices.windows
                    ),
                  },
                  {
                    label: "macOS devices",
                    value: formatCount(
                      snapshot.people.devices.macos
                    ),
                  },
                  {
                    label: "Linux devices",
                    value: formatCount(
                      snapshot.people.devices.linux
                    ),
                  },
                  {
                    label: "iOS devices",
                    value: formatCount(
                      snapshot.people.devices.ios
                    ),
                  },
                  {
                    label: "Android devices",
                    value: formatCount(
                      snapshot.people.devices.android
                    ),
                  },
                  {
                    label: "OAuth accounts",
                    value: formatCount(
                      snapshot.people.oauthAccounts
                    ),
                  },
                ]}
              />
            )}

            {snapshot.scope.people && snapshot.people && (
              <StatSection
                title="Workspace invitations"
                description="Workspace membership invitations by outcome."
                icon={Users}
                tiles={[
                  {
                    label: "Total",
                    value: formatCount(
                      snapshot.people.workspaceInvitations.total
                    ),
                  },
                  {
                    label: "Pending",
                    value: formatCount(
                      snapshot.people.workspaceInvitations
                        .pending
                    ),
                  },
                  {
                    label: "Accepted",
                    value: formatCount(
                      snapshot.people.workspaceInvitations
                        .accepted
                    ),
                  },
                  {
                    label: "Declined",
                    value: formatCount(
                      snapshot.people.workspaceInvitations
                        .declined
                    ),
                  },
                  {
                    label: "Expired",
                    value: formatCount(
                      snapshot.people.workspaceInvitations
                        .expired
                    ),
                  },
                ]}
              />
            )}

            {snapshot.scope.people && snapshot.people && (
              <StatSection
                title="Reputation"
                description="Read-model reputation scores for clients and professionals."
                icon={ShieldCheck}
                tiles={[
                  {
                    label: "Client profiles",
                    value: formatCount(
                      snapshot.people.reputation.clients.profiles
                    ),
                  },
                  {
                    label: "Client avg score",
                    value: formatAmount(
                      snapshot.people.reputation.clients
                        .averageScore
                    ),
                  },
                  {
                    label: "Client success rate",
                    value: formatPercent(
                      snapshot.people.reputation.clients
                        .successRate
                    ),
                  },
                  {
                    label: "Professional profiles",
                    value: formatCount(
                      snapshot.people.reputation.professionals
                        .profiles
                    ),
                  },
                  {
                    label: "Professional avg score",
                    value: formatAmount(
                      snapshot.people.reputation.professionals
                        .averageScore
                    ),
                  },
                  {
                    label: "Professional success rate",
                    value: formatPercent(
                      snapshot.people.reputation.professionals
                        .successRate
                    ),
                  },
                ]}
              />
            )}

            {snapshot.scope.administrators &&
              snapshot.administrators && (
                <StatSection
                  title="Administrators"
                  description="Platform administrator records and lifecycle states."
                  icon={ShieldCheck}
                  tiles={[
                    {
                      label: "Total",
                      value: formatCount(
                        snapshot.administrators.total
                      ),
                    },
                    {
                      label: "Active",
                      value: formatCount(
                        snapshot.administrators.active
                      ),
                    },
                    {
                      label: "Suspended",
                      value: formatCount(
                        snapshot.administrators.suspended
                      ),
                    },
                    {
                      label: "Revoked",
                      value: formatCount(
                        snapshot.administrators.revoked
                      ),
                    },
                    {
                      label: "Primary owners",
                      value: formatCount(
                        snapshot.administrators
                          .primaryOwners
                      ),
                    },
                  ]}
                />
              )}

            {snapshot.scope.audit && snapshot.audit && (
              <StatSection
                title="Administration audit"
                description="Recorded administrator actions and recent activity."
                icon={UserCheck}
                tiles={[
                  {
                    label: "Audit entries",
                    value: formatCount(snapshot.audit.total),
                  },
                  {
                    label: "Last 30 days",
                    value: formatCount(
                      snapshot.audit.last30Days
                    ),
                  },
                  ...snapshot.audit.byAction
                    .slice(0, 8)
                    .map((entry) => ({
                      label: entry.action
                        .replaceAll("_", " ")
                        .toLowerCase(),
                      value: formatCount(entry.count),
                    })),
                ]}
                footnote="Administrator audit history is read-only."
              />
            )}
          </div>

          <Card className={styles.trendCard}>
            <div className={styles.trendHeader}>
              <span
                className={styles.sectionIcon}
                aria-hidden="true"
              >
                <MessageSquare size={18} />
              </span>

              <div>
                <h2>12-month trend</h2>
                <p>
                  Monthly creation and completion volume across
                  projects, users, disputes and agreements.
                </p>
              </div>
            </div>

            <div className={styles.tableWrapper}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Month</th>
                    <th scope="col">Projects created</th>
                    <th scope="col">Projects completed</th>
                    <th scope="col">Users created</th>
                    <th scope="col">Disputes created</th>
                    <th scope="col">Agreements created</th>
                  </tr>
                </thead>

                <tbody>
                  {snapshot.trends.map((point) => (
                    <tr key={point.month}>
                      <td>{formatMonth(point.month)}</td>
                      <td>
                        {formatCount(point.projectsCreated)}
                      </td>
                      <td>
                        {formatCount(point.projectsCompleted)}
                      </td>
                      <td>{formatCount(point.usersCreated)}</td>
                      <td>
                        {formatCount(point.disputesCreated)}
                      </td>
                      <td>
                        {formatCount(
                          point.agreementsCreated
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <p className={styles.attachmentNote}>
            <Paperclip size={14} aria-hidden="true" />
            Statistics are computed on the server from
            PostgreSQL. Deleted projects, milestones and
            submissions are excluded where the source record
            supports soft deletion.
          </p>
        </>
      ) : null}
    </div>
  );
};
