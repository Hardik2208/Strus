import React, {
  useEffect,
  useState,
} from "react";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Search,
  Users,
} from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";

import { Button } from "../../../../components/ui/Button";
import { Card } from "../../../../components/ui/Card";
import { ErrorState } from "../../../../components/ui/ErrorState";
import { Input } from "../../../../components/ui/Input";
import { PageHeader } from "../../../../components/ui/PageHeader";
import { RouteLoading } from "../../../../components/ui/RouteLoading";
import { StatusBadge } from "../../../../components/ui/StatusBadge";
import {
  getAdminErrorMessage,
} from "../../../../lib/api/api-error";
import { useAdminAuthStore } from "../../../auth/store/admin-auth.store";
import {
  buildUsersSearchParams,
  canReadUsers,
  formatUserDate,
  formatUserStatus,
  formatVerificationLevel,
  getUserDisplayName,
  getUserInitials,
  getUsersEmptyState,
  getUsersPageLabel,
  getUserStatusTone,
  parseUsersSearchParams,
} from "../admin-users-view-model";
import { adminUsersApi } from "../api/admin-users.api";
import {
  USER_STATUSES,
  USER_STATUS_LABELS,
  type AdminUserListItem,
  type UserStatus,
} from "../types/admin-user.types";
import styles from "./AdminUsersPage.module.css";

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
      </div>
    ))}
  </div>
);

export const AdminUsersPage: React.FC = () => {
  const admin = useAdminAuthStore((state) => state.admin);
  const [searchParams, setSearchParams] = useSearchParams();
  const parsed = parseUsersSearchParams(searchParams);
  const draftKey = `${parsed.q}\u0000${parsed.status}`;

  const [items, setItems] = useState<AdminUserListItem[]>([]);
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
    status: parsed.status,
  });

  const canRead = admin ? canReadUsers(admin.role) : false;
  const requestKey = `${parsed.q}\u0000${parsed.status}\u0000${parsed.cursor}\u0000${reloadKey}`;
  const previousCursors =
    cursorStack.key === draftKey
      ? cursorStack.stack
      : [undefined];
  const searchDraft =
    draft.key === draftKey ? draft.q : parsed.q;
  const statusDraft =
    draft.key === draftKey ? draft.status : parsed.status;
  const isLoading = canRead && loadedKey !== requestKey;
  const error =
    errorState?.key === requestKey
      ? errorState.message
      : null;

  useEffect(() => {
    if (!canRead) {
      return;
    }

    let active = true;

    adminUsersApi
      .list({
        q: parsed.q || undefined,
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
  }, [
    canRead,
    parsed.q,
    parsed.status,
    parsed.cursor,
    requestKey,
  ]);

  if (!admin) {
    return <RouteLoading />;
  }

  if (!canRead) {
    return (
      <div>
        <PageHeader
          eyebrow="User management"
          title="Users"
          description="Search and inspect registered Strus accounts."
        />

        <ErrorState
          title="User management is not available"
          message="This account does not have permission to view users. Only platform administrators and super administrators can access user management."
        />
      </div>
    );
  }

  const updateQuery = (
    next: {
      q?: string;
      status?: UserStatus | "";
      cursor?: string;
    },
    replace: boolean
  ) => {
    setSearchParams(
      buildUsersSearchParams({
        q: next.q ?? parsed.q,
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
        status: statusDraft,
        cursor: "",
      },
      false
    );
  };

  const handleClear = () => {
    setDraft({ key: draftKey, q: "", status: "" });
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

  const emptyState = getUsersEmptyState({
    itemCount: items.length,
    hasQuery: Boolean(parsed.q),
    hasStatusFilter: Boolean(parsed.status),
  });

  const hasActiveFilters = Boolean(
    parsed.q || parsed.status
  );

  return (
    <div className={styles.page}>
      <PageHeader
        eyebrow="User management"
        title="Users"
        description="Search registered accounts, inspect account state, and manage access. Status changes are enforced by the backend."
      />

      <Card className={styles.filterCard}>
        <form
          className={styles.filters}
          onSubmit={handleSearch}
        >
          <div className={styles.searchField}>
            <Input
              label="Search users"
              type="search"
              value={searchDraft}
              onChange={(event) =>
                setDraft({
                  key: draftKey,
                  q: event.target.value,
                  status: statusDraft,
                })
              }
              placeholder="Name, email or user ID"
              maxLength={200}
              disabled={isLoading}
            />
          </div>

          <label className={styles.selectField}>
            <span>Account status</span>
            <select
              value={statusDraft}
              onChange={(event) =>
                setDraft({
                  key: draftKey,
                  q: searchDraft,
                  status: event.target.value as UserStatus | "",
                })
              }
              disabled={isLoading}
            >
              <option value="">All statuses</option>
              {USER_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {USER_STATUS_LABELS[status]}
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
          title="Could not load users"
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
            <Users size={24} />
          </div>
          <h2>
            {emptyState === "no-matches"
              ? "No users match these filters"
              : "No users found"}
          </h2>
          <p>
            {emptyState === "no-matches"
              ? "Try a different name, email address or user ID, or clear the status filter."
              : "Registered Strus accounts will appear here."}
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
              <h2>Registered users</h2>
              <p>
                {isLoading
                  ? "Refreshing…"
                  : `${items.length} account${
                      items.length === 1 ? "" : "s"
                    } on this page`}
              </p>
            </div>
          </div>

          <div className={styles.tableWrapper}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">User</th>
                  <th scope="col">Email</th>
                  <th scope="col">Status</th>
                  <th scope="col">Verification</th>
                  <th scope="col">Profile</th>
                  <th scope="col">Registered</th>
                  <th scope="col">Updated</th>
                  <th scope="col">
                    <span className={styles.srOnly}>
                      Actions
                    </span>
                  </th>
                </tr>
              </thead>

              <tbody>
                {items.map((user) => (
                  <tr key={user.id}>
                    <td>
                      <Link
                        className={styles.userCell}
                        to={`/users/${user.id}`}
                      >
                        <span
                          className={styles.avatar}
                          aria-hidden="true"
                        >
                          {user.profile?.avatarUrl ? (
                            <img
                              src={user.profile.avatarUrl}
                              alt=""
                            />
                          ) : (
                            getUserInitials(user)
                          )}
                        </span>

                        <span className={styles.userText}>
                          <strong>
                            {getUserDisplayName(user)}
                          </strong>
                          <span>
                            {user.profile?.username
                              ? `@${user.profile.username}`
                              : user.id}
                          </span>
                        </span>
                      </Link>
                    </td>

                    <td className={styles.emailCell}>
                      {user.email}
                    </td>

                    <td>
                      <StatusBadge
                        tone={getUserStatusTone(user.status)}
                      >
                        {formatUserStatus(user.status)}
                      </StatusBadge>
                    </td>

                    <td>
                      {formatVerificationLevel(
                        user.verificationLevel
                      )}
                    </td>

                    <td>
                      <StatusBadge
                        tone={
                          user.profileCompleted
                            ? "success"
                            : "neutral"
                        }
                      >
                        {user.profileCompleted
                          ? "Complete"
                          : "Incomplete"}
                      </StatusBadge>
                    </td>

                    <td>{formatUserDate(user.createdAt)}</td>

                    <td>{formatUserDate(user.updatedAt)}</td>

                    <td className={styles.rowAction}>
                      <Link
                        className={styles.viewLink}
                        to={`/users/${user.id}`}
                      >
                        View
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className={styles.pagination}>
            <span>
              {getUsersPageLabel(previousCursors.length)}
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
