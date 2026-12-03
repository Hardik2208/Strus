import React, { useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Loader2, RefreshCw } from 'lucide-react';

import { EventRow } from '../../events/components/EventRow';
import {
  useEventList,
  useMarkEventRead,
} from '../../events/hooks/useEvents';
import type {
  AppEvent,
  DashboardPerspective,
} from '../../events/types/event.types';
import { selectVisibleEvents } from '../../events/utils/eventCache';
import { getEventDestination } from '../../events/utils/eventNavigation';
import { ListSkeleton } from '../components/widgets/Skeletons';

export const ActivitiesPage: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const perspective: DashboardPerspective = location.pathname.includes(
    '/professional'
  )
    ? 'professional'
    : 'client';

  const markRead = useMarkEventRead(perspective);
  const {
    data,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isLoading,
    isError,
    refetch,
  } = useEventList(perspective, 20);

  const events = useMemo(() => selectVisibleEvents(data?.pages), [data]);

  const handleEventClick = (event: AppEvent) => {
    markRead.mutate(event.id);

    const destination = getEventDestination(event, perspective);
    if (destination) {
      navigate(destination);
    }
  };

  return (
    <div
      style={{
        maxWidth: '800px',
        margin: '0 auto',
        padding: 'var(--space-24) 0',
        display: 'flex',
        flexDirection: 'column',
        gap: 'var(--space-32)',
      }}
    >
      <div>
        <h1
          style={{
            fontSize: '28px',
            fontFamily: 'var(--font-display)',
            fontWeight: 600,
            color: 'var(--color-text-primary)',
          }}
        >
          Recent Activities
        </h1>
        <p
          style={{
            color: 'var(--color-text-secondary)',
            marginTop: 'var(--space-8)',
          }}
        >
          {perspective === 'professional'
            ? 'Activities across your professional engagements.'
            : 'Activities across your client projects.'}
        </p>
      </div>

      <section>
        {isLoading ? (
          <ListSkeleton count={10} />
        ) : isError ? (
          <div
            style={{
              padding: 'var(--space-32)',
              textAlign: 'center',
              color: 'var(--color-text-secondary)',
              border: '1px solid var(--color-border)',
              borderRadius: '8px',
            }}
          >
            <p style={{ margin: 0 }}>Unable to load activities.</p>
            <button
              type="button"
              onClick={() => void refetch()}
              style={{
                marginTop: 'var(--space-12)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 'var(--space-4)',
                border: '1px solid var(--color-border)',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--color-surface)',
                color: 'var(--color-text-primary)',
                cursor: 'pointer',
                padding: 'var(--space-8) var(--space-12)',
              }}
            >
              <RefreshCw size={14} />
              Retry
            </button>
          </div>
        ) : events.length === 0 ? (
          <div
            style={{
              padding: 'var(--space-48) var(--space-24)',
              textAlign: 'center',
              color: 'var(--color-text-secondary)',
              border: '1px solid var(--color-border)',
              borderRadius: '8px',
            }}
          >
            No activity yet.
          </div>
        ) : (
          <div
            style={{
              border: '1px solid var(--color-border)',
              borderRadius: '8px',
              overflow: 'hidden',
              backgroundColor: 'var(--color-surface-base)',
            }}
          >
            {events.map((event) => (
              <EventRow
                key={event.id}
                event={event}
                onClick={handleEventClick}
              />
            ))}

            {hasNextPage && (
              <button
                type="button"
                onClick={() => void fetchNextPage()}
                disabled={isFetchingNextPage}
                style={{
                  width: '100%',
                  padding: 'var(--space-12)',
                  border: 'none',
                  borderTop: '1px solid var(--color-border)',
                  background: 'var(--color-surface)',
                  color: 'var(--color-text-secondary)',
                  cursor: 'pointer',
                  fontSize: 'var(--text-sm)',
                }}
              >
                {isFetchingNextPage ? (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 'var(--space-4)',
                    }}
                  >
                    <Loader2 size={14} className="animate-spin" />
                    Loading more…
                  </span>
                ) : (
                  'Load more'
                )}
              </button>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
