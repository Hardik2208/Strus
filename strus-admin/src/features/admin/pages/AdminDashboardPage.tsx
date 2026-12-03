import React from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Fingerprint,
  KeyRound,
  ShieldCheck,
} from "lucide-react";

import { Card } from "../../../components/ui/Card";
import { ErrorState } from "../../../components/ui/ErrorState";
import { PageHeader } from "../../../components/ui/PageHeader";
import { StatusBadge } from "../../../components/ui/StatusBadge";
import { useAdminAuthStore } from "../../auth/store/admin-auth.store";
import {
  getVisibleNavigationItems,
} from "../../navigation/admin-navigation";
import {
  getAdminStatusTone,
  toAdminDashboardView,
} from "../admin-dashboard-view";
import type { PlatformAdminRole } from "../types/platform-admin.types";
import styles from "./AdminDashboardPage.module.css";

function getRoleTone(role: PlatformAdminRole) {
  return role === "PLATFORM_SUPER_ADMIN"
    ? ("info" as const)
    : ("neutral" as const);
}

export const AdminDashboardPage: React.FC = () => {
  const admin = useAdminAuthStore((state) => state.admin);
  const user = useAdminAuthStore((state) => state.user);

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
