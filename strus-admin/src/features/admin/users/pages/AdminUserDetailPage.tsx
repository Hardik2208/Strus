import React, {
  useCallback,
  useEffect,
  useState,
} from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Fingerprint,
  FolderKanban,
  KeyRound,
  RotateCcw,
  ShieldOff,
  UserRound,
} from "lucide-react";
import { Link, useParams } from "react-router-dom";

import { Button } from "../../../../components/ui/Button";
import { Card } from "../../../../components/ui/Card";
import { ErrorState } from "../../../../components/ui/ErrorState";
import { PageHeader } from "../../../../components/ui/PageHeader";
import { RouteLoading } from "../../../../components/ui/RouteLoading";
import { StatusBadge } from "../../../../components/ui/StatusBadge";
import { getAdminErrorMessage } from "../../../../lib/api/api-error";
import { useAdminAuthStore } from "../../../auth/store/admin-auth.store";
import {
  canManageUsers,
  canReadUsers,
  formatCount,
  formatUserDate,
  formatUserDateTime,
  formatUserStatus,
  formatVerificationLevel,
  getUserActionAvailability,
  getUserDisplayName,
  getUserInitials,
  getUserStatusTone,
} from "../admin-users-view-model";
import { adminUsersApi } from "../api/admin-users.api";
import {
  UserActionDialog,
  type UserAction,
} from "../components/UserActionDialog";
import type { AdminUserDetail } from "../types/admin-user.types";
import styles from "./AdminUserDetailPage.module.css";

const DetailSkeleton: React.FC = () => (
  <div className={styles.skeleton} aria-hidden="true">
    <div className={styles.skeletonHeader}>
      <span className={styles.skeletonAvatar} />
      <div>
        <span className={styles.skeletonLine} />
        <span className={styles.skeletonLineShort} />
      </div>
    </div>

    <div className={styles.skeletonGrid}>
      {Array.from({ length: 4 }).map((_, index) => (
        <span className={styles.skeletonBlock} key={index} />
      ))}
    </div>
  </div>
);

export const AdminUserDetailPage: React.FC = () => {
  const { userId = "" } = useParams<{ userId: string }>();
  const admin = useAdminAuthStore((state) => state.admin);

  const [fetchedUser, setFetchedUser] =
    useState<AdminUserDetail | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(
    null
  );
  const [errorState, setErrorState] = useState<{
    key: string;
    message: string;
  } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [action, setAction] = useState<UserAction | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const canRead = admin ? canReadUsers(admin.role) : false;
  const canManage = admin ? canManageUsers(admin.role) : false;
  const requestKey = `${userId}\u0000${reloadKey}`;
  const user =
    fetchedUser && fetchedUser.id === userId
      ? fetchedUser
      : null;
  const isLoading =
    canRead && Boolean(userId) && loadedKey !== requestKey;
  const error =
    errorState?.key === requestKey
      ? errorState.message
      : null;
  const isSelf = Boolean(admin && user && admin.userId === user.id);

  useEffect(() => {
    if (!canRead || !userId) {
      return;
    }

    let active = true;

    adminUsersApi
      .get(userId)
      .then((response) => {
        if (!active) return;

        setFetchedUser(response);
        setErrorState(null);
      })
      .catch((fetchError) => {
        if (!active) return;

        setErrorState({
          key: requestKey,
          message: getAdminErrorMessage(fetchError),
        });
      })
      .finally(() => {
        if (active) {
          setLoadedKey(requestKey);
        }
      });

    return () => {
      active = false;
    };
  }, [canRead, userId, requestKey]);

  const handleConfirm = useCallback(
    async (reason: string) => {
      if (!action) {
        return;
      }

      const updated =
        action === "suspend"
          ? await adminUsersApi.suspend(userId, reason)
          : await adminUsersApi.reactivate(userId, reason);

      setFetchedUser(updated);
      setAction(null);
      setNotice(
        action === "suspend"
          ? "Account suspended. All sessions were revoked and the user can no longer sign in."
          : "Account reactivated. The user can sign in again, but old sessions stay revoked."
      );
    },
    [action, userId]
  );

  if (!admin) {
    return <RouteLoading />;
  }

  if (!canRead) {
    return (
      <div className={styles.page}>
        <PageHeader
          eyebrow="User management"
          title="User details"
          description="Inspect a registered Strus account."
        />

        <ErrorState
          title="User management is not available"
          message="This account does not have permission to view users. Only platform administrators and super administrators can access user management."
        />
      </div>
    );
  }

  if (isLoading && !user) {
    return (
      <div className={styles.page}>
        <PageHeader
          eyebrow="User management"
          title="User details"
          description="Inspect a registered Strus account."
        />
        <Card>
          <DetailSkeleton />
        </Card>
      </div>
    );
  }

  if (error && !user) {
    return (
      <div className={styles.page}>
        <PageHeader
          eyebrow="User management"
          title="User details"
          description="Inspect a registered Strus account."
        />

        <ErrorState
          title="Could not load this user"
          message={error}
          onRetry={() => setReloadKey((key) => key + 1)}
        />

        <div>
          <Link className={styles.backLink} to="/users">
            <ArrowLeft size={16} />
            Back to users
          </Link>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className={styles.page}>
        <PageHeader
          eyebrow="User management"
          title="User details"
          description="Inspect a registered Strus account."
        />

        <ErrorState
          title="User not found"
          message="This account does not exist or is no longer available."
        />

        <div>
          <Link className={styles.backLink} to="/users">
            <ArrowLeft size={16} />
            Back to users
          </Link>
        </div>
      </div>
    );
  }

  const availability = getUserActionAvailability(
    user.status,
    canManage
  );

  const actionMessage = isSelf
    ? "You cannot suspend your own administrator account."
    : availability.message;

  return (
    <div className={styles.page}>
      <div>
        <Link className={styles.backLink} to="/users">
          <ArrowLeft size={16} />
          Back to users
        </Link>
      </div>

      <PageHeader
        eyebrow="User management"
        title={getUserDisplayName(user)}
        description={user.email}
        actions={
          <div className={styles.headerActions}>
            {availability.canSuspend && !isSelf && (
              <Button
                variant="danger"
                onClick={() => {
                  setNotice(null);
                  setAction("suspend");
                }}
              >
                <ShieldOff size={16} />
                Suspend user
              </Button>
            )}

            {availability.canReactivate && (
              <Button
                variant="primary"
                onClick={() => {
                  setNotice(null);
                  setAction("reactivate");
                }}
              >
                <RotateCcw size={16} />
                Reactivate user
              </Button>
            )}
          </div>
        }
      />

      {notice && (
        <div className={styles.notice} role="status">
          <CheckCircle2 size={18} />
          <span>{notice}</span>
        </div>
      )}

      {actionMessage && (
        <div className={styles.infoBanner}>
          <AlertTriangle size={18} />
          <span>{actionMessage}</span>
        </div>
      )}

      {error && (
        <div className={styles.errorBanner} role="alert">
          <AlertTriangle size={18} />
          <span>{error}</span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setReloadKey((key) => key + 1)}
          >
            Retry
          </Button>
        </div>
      )}

      <div className={styles.hero}>
        <div className={styles.identity}>
          <span className={styles.avatar} aria-hidden="true">
            {user.profile?.avatarUrl ? (
              <img src={user.profile.avatarUrl} alt="" />
            ) : (
              getUserInitials(user)
            )}
          </span>

          <div className={styles.identityText}>
            <h2>{getUserDisplayName(user)}</h2>
            <p>{user.email}</p>
            <div className={styles.badges}>
              <StatusBadge tone={getUserStatusTone(user.status)}>
                {formatUserStatus(user.status)}
              </StatusBadge>

              <StatusBadge
                tone={
                  user.profileCompleted ? "success" : "neutral"
                }
              >
                {user.profileCompleted
                  ? "Profile complete"
                  : "Profile incomplete"}
              </StatusBadge>
            </div>
          </div>
        </div>

        <dl className={styles.heroMeta}>
          <div>
            <dt>User ID</dt>
            <dd className={styles.mono}>{user.id}</dd>
          </div>
          <div>
            <dt>Registered</dt>
            <dd>{formatUserDateTime(user.createdAt)}</dd>
          </div>
          <div>
            <dt>Last updated</dt>
            <dd>{formatUserDateTime(user.updatedAt)}</dd>
          </div>
        </dl>
      </div>

      <div className={styles.grid}>
        <Card>
          <div className={styles.cardHeader}>
            <span className={styles.cardIcon} aria-hidden="true">
              <UserRound size={18} />
            </span>
            <h2>Account</h2>
          </div>

          <dl className={styles.details}>
            <div>
              <dt>Status</dt>
              <dd>
                <StatusBadge tone={getUserStatusTone(user.status)}>
                  {formatUserStatus(user.status)}
                </StatusBadge>
              </dd>
            </div>
            <div>
              <dt>Verification level</dt>
              <dd>
                {formatVerificationLevel(user.verificationLevel)}
              </dd>
            </div>
            <div>
              <dt>Profile</dt>
              <dd>
                {user.profileCompleted ? "Complete" : "Incomplete"}
              </dd>
            </div>
            <div>
              <dt>Last login</dt>
              <dd>{formatUserDateTime(user.lastLoginAt)}</dd>
            </div>
            <div>
              <dt>Password last changed</dt>
              <dd>
                {formatUserDateTime(user.passwordChangedAt)}
              </dd>
            </div>
            <div>
              <dt>Deleted at</dt>
              <dd>{formatUserDateTime(user.deletedAt)}</dd>
            </div>
          </dl>
        </Card>

        <Card>
          <div className={styles.cardHeader}>
            <span className={styles.cardIcon} aria-hidden="true">
              <Fingerprint size={18} />
            </span>
            <h2>Profile</h2>
          </div>

          {user.profile ? (
            <dl className={styles.details}>
              <div>
                <dt>Display name</dt>
                <dd>{user.profile.fullName}</dd>
              </div>
              <div>
                <dt>Username</dt>
                <dd>@{user.profile.username}</dd>
              </div>
              <div>
                <dt>First name</dt>
                <dd>{user.profile.firstName}</dd>
              </div>
              <div>
                <dt>Last name</dt>
                <dd>{user.profile.lastName}</dd>
              </div>
            </dl>
          ) : (
            <p className={styles.emptyCopy}>
              This account has not created a profile yet.
            </p>
          )}
        </Card>

        <Card>
          <div className={styles.cardHeader}>
            <span className={styles.cardIcon} aria-hidden="true">
              <KeyRound size={18} />
            </span>
            <h2>Access</h2>
          </div>

          <dl className={styles.counts}>
            <div>
              <dt>Active sessions</dt>
              <dd>{formatCount(user.counts.activeSessions)}</dd>
            </div>
            <div>
              <dt>Workspace memberships</dt>
              <dd>
                {formatCount(user.counts.workspaceMemberships)}
              </dd>
            </div>
            <div>
              <dt>Owned workspaces</dt>
              <dd>{formatCount(user.counts.ownedWorkspaces)}</dd>
            </div>
            <div>
              <dt>Projects</dt>
              <dd>{formatCount(user.counts.projects)}</dd>
            </div>
          </dl>

          <p className={styles.smallCopy}>
            Suspending an account revokes every active session in the
            same database transaction. Reactivation does not restore
            old sessions, so the user must sign in again.
          </p>
        </Card>

        <Card>
          <div className={styles.cardHeader}>
            <span className={styles.cardIcon} aria-hidden="true">
              <FolderKanban size={18} />
            </span>
            <h2>Lifecycle</h2>
          </div>

          <dl className={styles.details}>
            <div>
              <dt>Registered</dt>
              <dd>{formatUserDate(user.createdAt)}</dd>
            </div>
            <div>
              <dt>Last updated</dt>
              <dd>{formatUserDate(user.updatedAt)}</dd>
            </div>
            <div>
              <dt>Last login</dt>
              <dd>{formatUserDate(user.lastLoginAt)}</dd>
            </div>
            <div>
              <dt>Deleted</dt>
              <dd>{formatUserDate(user.deletedAt)}</dd>
            </div>
          </dl>
        </Card>
      </div>

      {action && (
        <UserActionDialog
          action={action}
          user={user}
          onCancel={() => setAction(null)}
          onConfirm={handleConfirm}
        />
      )}
    </div>
  );
};
