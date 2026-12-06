import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  Banknote,
  Fingerprint,
  FolderKanban,
  KeyRound,
  RefreshCw,
  Scale,
  ShieldCheck,
  Users,
} from "lucide-react";

import { Button } from "../../../components/ui/Button";
import { Card } from "../../../components/ui/Card";
import { ErrorState } from "../../../components/ui/ErrorState";
import { PageHeader } from "../../../components/ui/PageHeader";
import { StatusBadge } from "../../../components/ui/StatusBadge";
import { getAdminErrorMessage } from "../../../lib/api/api-error";
import { useAdminAuthStore } from "../../auth/store/admin-auth.store";
import {
  getVisibleNavigationItems,
} from "../../navigation/admin-navigation";
import {
  getAdminStatusTone,
  toAdminDashboardView,
} from "../admin-dashboard-view";
import { adminDashboardApi } from "../dashboard/api/admin-dashboard.api";
import type { AdminDashboardSnapshot } from "../dashboard/types/admin-dashboard.types";
import type { PlatformAdminRole } from "../types/platform-admin.types";
import styles from "./AdminDashboardPage.module.css";

function getRoleTone(role: PlatformAdminRole) {
  return role === "PLATFORM_SUPER_ADMIN"
    ? ("info" as const)
    : ("neutral" as const);
}

const numberFormat = new Intl.NumberFormat("en-US");
const amountFormat = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function formatMetric(value: number): string {
  return numberFormat.format(value);
}

function formatAmount(value: string): string {
  const numeric = Number(value);

  return Number.isFinite(numeric)
    ? amountFormat.format(numeric)
    : "—";
}

interface MetricRow {
  label: string;
  value: string;
}

interface MetricCardProps {
  title: string;
  icon: React.ComponentType<{ size?: number }>;
  total: string;
  rows: MetricRow[];
  note?: string;
}

const MetricCard: React.FC<MetricCardProps> = ({
  title,
  icon: Icon,
  total,
  rows,
  note,
}) => (
  <Card className={styles.metricCard}>
    <div className={styles.metricHeader}>
      <span className={styles.metricIcon} aria-hidden="true">
        <Icon size={18} />
      </span>
      <h3>{title}</h3>
    </div>

    <strong className={styles.metricTotal}>
      {total}
    </strong>

    <dl className={styles.metricRows}>
      {rows.map((row) => (
        <div className={styles.metricRow} key={row.label}>
          <dt>{row.label}</dt>
          <dd>{row.value}</dd>
        </div>
      ))}
    </dl>

    {note && <p className={styles.metricNote}>{note}</p>}
  </Card>
);

export const AdminDashboardPage: React.FC = () => {
  const admin = useAdminAuthStore((state) => state.admin);
  const user = useAdminAuthStore((state) => state.user);

  const [snapshot, setSnapshot] =
    useState<AdminDashboardSnapshot | null>(null);
  const [loadedKey, setLoadedKey] = useState<number | null>(
    null
  );
  const [metricsError, setMetricsError] = useState<
    string | null
  >(null);
  const [reloadKey, setReloadKey] = useState(0);
  const metricsLoading = loadedKey !== reloadKey;

  useEffect(() => {
    if (!admin) {
      return;
    }

    let active = true;

    adminDashboardApi
      .get()
      .then((response) => {
        if (!active) return;

        setSnapshot(response);
        setMetricsError(null);
      })
      .catch((error) => {
        if (!active) return;

        setMetricsError(getAdminErrorMessage(error));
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

  if (!admin || !user) {
    return (
      <ErrorState
        title="Administrator context unavailable"
        message="The verified administrator profile is not loaded. Sign in again."
      />
    );
  }

  const view = toAdminDashboardView(admin, user);
  const futureSections = getVisibleNavigationItems(
    admin.role,
    Boolean(admin.isPrimaryOwner)
  ).filter((item) => item.key !== "dashboard");

  return (
    <div className={styles.page}>
      <PageHeader
        eyebrow="Dashboard"
        title="Welcome back"
        description="This console is authenticated with your existing Strus account and authorised from the backend on every request."
      />

      <section className={styles.accessBanner}>
        <span className={styles.accessIcon} aria-hidden="true">
          <ShieldCheck size={20} />
        </span>

        <div>
          <h2>Platform access verified</h2>
          <p>
            Role and status were resolved from{" "}
            <code>GET /api/v1/admin/me</code>. No administrator
            privilege is read from browser storage, request headers
            or JWT claims.
          </p>
        </div>
      </section>

      <section className={styles.metrics}>
        <div className={styles.sectionsHeader}>
          <div>
            <p className={styles.cardEyebrow}>Operations</p>
            <h2>Operational snapshot</h2>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={() => setReloadKey((key) => key + 1)}
            disabled={metricsLoading}
          >
            <RefreshCw size={14} />
            {metricsLoading ? "Refreshing…" : "Refresh"}
          </Button>
        </div>

        {metricsError && (
          <div className={styles.metricError} role="alert">
            <Activity size={16} />
            <span>{metricsError}</span>
          </div>
        )}

        {metricsLoading && !snapshot ? (
          <div className={styles.metricGrid}>
            {Array.from({ length: 4 }).map((_, index) => (
              <div
                className={styles.metricSkeleton}
                key={index}
                aria-hidden="true"
              />
            ))}
          </div>
        ) : snapshot ? (
          <div className={styles.metricGrid}>
            <MetricCard
              title="Projects"
              icon={FolderKanban}
              total={formatMetric(snapshot.projects.total)}
              rows={[
                {
                  label: "Active",
                  value: formatMetric(
                    snapshot.projects.active
                  ),
                },
                {
                  label: "Completed",
                  value: formatMetric(
                    snapshot.projects.completed
                  ),
                },
                {
                  label: "Other statuses",
                  value: formatMetric(
                    snapshot.projects.draft +
                      snapshot.projects.cancelled +
                      snapshot.projects.terminated
                  ),
                },
              ]}
              note="Total includes draft, cancelled and terminated projects."
            />

            <MetricCard
              title="Project value"
              icon={Banknote}
              total={formatAmount(
                snapshot.projectValue.total
              )}
              rows={[
                {
                  label: "Active value",
                  value: formatAmount(
                    snapshot.projectValue.active
                  ),
                },
                {
                  label: "Completed value",
                  value: formatAmount(
                    snapshot.projectValue.completed
                  ),
                },
              ]}
              note="Agreement budgets for active and completed projects. The platform has no payment ledger, so this is contracted value, not settled money."
            />

            <MetricCard
              title="Disputes"
              icon={Scale}
              total={formatMetric(snapshot.disputes.total)}
              rows={[
                {
                  label: "Open",
                  value: formatMetric(
                    snapshot.disputes.open
                  ),
                },
                {
                  label: "Under review",
                  value: formatMetric(
                    snapshot.disputes.underReview
                  ),
                },
                {
                  label: "Resolution proposed",
                  value: formatMetric(
                    snapshot.disputes.resolutionProposed
                  ),
                },
              ]}
            />

            <MetricCard
              title="Action requests"
              icon={Activity}
              total={formatMetric(
                snapshot.actionRequests.total
              )}
              rows={[
                {
                  label: "Pending",
                  value: formatMetric(
                    snapshot.actionRequests.pending
                  ),
                },
                {
                  label: "Expired",
                  value: formatMetric(
                    snapshot.actionRequests.expired
                  ),
                },
                {
                  label: "Completed",
                  value: formatMetric(
                    snapshot.actionRequests.completed
                  ),
                },
              ]}
            />

            {snapshot.scope.users && snapshot.users && (
              <MetricCard
                title="Users"
                icon={Users}
                total={formatMetric(snapshot.users.total)}
                rows={[
                  {
                    label: "Active",
                    value: formatMetric(
                      snapshot.users.active
                    ),
                  },
                  {
                    label: "Suspended",
                    value: formatMetric(
                      snapshot.users.suspended
                    ),
                  },
                  {
                    label: "Deleted",
                    value: formatMetric(
                      snapshot.users.deleted
                    ),
                  },
                ]}
              />
            )}

            {snapshot.scope.administrators &&
              snapshot.administrators && (
                <MetricCard
                  title="Administrators"
                  icon={ShieldCheck}
                  total={formatMetric(
                    snapshot.administrators.total
                  )}
                  rows={[
                    {
                      label: "Active",
                      value: formatMetric(
                        snapshot.administrators.active
                      ),
                    },
                    {
                      label: "Primary owners",
                      value: formatMetric(
                        snapshot.administrators
                          .primaryOwners
                      ),
                    },
                    {
                      label: "Suspended",
                      value: formatMetric(
                        snapshot.administrators.suspended
                      ),
                    },
                  ]}
                />
              )}
          </div>
        ) : null}
      </section>

      <div className={styles.grid}>
        <Card className={styles.identityCard}>
          <div className={styles.cardHeader}>
            <div>
              <p className={styles.cardEyebrow}>Administrator</p>
              <h2>Identity</h2>
            </div>

            <StatusBadge tone={getAdminStatusTone(admin.status)}>
              {view.statusLabel}
            </StatusBadge>
          </div>

          <dl className={styles.details}>
            <div>
              <dt>Email</dt>
              <dd>{view.email}</dd>
            </div>
            <div>
              <dt>Platform role</dt>
              <dd>
                <StatusBadge tone={getRoleTone(admin.role)}>
                  {view.roleLabel}
                </StatusBadge>
              </dd>
            </div>
            <div>
              <dt>Administrator since</dt>
              <dd>{view.grantedOn}</dd>
            </div>
            <div>
              <dt>Administrator record</dt>
              <dd className={styles.mono}>{view.administratorId}</dd>
            </div>
            <div>
              <dt>Account record</dt>
              <dd className={styles.mono}>{view.accountId}</dd>
            </div>
          </dl>
        </Card>

        <div className={styles.sideColumn}>
          <Card>
            <div className={styles.smallHeader}>
              <span className={styles.smallIcon} aria-hidden="true">
                <Fingerprint size={18} />
              </span>
              <h2>Current session</h2>
            </div>

            <dl className={styles.compactDetails}>
              <div>
                <dt>Session</dt>
                <dd className={styles.mono}>{view.sessionId}</dd>
              </div>
              <div>
                <dt>Authentication</dt>
                <dd>Existing Strus account</dd>
              </div>
              <div>
                <dt>Verification</dt>
                <dd>Server-confirmed</dd>
              </div>
            </dl>
          </Card>

          <Card>
            <div className={styles.smallHeader}>
              <span className={styles.smallIcon} aria-hidden="true">
                <KeyRound size={18} />
              </span>
              <h2>Access model</h2>
            </div>

            <p className={styles.smallCopy}>
              Platform privilege comes only from an active{" "}
              <code>PlatformAdmin</code> record. Workspace roles
              never grant platform access.
            </p>

            <p className={styles.smallCopy}>
              Navigation adapts to your platform role. User management
              is limited to active super administrators and platform
              administrators; backend authorisation remains the
              security boundary.
            </p>
          </Card>
        </div>
      </div>

      <section className={styles.sections}>
        <div className={styles.sectionsHeader}>
          <div>
            <p className={styles.cardEyebrow}>Administration</p>
            <h2>Console sections</h2>
          </div>
        </div>

        <div className={styles.sectionGrid}>
          {futureSections.map((item) => {
            const Icon = item.icon;

            return (
              <Link
                key={item.key}
                to={item.path}
                className={styles.sectionCard}
              >
                <span
                  className={styles.sectionIcon}
                  aria-hidden="true"
                >
                  <Icon size={20} />
                </span>

                <span className={styles.sectionContent}>
                  <span className={styles.sectionTitle}>
                    {item.label}
                    {!item.available && (
                      <span className={styles.soon}>
                        Future phase
                      </span>
                    )}
                  </span>
                  <span className={styles.sectionDescription}>
                    {item.description}
                  </span>
                </span>

                <ArrowRight
                  size={17}
                  className={styles.sectionArrow}
                  aria-hidden="true"
                />
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
};
