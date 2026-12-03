import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import { socketManager } from '../../../core/realtime/socket-manager';
import { SOCKET_EVENTS } from '../../../core/realtime/socket-events';
import type { RealtimeEvent } from '../../../core/realtime/socket-types';
import { invalidateDashboardEventQueries } from '../../events/hooks/useEvents';

type EventNotificationPayload = {
  event?: {
    type?: string;
    resourceType?: string;
  };
};

// Disputes are delivered through the generic event-notification socket, not a
// dispute-specific channel. The persisted event type/resource is authoritative.
function isDisputeNotification(
  event: RealtimeEvent<EventNotificationPayload>
): boolean {
  const notification = event.data?.event;

  return (
    notification?.resourceType === 'DISPUTE' ||
    (notification?.type ?? '').startsWith('DISPUTE_')
  );
}

function isActionRequestNotification(
  event: RealtimeEvent<EventNotificationPayload>
): boolean {
  const notification = event.data?.event;

  return (
    notification?.resourceType === 'ACTION_REQUEST' ||
    (notification?.type ?? '').startsWith('ACTION_REQUEST_')
  );
}

export function useDashboardRealtime() {
  const queryClient = useQueryClient();
  const lastStatusRef = useRef<string | null>(null);

  useEffect(() => {
    socketManager.connect();

    const refreshEventsAndDashboard = () => {
      invalidateDashboardEventQueries(queryClient);
    };

    const refreshResolutionQueries = () => {
      refreshEventsAndDashboard();
      queryClient.invalidateQueries({ queryKey: ['negotiations'] });
      queryClient.invalidateQueries({ queryKey: ['disputes'] });
      queryClient.invalidateQueries({ queryKey: ['execution'] });
      queryClient.invalidateQueries({ queryKey: ['projects'] });
    };

    const refreshEventNotification = (
      event: RealtimeEvent<EventNotificationPayload>
    ) => {
      if (
        isDisputeNotification(event) ||
        isActionRequestNotification(event)
      ) {
        refreshResolutionQueries();
        return;
      }

      refreshEventsAndDashboard();
    };

    // One subscription set for the dashboard. Invitation-specific invalidation
    // stays in useInvitationSockets/useAgreementRealtime to avoid duplicates.
    const unsubscribes = [
      socketManager.subscribe(
        SOCKET_EVENTS.EVENT_NOTIFICATION_CREATED,
        refreshEventNotification
      ),
      socketManager.subscribe(
        SOCKET_EVENTS.EVENT_NOTIFICATION_READ,
        refreshEventsAndDashboard
      ),
      socketManager.subscribe(
        SOCKET_EVENTS.SUBMISSION_APPROVED,
        refreshEventsAndDashboard
      ),
      socketManager.subscribe(
        SOCKET_EVENTS.SUBMISSION_REVISION_REQUESTED,
        refreshEventsAndDashboard
      ),
      socketManager.subscribe(
        SOCKET_EVENTS.PENDING_REVIEWS_UPDATED,
        refreshEventsAndDashboard
      ),
      socketManager.subscribe(
        SOCKET_EVENTS.NEGOTIATION_ACTION_REQUEST_CREATED,
        refreshResolutionQueries
      ),
      socketManager.subscribe(
        SOCKET_EVENTS.NEGOTIATION_ACCEPTED,
        refreshResolutionQueries
      ),
      socketManager.subscribe(
        SOCKET_EVENTS.NEGOTIATION_DECLINED,
        refreshResolutionQueries
      ),
      socketManager.subscribe(
        SOCKET_EVENTS.NEGOTIATION_EXPIRED,
        refreshResolutionQueries
      ),
    ];

    const unsubscribeStatus = socketManager.onStatusChange((status) => {
      const previous = lastStatusRef.current;
      lastStatusRef.current = status;

      if (status === 'connected' && previous !== 'connected') {
        refreshEventsAndDashboard();
      }
    });

    return () => {
      unsubscribes.forEach((unsubscribe) => unsubscribe());
      unsubscribeStatus();
      // The socket is a singleton for the authenticated session; do not
      // disconnect it here.
    };
  }, [queryClient]);
}
