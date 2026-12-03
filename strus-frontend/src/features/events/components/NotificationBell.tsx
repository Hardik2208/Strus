import React, { useEffect, useRef, useState } from 'react';
import { Bell } from 'lucide-react';

import { useDashboardPerspective } from '../hooks/useDashboardPerspective';
import { useUnreadCount } from '../hooks/useEvents';
import type { DashboardPerspective } from '../types/event.types';
import { formatUnreadCount } from '../utils/eventFormat';
import { NotificationCenter } from './NotificationCenter';

interface NotificationBellProps {
  perspective?: DashboardPerspective;
}

export const NotificationBell: React.FC<NotificationBellProps> = ({
  perspective,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const derivedPerspective = useDashboardPerspective();
  const activePerspective = perspective ?? derivedPerspective;

  const {
    data: unread,
    isLoading,
    isError,
  } = useUnreadCount(activePerspective);
  const badge = isLoading || isError ? null : formatUnreadCount(unread?.count ?? 0);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleEscape);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen]);

  const ariaLabel = isLoading
    ? 'Notifications, loading'
    : isError
      ? 'Notifications, unavailable'
      : badge
        ? `Notifications, ${unread?.count ?? 0} unread`
        : 'Notifications, no unread items';

  return (
    <div
      ref={containerRef}
      style={{
        position: 'relative',
        display: 'flex',
        alignItems: 'center',
        maxWidth: 'calc(100vw - var(--space-32))',
      }}
    >
      <button
        type="button"
        onClick={() => setIsOpen((open) => !open)}
        aria-label={ariaLabel}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        aria-controls="notification-center"
        style={{
          background: isOpen ? 'var(--color-surface-hover)' : 'none',
          border: 'none',
          cursor: 'pointer',
          padding: '8px',
          borderRadius: '50%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: 'var(--color-text-secondary)',
          position: 'relative',
          transition: 'background-color 0.2s',
        }}
      >
        <Bell size={20} aria-hidden="true" />

        {badge && (
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              top: '4px',
              right: '6px',
              backgroundColor: 'var(--color-error)',
              color: 'white',
              fontSize: '10px',
              fontWeight: 700,
              minWidth: '16px',
              height: '16px',
              borderRadius: '10px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '0 4px',
              boxShadow: '0 0 0 2px var(--color-surface)',
            }}
          >
            {badge}
          </span>
        )}
      </button>

      {isOpen && (
        <NotificationCenter
          perspective={activePerspective}
          onClose={() => setIsOpen(false)}
        />
      )}
    </div>
  );
};
