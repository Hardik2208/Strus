import React, { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Activity } from 'lucide-react';

import { EventRow } from '../../../events/components/EventRow';
import { useMarkEventRead } from '../../../events/hooks/useEvents';
import type {
  AppEvent,
  DashboardPerspective,
} from '../../../events/types/event.types';
import {
  dedupeEvents,
  sortEventsNewestFirst,
} from '../../../events/utils/eventCache';
import {
  getActivitiesRoute,
  getEventDestination,
} from '../../../events/utils/eventNavigation';

interface RecentActivitiesProps {
  activities: AppEvent[];
  perspective: DashboardPerspective;
}

export const RecentActivitiesWidget: React.FC<RecentActivitiesProps> = ({
  activities,
  perspective,
}) => {
  const navigate = useNavigate();
  const markRead = useMarkEventRead(perspective);
  const visibleActivities = useMemo(
    () => sortEventsNewestFirst(dedupeEvents(activities)),
    [activities]
  );

  const handleAction = (activity: AppEvent) => {
    markRead.mutate(activity.id);

    const destination = getEventDestination(activity, perspective);
    if (destination) {
      navigate(destination);
    }
  };

  return (
    <div
      style={{
        backgroundColor: 'var(--color-surface-base)',
        border: '1px solid var(--color-border)',
        borderRadius: '8px',
        overflow: 'hidden',
      }}
    >
      {visibleActivities.length === 0 ? (
        <div
          style={{
            padding: 'var(--space-24)',
            textAlign: 'center',
            color: 'var(--color-text-secondary)',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'center',
              marginBottom: 'var(--space-12)',
            }}
          >
            <Activity size={32} style={{ color: 'var(--color-border)' }} />
          </div>
          <h4
            style={{
              fontSize: 'var(--text-md)',
              fontWeight: 500,
              color: 'var(--color-text-primary)',
            }}
          >
            No recent activity
          </h4>
          <p style={{ fontSize: 'var(--text-sm)', marginTop: 'var(--space-4)' }}>
            When things happen in your projects, they will appear here.
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          {visibleActivities.map((activity) => (
            <EventRow
              key={activity.id}
              event={activity}
              onClick={handleAction}
            />
          ))}
        </div>
      )}

      <Link
        to={getActivitiesRoute(perspective)}
        style={{
          display: 'block',
          padding: 'var(--space-12) var(--space-16)',
          borderTop: '1px solid var(--color-border)',
          color: 'var(--color-primary)',
          fontSize: 'var(--text-sm)',
          fontWeight: 500,
          textAlign: 'center',
          textDecoration: 'none',
        }}
      >
        View all activity
      </Link>
    </div>
  );
};
