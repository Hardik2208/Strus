import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCheck, Loader2, RefreshCw, X } from 'lucide-react';

import {
  useEventList,
  useMarkAllRead,
  useMarkEventRead,
} from '../hooks/useEvents';
import { EventRow } from './EventRow';
import type { AppEvent, DashboardPerspective } from '../types/event.types';
import { selectVisibleEvents } from '../utils/eventCache';
import { getEventDestination } from '../utils/eventNavigation';

interface NotificationCenterProps {
  perspective: DashboardPerspective;
  onClose: () => void;
}

export const NotificationCenter: React.FC<NotificationCenterProps> = ({
  perspective,
  onClose,
}) => {
  const navigate = useNavigate();
  const markRead = useMarkEventRead(perspective);
  const markAllRead = useMarkAllRead(perspective);

  const {
    data,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isLoading,
    isError,
    refetch,
  } = useEventList(perspective, 20);

  const observerRef = useRef<IntersectionObserver | null>(null);
  const loadMoreRef = useCallback(
    (node: HTMLDivElement | null) => {
      if (isLoading || isFetchingNextPage || !hasNextPage) return;

      observerRef.current?.disconnect();
      observerRef.current = new IntersectionObserver((entries) => {
        if (entries[0]?.isIntersecting && hasNextPage && !isFetchingNextPage) {
          void fetchNextPage();
        }
      });

      if (node) {
        observerRef.current.observe(node);
      }
    },
    [fetchNextPage, hasNextPage, isFetchingNextPage, isLoading]
  );

  useEffect(() => {
    return () => {
      observerRef.current?.disconnect();
      observerRef.current = null;
    };
  }, []);

  const events = useMemo(
    () => selectVisibleEvents(data?.pages),
    [data]
  );

  const handleEventClick = (event: AppEvent) => {
    markRead.mutate(event.id);

    const destination = getEventDestination(event, perspective);
    if (destination) {
      navigate(destination);
      onClose();
    }
    // Informational events remain open so the user can keep browsing.
  };

  return (
    <div
      id="notification-center"
      role="dialog"
      aria-label="Notifications"
      style={{
        position: 'absolute',
        top: '100%',
        right: 0,
        marginTop: 'var(--space-8)',
        width: '380px',
        maxWidth: 'calc(100vw - var(--space-32))',
        maxHeight: 'min(480px, calc(100vh - 96px))',
        backgroundColor: 'var(--color-surface)',
        border: '1px solid var(--color-border)',
        borderRadius: 'var(--radius-lg)',
        boxShadow: 'var(--shadow-lg)',
        display: 'flex',
        flexDirection: 'column',
        zIndex: 100,
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: 'var(--space-16)',
          borderBottom: '1px solid var(--color-border)',
          backgroundColor: 'var(--color-surface)',
          gap: 'var(--space-8)',
        }}
      >
        <h3
          style={{
            fontSize: '16px',
            fontWeight: 600,
            margin: 0,
            color: 'var(--color-text-primary)',
          }}
        >
          Notifications
        </h3>

        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-4)' }}>
          {events.length > 0 && (
            <button
              type="button"
              onClick={() => markAllRead.mutate()}
              disabled={markAllRead.isPending}
              aria-label="Mark all notifications as read"
              title="Mark all as read"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 'var(--space-4)',
                border: 'none',
                background: 'none',
                color: 'var(--color-text-secondary)',
                cursor: 'pointer',
                fontSize: '12px',
                padding: 'var(--space-4)',
              }}
            >
              <CheckCheck size={16} />
              Mark all
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="Close notifications"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              border: 'none',
              background: 'none',
              color: 'var(--color-text-secondary)',
              cursor: 'pointer',
              padding: 'var(--space-4)',
              borderRadius: 'var(--radius-sm)',
            }}
          >
            <X size={18} />
          </button>
        </div>
      </div>

      <div
        aria-live="polite"
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          backgroundColor: 'var(--color-background)',
        }}
      >
        {isLoading ? (
          <div
            style={{
              padding: 'var(--space-32)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 'var(--space-8)',
              color: 'var(--color-text-secondary)',
              fontSize: '14px',
            }}
          >
            <Loader2 size={20} className="animate-spin" />
            Loading notifications…
          </div>
        ) : isError ? (
          <div
            style={{
              padding: 'var(--space-32)',
              textAlign: 'center',
              color: 'var(--color-text-secondary)',
              fontSize: '14px',
            }}
          >
            <p style={{ margin: 0 }}>Unable to load notifications.</p>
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
              fontSize: '14px',
            }}
          >
            You're all caught up.
          </div>
        ) : (
          <>
            {events.map((event, index) => (
              <div
                key={event.id}
                ref={index === events.length - 1 ? loadMoreRef : undefined}
              >
                <EventRow event={event} onClick={handleEventClick} />
              </div>
            ))}

            {hasNextPage && (
              <button
                type="button"
                onClick={() => void fetchNextPage()}
                disabled={isFetchingNextPage}
                style={{
                  padding: 'var(--space-12)',
                  border: 'none',
                  borderTop: '1px solid var(--color-border)',
                  background: 'var(--color-surface)',
                  color: 'var(--color-text-secondary)',
                  cursor: 'pointer',
                  fontSize: '13px',
                }}
              >
                {isFetchingNextPage ? 'Loading more…' : 'Load more'}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
};
