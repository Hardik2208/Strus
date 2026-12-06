import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  ScrollText,
  Search,
} from "lucide-react";
import { useSearchParams } from "react-router-dom";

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
  buildAuditSearchParams,
  canReadAudit,
  formatAuditAction,
  formatAuditActorType,
  formatAuditDateTime,
  formatAuditSource,
  getAuditActionTone,
  getAuditActorLabel,
  getAuditPageLabel,
  getAuditTargetLabel,
  parseAuditSearchParams,
  stringifyAuditMetadata,
  toAuditDateBound,
} from "../admin-audit-view-model";
import { adminAuditApi } from "../api/admin-audit.api";
import {
  PLATFORM_AUDIT_ACTIONS,
  PLATFORM_AUDIT_ACTION_LABELS,
  PLATFORM_AUDIT_ACTOR_TYPES,
  PLATFORM_AUDIT_ACTOR_TYPE_LABELS,
  PLATFORM_AUDIT_SOURCES,
  PLATFORM_AUDIT_SOURCE_LABELS,
  type AdminAuditItem,
  type PlatformAuditAction,
  type PlatformAuditActorType,
  type PlatformAuditSource,
} from "../types/admin-audit.types";
import styles from "./AdminAuditLogsPage.module.css";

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

export const AdminAuditLogsPage: React.FC = () => {
  const admin = useAdminAuthStore((state) => state.admin);
  const [searchParams, setSearchParams] = useSearchParams();
  const parsed = parseAuditSearchParams(searchParams);
  const draftKey = `${parsed.action}\u0000${parsed.actorType}\u0000${parsed.source}\u0000${parsed.from}\u0000${parsed.to}`;

  const [items, setItems] = useState<AdminAuditItem[]>([]);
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
    action: parsed.action,
    actorType: parsed.actorType,
    source: parsed.source,
    from: parsed.from,
    to: parsed.to,
  });

  const canRead = admin ? canReadAudit(admin.role) : false;
  const requestKey = `${parsed.action}\u0000${parsed.actorType}\u0000${parsed.source}\u0000${parsed.from}\u0000${parsed.to}\u0000${parsed.cursor}\u0000${reloadKey}`;
  const previousCursors =
    cursorStack.key === draftKey
      ? cursorStack.stack
      : [undefined];
  const actionDraft =
    draft.key === draftKey ? draft.action : parsed.action;
  const actorTypeDraft =
    draft.key === draftKey
      ? draft.actorType
      : parsed.actorType;
  const sourceDraft =
    draft.key === draftKey ? draft.source : parsed.source;
  const fromDraft =
    draft.key === draftKey ? draft.from : parsed.from;
  const toDraft =
    draft.key === draftKey ? draft.to : parsed.to;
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

    adminAuditApi
      .list({
        action: parsed.action || undefined,
        actorType: parsed.actorType || undefined,
        source: parsed.source || undefined,
        from: toAuditDateBound(parsed.from, "start"),
        to: toAuditDateBound(parsed.to, "end"),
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
    parsed.action,
    parsed.actorType,
    parsed.source,
    parsed.from,
    parsed.to,
    parsed.cursor,
    requestKey,
  ]);

  if (!admin) {
    return <RouteLoading />;
  }

  if (!canRead) {
    return (
      <div className={styles.page}>
        <PageHeader
          eyebrow="Platform audit"
          title="Audit logs"
          description="Read-only platform administration audit history."
        />

        <ErrorState
          title="Audit history is not available"
          message="Only platform administrators and super administrators can read audit history."
        />
      </div>
    );
  }

  const updateQuery = (
    next: {
      action?: PlatformAuditAction | "";
      actorType?: PlatformAuditActorType | "";
      source?: PlatformAuditSource | "";
      from?: string;
      to?: string;
      cursor?: string;
    },
    replace: boolean
  ) => {
    setSearchParams(
      buildAuditSearchParams({
        action: next.action ?? parsed.action,
        actorType: next.actorType ?? parsed.actorType,
        source: next.source ?? parsed.source,
        from: next.from ?? parsed.from,
        to: next.to ?? parsed.to,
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
        action: actionDraft,
        actorType: actorTypeDraft,
        source: sourceDraft,
        from: fromDraft,
        to: toDraft,
        cursor: "",
      },
      false
    );
  };

  const handleClear = () => {
    setDraft({
      key: draftKey,
      action: "",
      actorType: "",
      source: "",
      from: "",
      to: "",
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
    parsed.action ||
      parsed.actorType ||
      parsed.source ||
      parsed.from ||
      parsed.to
  );

  const hasNoItems = items.length === 0;

  return (
    <div className={styles.page}>
      <PageHeader
        eyebrow="Platform audit"
        title="Audit logs"
        description="Append-only platform administration history. Audit entries cannot be edited or deleted through the console."
      />

      <Card className={styles.filterCard}>
        <form
          className={styles.filters}
          onSubmit={handleSearch}
        >
          <label className={styles.selectField}>
            <span>Action</span>
            <select
              value={actionDraft}
              onChange={(event) =>
                setDraft({
                  key: draftKey,
                  action: event.target
                    .value as PlatformAuditAction | "",
                  actorType: actorTypeDraft,
                  source: sourceDraft,
                  from: fromDraft,
                  to: toDraft,
                })
              }
              disabled={isLoading}
            >
              <option value="">All actions</option>
              {PLATFORM_AUDIT_ACTIONS.map((action) => (
                <option key={action} value={action}>
                  {PLATFORM_AUDIT_ACTION_LABELS[action]}
                </option>
              ))}
            </select>
          </label>

          <label className={styles.selectField}>
            <span>Actor type</span>
            <select
              value={actorTypeDraft}
              onChange={(event) =>
                setDraft({
                  key: draftKey,
                  action: actionDraft,
                  actorType: event.target
                    .value as PlatformAuditActorType | "",
                  source: sourceDraft,
                  from: fromDraft,
                  to: toDraft,
                })
              }
              disabled={isLoading}
            >
              <option value="">All actors</option>
              {PLATFORM_AUDIT_ACTOR_TYPES.map((actorType) => (
                <option key={actorType} value={actorType}>
                  {PLATFORM_AUDIT_ACTOR_TYPE_LABELS[actorType]}
                </option>
              ))}
            </select>
          </label>

          <label className={styles.selectField}>
            <span>Source</span>
            <select
              value={sourceDraft}
              onChange={(event) =>
                setDraft({
                  key: draftKey,
                  action: actionDraft,
                  actorType: actorTypeDraft,
                  source: event.target
                    .value as PlatformAuditSource | "",
                  from: fromDraft,
                  to: toDraft,
                })
              }
              disabled={isLoading}
            >
              <option value="">All sources</option>
              {PLATFORM_AUDIT_SOURCES.map((source) => (
                <option key={source} value={source}>
                  {PLATFORM_AUDIT_SOURCE_LABELS[source]}
                </option>
              ))}
            </select>
          </label>

          <div className={styles.dateField}>
            <Input
              label="From"
              type="date"
              value={fromDraft}
              onChange={(event) =>
                setDraft({
                  key: draftKey,
                  action: actionDraft,
                  actorType: actorTypeDraft,
                  source: sourceDraft,
                  from: event.target.value,
                  to: toDraft,
                })
              }
              disabled={isLoading}
            />
          </div>

          <div className={styles.dateField}>
            <Input
              label="To"
              type="date"
              value={toDraft}
              onChange={(event) =>
                setDraft({
                  key: draftKey,
                  action: actionDraft,
                  actorType: actorTypeDraft,
                  source: sourceDraft,
                  from: fromDraft,
                  to: event.target.value,
                })
              }
              disabled={isLoading}
            />
          </div>

          <div className={styles.filterActions}>
            <Button type="submit" disabled={isLoading}>
              <Search size={16} />
              Filter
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
          title="Could not load audit history"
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
            <ScrollText size={24} />
          </div>
          <h2>
            {hasActiveFilters
              ? "No audit entries match these filters"
              : "No audit entries found"}
          </h2>
          <p>
            {hasActiveFilters
              ? "Try a different action, actor type, source or date range."
              : "Platform administration actions will appear here."}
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
              <h2>Audit history</h2>
              <p>
                {isLoading
                  ? "Refreshing…"
                  : `${items.length} entr${
                      items.length === 1 ? "y" : "ies"
                    } on this page`}
              </p>
            </div>
          </div>

          <div className={styles.tableWrapper}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Time</th>
                  <th scope="col">Action</th>
                  <th scope="col">Actor</th>
                  <th scope="col">Source</th>
                  <th scope="col">Target</th>
                  <th scope="col">Request</th>
                  <th scope="col">Metadata</th>
                </tr>
              </thead>

              <tbody>
                {items.map((item) => (
                  <tr key={item.id}>
                    <td>{formatAuditDateTime(item.createdAt)}</td>

                    <td>
                      <StatusBadge
                        tone={getAuditActionTone(item.action)}
                      >
                        {formatAuditAction(item.action)}
                      </StatusBadge>
                    </td>

                    <td>
                      <span className={styles.stack}>
                        <strong>{getAuditActorLabel(item)}</strong>
                        <span>
                          {formatAuditActorType(item.actorType)}
                        </span>
                      </span>
                    </td>

                    <td>{formatAuditSource(item.source)}</td>

                    <td>{getAuditTargetLabel(item)}</td>

                    <td className={styles.mono}>
                      {item.requestId || "—"}
                    </td>

                    <td>
                      {item.metadata ? (
                        <details className={styles.metadata}>
                          <summary>View</summary>
                          <pre>
                            {stringifyAuditMetadata(
                              item.metadata
                            )}
                          </pre>
                        </details>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className={styles.pagination}>
            <span>
              {getAuditPageLabel(previousCursors.length)}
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
