import React from 'react';

import type { AppEvent } from '../types/event.types';
import { formatEventTimestamp } from '../utils/eventFormat';
import { getEventPresentation } from '../utils/eventPresentation';

interface EventRowProps {
  event: AppEvent;
  onClick: (event: AppEvent) => void;
}

export const EventRow: React.FC<EventRowProps> = ({ event, onClick }) => {
  const presentation = getEventPresentation(
    event.type,
    event.title,
    event.message
  );
  const Icon = presentation.icon;
  const isUnread = event.readAt === null;
  const timestamp = formatEventTimestamp(event.createdAt);

  return (
    <button
      type="button"
      role="button"
      tabIndex={0}
      data-category={presentation.category}
      aria-label={[presentation.title, presentation.message, timestamp]
        .filter(Boolean)
        .join('. ')}
      onClick={() => onClick(event)}
      style={{
        width: '100%',
        display: 'flex',
        alignItems: 'flex-start',
        gap: 'var(--space-12)',
        padding: 'var(--space-12) var(--space-16)',
        border: 'none',
        borderBottom: '1px solid var(--color-border)',
        background: isUnread ? 'var(--color-surface-hover)' : 'transparent',
        textAlign: 'left',
        font: 'inherit',
        color: 'inherit',
        cursor: 'pointer',
        transition: 'background-color 0.2s ease',
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.backgroundColor = 'var(--color-surface-hover)';
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.backgroundColor = isUnread
          ? 'var(--color-surface-hover)'
          : 'transparent';
      }}
    >
      <span
        aria-hidden="true"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: '32px',
          height: '32px',
          borderRadius: '50%',
          backgroundColor: presentation.bgColor,
          color: presentation.color,
          flexShrink: 0,
        }}
      >
        <Icon size={16} />
      </span>

      <span
        style={{
          flex: 1,
          minWidth: 0,
          display: 'flex',
          flexDirection: 'column',
          gap: '4px',
        }}
      >
        <span
          style={{
            fontSize: '13px',
            fontWeight: isUnread ? 600 : 500,
            color: 'var(--color-text-primary)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {presentation.title}
        </span>
        <span
          style={{
            fontSize: '13px',
            color: 'var(--color-text-secondary)',
            display: '-webkit-box',
            WebkitLineClamp: 2,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {presentation.message}
        </span>
        {timestamp && (
          <span
            style={{
              fontSize: '11px',
              color: 'var(--color-text-muted)',
              marginTop: '2px',
            }}
          >
            {timestamp}
          </span>
        )}
      </span>

      {isUnread && (
        <span
          aria-hidden="true"
          style={{
            width: '8px',
            height: '8px',
            borderRadius: '50%',
            backgroundColor: 'var(--color-primary)',
            flexShrink: 0,
            marginTop: '6px',
          }}
        />
      )}
    </button>
  );
};
