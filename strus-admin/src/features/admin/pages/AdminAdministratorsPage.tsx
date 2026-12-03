import React, {
  useEffect,
  useState,
} from "react";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Search,
  ShieldCheck,
  UserPlus,
} from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";

import { Button } from "../../../components/ui/Button";
import { Card } from "../../../components/ui/Card";
import { ErrorState } from "../../../components/ui/ErrorState";
import { Input } from "../../../components/ui/Input";
import { PageHeader } from "../../../components/ui/PageHeader";
import { RouteLoading } from "../../../components/ui/RouteLoading";
import { StatusBadge } from "../../../components/ui/StatusBadge";
import {
  buildAdministratorsSearchParams,
  formatAdministratorDate,
  formatAdministratorRole,
  formatAdministratorStatus,
  getAdministratorActionErrorMessage,
  getAdministratorActionAvailability,
  getAdministratorDisplayName,
  getAdministratorInitials,
  getAdministratorStatusTone,
  getAdministratorsEmptyState,
  getAdministratorsPageLabel,
  parseAdministratorsSearchParams,
  type AdministratorActionAvailability,
  type PlatformAdminListItem,
} from "../platform-admin-management-view-model";
import {
  PLATFORM_ADMIN_STATUSES,
  PLATFORM_ADMIN_ROLE_LABELS,
  PLATFORM_ADMIN_STATUS_LABELS,
  type PlatformAdminRole,
  type PlatformAdminStatus,
} from "../types/platform-admin.types";
import {
  PLATFORM_ADMIN_MANAGEMENT_ROLES,
} from "../types/platform-admin-management.types";
import { platformAdminManagementApi } from "../api/platform-admin-management.api";
import { useAdminAuthStore } from "../../auth/store/admin-auth.store";
import styles from "./AdminAdministratorsPage.module.css";

const PAGE_SIZE = 25;

const TableSkeleton: React.FC = () => (
  <div className={styles.skeleton} aria-hidden="true">
    {Array.from({ length: 6 }).map((_, index) => (
      <div className={styles.skeletonRow} key={index}>
        <span />
        <span />
        <span />
        <span />
        <span />
        <span />
      </div>
    ))}
  </div>
);

export const AdminAdministratorsPage: React.FC = () => {
  const admin = useAdminAuthStore((state) => state.admin);
  const [searchParams, setSearchParams] = useSearchParams();
  const parsed = parseAdministratorsSearchParams(searchParams);
  const draftKey = `${parsed.q}\u0000${parsed.role}\u0000${parsed.status}`;

  const [items, setItems] = useState<PlatformAdminListItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [errorState, setErrorState] = useState<{
    key: string;
    message: string;
  } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [cursorStack, setCursorStack] = useState<{
    key: string;
    stack: Array<string | undefined>;
  }>({
    key: draftKey,
    stack: [undefined],
  });
  const [draft, setDraft] = useState({
    key: draftKey,
    q: parsed.q,
    role: parsed.role,
    status: parsed.status,
  });

  const isPrimaryOwner = Boolean(admin?.isPrimaryOwner);
  const canManage = isPrimaryOwner;
  const requestKey = `${parsed.q}\u0000${parsed.role}\u0000${parsed.status}\u0000${parsed.cursor}\u0000${reloadKey}`;
  const previousCursors =
    cursorStack.key === draftKey
      ? cursorStack.stack
      : [undefined];
  const searchDraft =
    draft.key === draftKey ? draft.q : parsed.q;
  const roleDraft =
    draft.key === draftKey ? draft.role : parsed.role;
  const statusDraft =
    draft.key === draftKey ? draft.status : parsed.status;
  const isLoading = canManage && loadedKey !== requestKey;
  const error =
    errorState?.key === requestKey
      ? errorState.message
      : null;

  useEffect(() => {
    if (!canManage) {
      return;
    }

    let active = true;

    platformAdminManagementApi
      .list({
        q: parsed.q || undefined,
        role: parsed.role || undefined,
        status: parsed.status || undefined,
        cursor: parsed.cursor || undefined,
        limit: PAGE_SIZE,
      })
      .then((response) => {
        if (!active) return;

        setItems(response.items);
        setNextCursor(response.nextCursor);
        setHasMore(response.hasMore);
        setErrorState(null);
      })
      .catch((fetchError) => {
        if (!active) return;

        setErrorState({
          key: requestKey,
          message: getAdministratorActionErrorMessage(fetchError),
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
  }, [
    canManage,
    parsed.q,
    parsed.role,
    parsed.status,
    parsed.cursor,
    requestKey,
  ]);

  if (!admin) {
    return <RouteLoading />;
  }

  if (!canManage) {
    return (
      <div>
        <PageHeader
          eyebrow="Administrator management"
          title="Administrators"
          description="Provision and manage platform administrator accounts."
        />

        <ErrorState
          title="Administrator management is not available"
          message="Only the designated primary platform owner can manage administrator accounts. This account does not have primary owner access."
        />
      </div>
    );
  }

  const updateQuery = (
    next: {
      q?: string;
      role?: PlatformAdminRole | "";
      status?: PlatformAdminStatus | "";
      cursor?: string;
    },
    replace: boolean
  ) => {
    setSearchParams(
      buildAdministratorsSearchParams({
        q: next.q ?? parsed.q,
        role: next.role ?? parsed.role,
        status: next.status ?? parsed.status,
        cursor: next.cursor ?? "",
      }),
      { replace }
    );
  };

  const handleSearch = (
    event: React.FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();

    setCursorStack({ key: draftKey, stack: [undefined] });
    updateQuery(
      {
        q: searchDraft,
        role: roleDraft,
        status: statusDraft,
        cursor: "",
      },
      false
    );
  };

  const handleClear = () => {
    setDraft({ key: draftKey, q: "", role: "", status: "" });
    setCursorStack({ key: draftKey, stack: [undefined] });
    setSearchParams(new URLSearchParams(), {
      replace: false,
    });
  };

  const handleNext = () => {
    if (!nextCursor || isLoading) {
      return;
    }

    setCursorStack({
      key: draftKey,
      stack: [
        ...previousCursors,
        parsed.cursor || undefined,
      ],
    });

    updateQuery(
      {
        cursor: nextCursor,
      },
      true
    );
  };

  const handlePrevious = () => {
    if (previousCursors.length <= 1 || isLoading) {
      return;
    }

    const nextStack = previousCursors.slice(0, -1);
    const target = nextStack[nextStack.length - 1];

    setCursorStack({ key: draftKey, stack: nextStack });

    updateQuery(
      {
        cursor: target ?? "",
      },
      true
    );
  };

  const emptyState = getAdministratorsEmptyState({
    itemCount: items.length,
    hasQuery: Boolean(parsed.q),
    hasRoleFilter: Boolean(parsed.role),
    hasStatusFilter: Boolean(parsed.status),
  });

  const hasActiveFilters = Boolean(
    parsed.q || parsed.role || parsed.status
  );

  const actionAvailability = (administrator: PlatformAdminListItem) =>
    getAdministratorActionAvailability(administrator, isPrimaryOwner);

  return (
    <div className={styles.page}>
      <PageHeader
        eyebrow="Administrator management"
        title="Administrators"
        description="Provision and manage platform administrator accounts. All changes are authorised by the backend and recorded in the audit log."
      />

      <div className={styles.pageActions}>
        <Link
          to="/administrators/create"
          className={styles.createButton}
        >
          <UserPlus size={18} />
          Create administrator
        </Link>
      </div>

      <Card className={styles.filterCard}>
        <form
          className={styles.filters}
          onSubmit={handleSearch}
        >
          <div className={styles.searchField}>
            <Input
              label="Search administrators"
              type="search"
              value={searchDraft}
              onChange={(event) =>
                setDraft({
                  key: draftKey,
                  q: event.target.value,
                  role: roleDraft,
                  status: statusDraft,
                })
              }
              placeholder="Name, email or administrator ID"
              maxLength={200}
              disabled={isLoading}
            />
          </div>

          <label className={styles.selectField}>
            <span>Administrator role</span>
            <select
              value={roleDraft}
              onChange={(event) =>
                setDraft({
                  key: draftKey,
                  q: searchDraft,
                  role: event.target.value as PlatformAdminRole | "",
                  status: statusDraft,
                })
              }
              disabled={isLoading}
            >
              <option value="">All roles</option>
              {[...PLATFORM_ADMIN_MANAGEMENT_ROLES, "PLATFORM_SUPER_ADMIN"].map((role) => (
                <option key={role} value={role}>
                  {PLATFORM_ADMIN_ROLE_LABELS[role as PlatformAdminRole]}
                </option>
              ))}
            </select>
          </label>

          <label className={styles.selectField}>
            <span>Administrator status</span>
            <select
              value={statusDraft}
              onChange={(event) =>
                setDraft({
                  key: draftKey,
                  q: searchDraft,
                  role: roleDraft,
                  status: event.target.value as PlatformAdminStatus | "",
                })
              }
              disabled={isLoading}
            >
              <option value="">All statuses</option>
              {PLATFORM_ADMIN_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {PLATFORM_ADMIN_STATUS_LABELS[status as PlatformAdminStatus]}
                </option>
              ))}
            </select>
          </label>

          <div className={styles.filterActions}>
            <Button type="submit" disabled={isLoading}>
              <Search size={16} />
              Search
            </Button>

            {hasActiveFilters && (
              <Button
                type="button"
                variant="outline"
                onClick={handleClear}
                disabled={isLoading}
              >
                Clear
              </Button>
            )}
          </div>
        </form>
      </Card>

      {error && items.length > 0 && (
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

      {error && items.length === 0 && !isLoading ? (
        <ErrorState
          title="Could not load administrators"
          message={error}
          onRetry={() => setReloadKey((key) => key + 1)}
        />
      ) : isLoading && items.length === 0 ? (
        <Card className={styles.tableCard}>
          <TableSkeleton />
        </Card>
      ) : emptyState ? (
        <Card className={styles.emptyCard}>
          <div className={styles.emptyIcon} aria-hidden="true">
            <ShieldCheck size={24} />
          </div>
          <h2>
            {emptyState === "no-matches"
              ? "No administrators match these filters"
              : "No administrators found"}
          </h2>
          <p>
            {emptyState === "no-matches"
              ? "Try a different name, email address, role or status filter, or clear the filters."
              : "Platform administrators will appear here once the primary owner provisions them."}
          </p>
          {hasActiveFilters && (
            <Button variant="outline" onClick={handleClear}>
              Clear filters
            </Button>
          )}
        </Card>
      ) : (
        <Card className={styles.tableCard}>
          <div className={styles.tableHeader}>
            <div>
              <h2>Platform administrators</h2>
              <p>
                {isLoading
                  ? "Refreshing…"
                  : `${items.length} administrator${
                      items.length === 1 ? "" : "s"
                    } on this page`}
              </p>
            </div>
          </div>

          <div className={styles.tableWrapper}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Administrator</th>
                  <th scope="col">Email</th>
                  <th scope="col">Role</th>
                  <th scope="col">Status</th>
                  <th scope="col">Owner</th>
                  <th scope="col">Provisioned</th>
                  <th scope="col">
                    <span className={styles.srOnly}>
                      Actions
                    </span>
                  </th>
                </tr>
              </thead>

              <tbody>
                {items.map((administrator) => {
                  const availability: AdministratorActionAvailability =
                    actionAvailability(administrator);

                  return (
                    <tr key={administrator.id}>
                      <td>
                        <Link
                          className={styles.userCell}
                          to={`/administrators/${administrator.id}`}
                        >
                          <span
                            className={styles.avatar}
                            aria-hidden="true"
                          >
                            {administrator.user.profile?.avatarUrl ? (
                              <img
                                src={administrator.user.profile.avatarUrl}
                                alt=""
                              />
                            ) : (
                              getAdministratorInitials(administrator)
                            )}
                          </span>

                          <span className={styles.userText}>
                            <strong>
                              {getAdministratorDisplayName(administrator)}
                            </strong>
                            <span>
                              {administrator.user.profile?.username
                                ? `@${administrator.user.profile.username}`
                                : administrator.userId}
                            </span>
                          </span>
                        </Link>
                      </td>

                      <td className={styles.emailCell}>
                        {administrator.user.email}
                      </td>

                      <td>
                        <StatusBadge
                          tone={
                            administrator.role ===
                            "PLATFORM_SUPER_ADMIN"
                              ? ("info" as const)
                              : ("neutral" as const)
                          }
                        >
                          {formatAdministratorRole(administrator.role)}
                        </StatusBadge>
                      </td>

                      <td>
                        <StatusBadge
                          tone={getAdministratorStatusTone(
                            administrator.status as PlatformAdminStatus
                          )}
                        >
                          {formatAdministratorStatus(
                            administrator.status as PlatformAdminStatus
                          )}
                        </StatusBadge>
                      </td>

                      <td>
                        <StatusBadge
                          tone={
                            administrator.isPrimaryOwner
                              ? ("success" as const)
                              : ("neutral" as const)
                          }
                        >
                          {administrator.isPrimaryOwner
                            ? "Primary owner"
                            : "—"}
                        </StatusBadge>
                      </td>

                      <td>{formatAdministratorDate(administrator.createdAt)}</td>

                      <td className={styles.rowAction}>
                        <div className={styles.actionGroup}>
                          {availability.canChangeRole && (
                            <Link
                              className={styles.viewLink}
                              to={`/administrators/${administrator.id}/role`}
                            >
                              Change role
                            </Link>
                          )}

                          <Link
                            className={styles.viewLink}
                            to={`/administrators/${administrator.id}`}
                          >
                            View
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className={styles.pagination}>
            <span>
              {getAdministratorsPageLabel(previousCursors.length)}
            </span>

            <div className={styles.paginationActions}>
              <Button
                variant="outline"
                size="sm"
                onClick={handlePrevious}
                disabled={
                  previousCursors.length <= 1 || isLoading
                }
              >
                <ChevronLeft size={16} />
                Previous
              </Button>

              <Button
                variant="outline"
                size="sm"
                onClick={handleNext}
                disabled={!hasMore || isLoading}
              >
                Next
                <ChevronRight size={16} />
              </Button>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
};
