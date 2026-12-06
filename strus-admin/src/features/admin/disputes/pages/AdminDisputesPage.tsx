import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Scale,
  Search,
} from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";

import { Button } from "../../../../components/ui/Button";
import { Card } from "../../../../components/ui/Card";
import { ErrorState } from "../../../../components/ui/ErrorState";
import { Input } from "../../../../components/ui/Input";
import { PageHeader } from "../../../../components/ui/PageHeader";
import { RouteLoading } from "../../../../components/ui/RouteLoading";
import { StatusBadge } from "../../../../components/ui/StatusBadge";
import { getAdminErrorMessage } from "../../../../lib/api/api-error";
import { useAdminAuthStore } from "../../../auth/store/admin-auth.store";
import {
  buildDisputesSearchParams,
  canReadDisputes,
  formatDisputeDate,
  formatDisputeOrigin,
  formatDisputeStatus,
  getDisputeStatusTone,
  getDisputeUserDisplayName,
  getDisputesPageLabel,
  parseDisputesSearchParams,
} from "../admin-disputes-view-model";
import { adminDisputesApi } from "../api/admin-disputes.api";
import {
  DISPUTE_ORIGINS,
  DISPUTE_ORIGIN_LABELS,
  DISPUTE_STATUSES,
  DISPUTE_STATUS_LABELS,
  type AdminDisputeCounts,
  type AdminDisputeListItem,
  type DisputeOrigin,
  type DisputeStatus,
} from "../types/admin-dispute.types";
import styles from "./AdminDisputesPage.module.css";

const PAGE_SIZE = 25;

const EMPTY_COUNTS: AdminDisputeCounts = {
  OPEN: 0,
  UNDER_REVIEW: 0,
  RESOLUTION_PROPOSED: 0,
  CLOSED: 0,
  total: 0,
};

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

export const AdminDisputesPage: React.FC = () => {
  const admin = useAdminAuthStore((state) => state.admin);
  const [searchParams, setSearchParams] = useSearchParams();
  const parsed = parseDisputesSearchParams(searchParams);
  const draftKey = `${parsed.q}\u0000${parsed.status}\u0000${parsed.origin}`;

  const [items, setItems] = useState<AdminDisputeListItem[]>([]);
  const [counts, setCounts] =
    useState<AdminDisputeCounts>(EMPTY_COUNTS);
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
    origin: parsed.origin,
  });

  const canRead = admin ? canReadDisputes(admin.role) : false;
  const requestKey = `${parsed.q}\u0000${parsed.status}\u0000${parsed.origin}\u0000${parsed.cursor}\u0000${reloadKey}`;
  const previousCursors =
    cursorStack.key === draftKey
      ? cursorStack.stack
      : [undefined];
  const searchDraft =
    draft.key === draftKey ? draft.q : parsed.q;
  const statusDraft =
    draft.key === draftKey ? draft.status : parsed.status;
  const originDraft =
    draft.key === draftKey ? draft.origin : parsed.origin;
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

    adminDisputesApi
      .list({
        q: parsed.q || undefined,
        status: parsed.status || undefined,
        origin: parsed.origin || undefined,
        cursor: parsed.cursor || undefined,
        limit: PAGE_SIZE,
      })
      .then((response) => {
        if (!active) return;

        setItems(response.items);
        setCounts(response.counts);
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
    parsed.origin,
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
          eyebrow="Dispute administration"
          title="Disputes"
          description="Review platform disputes and their execution context."
        />

        <ErrorState
          title="Dispute administration is not available"
          message="This account does not have permission to view disputes."
        />
      </div>
    );
  }

  const updateQuery = (
    next: {
      q?: string;
      status?: DisputeStatus | "";
      origin?: DisputeOrigin | "";
      cursor?: string;
    },
    replace: boolean
  ) => {
    setSearchParams(
      buildDisputesSearchParams({
        q: next.q ?? parsed.q,
        status: next.status ?? parsed.status,
        origin: next.origin ?? parsed.origin,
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
        origin: originDraft,
        cursor: "",
      },
      false
    );
  };

  const handleClear = () => {
    setDraft({
      key: draftKey,
      q: "",
      status: "",
      origin: "",
    });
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

    updateQuery({ cursor: nextCursor }, true);
  };

  const handlePrevious = () => {
    if (previousCursors.length <= 1 || isLoading) {
      return;
    }

    const nextStack = previousCursors.slice(0, -1);
    const target = nextStack[nextStack.length - 1];

    setCursorStack({ key: draftKey, stack: nextStack });

    updateQuery({ cursor: target ?? "" }, true);
  };

  const hasActiveFilters = Boolean(
    parsed.q || parsed.status || parsed.origin
  );

  const hasNoItems = items.length === 0;

  return (
    <div className={styles.page}>
      <PageHeader
        eyebrow="Dispute administration"
        title="Disputes"
        description="Triage disputes and inspect the disputed milestone, submissions and negotiation history. Ruling publication and continuation remain blocked until the business rules are approved."
      />

      <div className={styles.countGrid}>
        <div className={styles.countCard}>
          <span>Open</span>
          <strong>{counts.OPEN}</strong>
        </div>
        <div className={styles.countCard}>
          <span>Under review</span>
          <strong>{counts.UNDER_REVIEW}</strong>
        </div>
        <div className={styles.countCard}>
          <span>Resolution proposed</span>
          <strong>{counts.RESOLUTION_PROPOSED}</strong>
        </div>
        <div className={styles.countCard}>
          <span>Total</span>
          <strong>{counts.total}</strong>
        </div>
      </div>

      <Card className={styles.filterCard}>
        <form
          className={styles.filters}
          onSubmit={handleSearch}
        >
          <div className={styles.searchField}>
            <Input
              label="Search disputes"
              type="search"
              value={searchDraft}
              onChange={(event) =>
                setDraft({
                  key: draftKey,
                  q: event.target.value,
                  status: statusDraft,
                  origin: originDraft,
                })
              }
              placeholder="Reason, resolution, project or ID"
              maxLength={200}
              disabled={isLoading}
            />
          </div>

          <label className={styles.selectField}>
            <span>Status</span>
            <select
              value={statusDraft}
              onChange={(event) =>
                setDraft({
                  key: draftKey,
                  q: searchDraft,
                  status: event.target
                    .value as DisputeStatus | "",
                  origin: originDraft,
                })
              }
              disabled={isLoading}
            >
              <option value="">All statuses</option>
              {DISPUTE_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {DISPUTE_STATUS_LABELS[status]}
                </option>
              ))}
            </select>
          </label>

          <label className={styles.selectField}>
            <span>Origin</span>
            <select
              value={originDraft}
              onChange={(event) =>
                setDraft({
                  key: draftKey,
                  q: searchDraft,
                  status: statusDraft,
                  origin: event.target
                    .value as DisputeOrigin | "",
                })
              }
              disabled={isLoading}
            >
              <option value="">All origins</option>
              {DISPUTE_ORIGINS.map((origin) => (
                <option key={origin} value={origin}>
                  {DISPUTE_ORIGIN_LABELS[origin]}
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

      {error && hasNoItems && !isLoading ? (
        <ErrorState
          title="Could not load disputes"
          message={error}
          onRetry={() => setReloadKey((key) => key + 1)}
        />
      ) : isLoading && hasNoItems ? (
        <Card className={styles.tableCard}>
          <TableSkeleton />
        </Card>
      ) : hasNoItems ? (
        <Card className={styles.emptyCard}>
          <div className={styles.emptyIcon} aria-hidden="true">
            <Scale size={24} />
          </div>
          <h2>
            {hasActiveFilters
              ? "No disputes match these filters"
              : "No disputes found"}
          </h2>
          <p>
            {hasActiveFilters
              ? "Try a different search term or clear the status and origin filters."
              : "Disputes raised on milestones will appear here."}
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
              <h2>Dispute queue</h2>
              <p>
                {isLoading
                  ? "Refreshing…"
                  : `${items.length} dispute${
                      items.length === 1 ? "" : "s"
                    } on this page`}
              </p>
            </div>
          </div>

          <div className={styles.tableWrapper}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Dispute</th>
                  <th scope="col">Project / milestone</th>
                  <th scope="col">Origin</th>
                  <th scope="col">Status</th>
                  <th scope="col">Raised by</th>
                  <th scope="col">Created</th>
                  <th scope="col">
                    <span className={styles.srOnly}>
                      Actions
                    </span>
                  </th>
                </tr>
              </thead>

              <tbody>
                {items.map((dispute) => (
                  <tr key={dispute.id}>
                    <td>
                      <Link
                        className={styles.disputeCell}
                        to={`/disputes/${dispute.id}`}
                      >
                        <strong>
                          {dispute.reason.length > 90
                            ? `${dispute.reason.slice(0, 90)}…`
                            : dispute.reason}
                        </strong>
                        <span className={styles.mono}>
                          {dispute.id}
                        </span>
                      </Link>
                    </td>

                    <td>
                      <span className={styles.stack}>
                        <strong>
                          {dispute.milestone.project.title}
                        </strong>
                        <span>
                          Milestone {dispute.milestone.order}
                        </span>
                      </span>
                    </td>

                    <td>
                      {formatDisputeOrigin(dispute.origin)}
                    </td>

                    <td>
                      <StatusBadge
                        tone={getDisputeStatusTone(
                          dispute.status
                        )}
                      >
                        {formatDisputeStatus(dispute.status)}
                      </StatusBadge>
                    </td>

                    <td>
                      {getDisputeUserDisplayName(
                        dispute.createdBy
                      )}
                    </td>

                    <td>{formatDisputeDate(dispute.createdAt)}</td>

                    <td className={styles.rowAction}>
                      <Link
                        className={styles.viewLink}
                        to={`/disputes/${dispute.id}`}
                      >
                        Review
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className={styles.pagination}>
            <span>
              {getDisputesPageLabel(previousCursors.length)}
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
