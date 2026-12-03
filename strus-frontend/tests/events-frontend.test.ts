import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { SOCKET_EVENTS } from '../src/core/realtime/socket-events';
import type {
  AppEvent,
  BackendDashboardActivitiesResponse,
  BackendEventActivity,
  EventCursor,
} from '../src/features/events/types/event.types';
import { EVENT_TYPES } from '../src/features/events/types/event.types';
import {
  dedupeEvents,
  patchAllEventsReadInPages,
  patchEventReadInPages,
  selectVisibleEvents,
  unreadCountAfterRead,
} from '../src/features/events/utils/eventCache';
import {
  formatEventTimestamp,
  formatUnreadCount,
} from '../src/features/events/utils/eventFormat';
import {
  buildEventListParams,
  mapBackendDashboardActivities,
  mapBackendEventActivity,
  mapBackendEventList,
  serializeEventCursor,
} from '../src/features/events/utils/eventMapping';
import {
  getActivitiesRoute,
  getEventDestination,
} from '../src/features/events/utils/eventNavigation';
import {
  EVENT_PRESENTATIONS,
  getEventPresentation,
} from '../src/features/events/utils/eventPresentation';
import { EVENT_QUERY_KEYS } from '../src/features/events/utils/eventQueryKeys';

const source = (relativePath: string) =>
  readFileSync(
    new URL(`../src/${relativePath}`, import.meta.url),
    'utf8'
  );

const cursor: EventCursor = {
  createdAt: '2026-11-27T10:00:00.000Z',
  eventId: '11111111-1111-4111-8111-111111111111',
};

function backendActivity(
  overrides: Partial<BackendEventActivity> = {}
): BackendEventActivity {
  return {
    id: 'event-1',
    type: EVENT_TYPES.PROJECT_ACTIVATED,
    audience: 'BOTH',
    resourceType: 'PROJECT',
    resourceId: 'project-1',
    title: 'Project activated',
    description: 'The project is now active.',
    metadata: {
      projectId: 'project-1',
      workspaceId: 'workspace-1',
    },
    createdAt: cursor.createdAt,
    createdBy: {
      id: 'user-1',
      firstName: 'Ada',
      lastName: 'Lovelace',
      avatarUrl: null,
    },
    readAt: null,
    ...overrides,
  };
}

function appEvent(overrides: Partial<AppEvent> = {}): AppEvent {
  return {
    id: 'event-1',
    type: EVENT_TYPES.PROJECT_ACTIVATED,
    audience: 'BOTH',
    resourceType: 'PROJECT',
    resourceId: 'project-1',
    title: 'Project activated',
    message: 'The project is now active.',
    metadata: {
      projectId: 'project-1',
      workspaceId: 'workspace-1',
    },
    createdAt: cursor.createdAt,
    createdBy: {
      id: 'user-1',
      firstName: 'Ada',
      lastName: 'Lovelace',
      avatarUrl: null,
    },
    readAt: null,
    ...overrides,
  };
}

test('maps backend activities and preserves object cursors', () => {
  const response: BackendDashboardActivitiesResponse = {
    activities: [backendActivity()],
    nextCursor: cursor,
    hasMore: true,
  };

  const mapped = mapBackendEventList(response);
  const mappedDashboard = mapBackendDashboardActivities(response);
  const mappedActivity = mapBackendEventActivity(backendActivity());

  assert.equal(mapped.data[0].message, 'The project is now active.');
  assert.ok(!('description' in mapped.data[0]));
  assert.equal(mapped.data[0].readAt, null);
  assert.deepEqual(mapped.data[0].metadata, {
    projectId: 'project-1',
    workspaceId: 'workspace-1',
  });
  assert.deepEqual(mapped.pagination.nextCursor, cursor);
  assert.equal(mapped.pagination.hasMore, true);
  assert.deepEqual(mappedDashboard.activities, mapped.data);
  assert.deepEqual(mappedDashboard.nextCursor, cursor);
  assert.equal(mappedDashboard.hasMore, true);
  assert.equal(mappedActivity.type, EVENT_TYPES.PROJECT_ACTIVATED);
});

test('serializes cursors as JSON strings and omits missing cursors', () => {
  assert.equal(serializeEventCursor(cursor), JSON.stringify(cursor));
  assert.equal(serializeEventCursor(null), undefined);
  assert.deepEqual(buildEventListParams(cursor, 20), {
    limit: 20,
    cursor: JSON.stringify(cursor),
  });
  assert.deepEqual(buildEventListParams(null, 20), { limit: 20 });
});

test('query keys isolate perspective, user and page size', () => {
  const clientKey = EVENT_QUERY_KEYS.list('client', 'user-1', 20);
  const professionalKey = EVENT_QUERY_KEYS.list('professional', 'user-1', 20);

  assert.deepEqual(
    clientKey,
    EVENT_QUERY_KEYS.list('client', 'user-1', 20)
  );
  assert.notDeepEqual(clientKey, professionalKey);
  assert.notDeepEqual(
    clientKey,
    EVENT_QUERY_KEYS.list('client', 'user-2', 20)
  );
  assert.notDeepEqual(
    clientKey,
    EVENT_QUERY_KEYS.list('client', 'user-1', 10)
  );
  assert.notDeepEqual(
    EVENT_QUERY_KEYS.unread('client', 'user-1'),
    EVENT_QUERY_KEYS.unread('professional', 'user-1')
  );
});

test('presentation table covers every Prisma event type', () => {
  const types = Object.values(EVENT_TYPES);

  for (const type of types) {
    const presentation = getEventPresentation(type);

    assert.ok(presentation.icon, `missing icon for ${type}`);
    assert.ok(presentation.label.length > 0, `missing label for ${type}`);
    assert.ok(
      presentation.description.length > 0,
      `missing description for ${type}`
    );
    assert.ok(
      presentation.color.startsWith('var(--color-'),
      `invalid color for ${type}`
    );
    assert.ok(
      presentation.bgColor.startsWith('var(--color-'),
      `invalid background for ${type}`
    );
    assert.notEqual(
      presentation.category,
      'unknown',
      `unmapped category for ${type}`
    );
    assert.ok(EVENT_PRESENTATIONS[type], `missing spec for ${type}`);
  }

  assert.equal(Object.keys(EVENT_PRESENTATIONS).length, types.length);
});

test('presentation falls back gracefully and never invents metadata text', () => {
  const unknown = getEventPresentation('NOT_A_BACKEND_EVENT_TYPE');
  const custom = getEventPresentation(
    EVENT_TYPES.MILESTONE_COMPLETED,
    'Custom title',
    'Custom message'
  );

  assert.equal(unknown.category, 'unknown');
  assert.equal(unknown.label, 'Notification');
  assert.equal(unknown.title, 'Notification');
  assert.equal(custom.title, 'Custom title');
  assert.equal(custom.message, 'Custom message');
  assert.ok(!('metadata' in custom));
});

test('navigation respects perspective and uses only registered routes', () => {
  const project = appEvent();
  const noWorkspace = appEvent({
    metadata: { projectId: 'project-1' },
  });
  const agreement = appEvent({
    resourceType: 'AGREEMENT',
    resourceId: 'agreement-1',
  });
  const milestone = appEvent({
    resourceType: 'MILESTONE',
    resourceId: 'milestone-1',
  });
  const dispute = appEvent({
    resourceType: 'DISPUTE',
    resourceId: 'dispute-1',
    metadata: { projectId: 'project-1' },
  });
  const workspace = appEvent({
    resourceType: 'WORKSPACE',
    resourceId: 'workspace-1',
    metadata: {},
  });

  assert.equal(
    getEventDestination(project, 'client'),
    '/workspaces/workspace-1/projects/project-1'
  );
  assert.equal(
    getEventDestination(project, 'professional'),
    '/dashboard/professional/projects/project-1'
  );
  assert.equal(getEventDestination(noWorkspace, 'client'), null);
  assert.equal(
    getEventDestination(noWorkspace, 'professional'),
    '/dashboard/professional/projects/project-1'
  );
  assert.equal(
    getEventDestination(agreement, 'client'),
    '/workspaces/workspace-1/projects/project-1/agreement'
  );
  assert.equal(
    getEventDestination(agreement, 'professional'),
    '/dashboard/professional/projects/project-1/agreement'
  );
  assert.equal(
    getEventDestination(milestone, 'client'),
    '/workspaces/workspace-1/projects/project-1/execution'
  );
  assert.equal(
    getEventDestination(dispute, 'professional'),
    '/dashboard/professional/projects/project-1/activity'
  );
  assert.equal(getEventDestination(dispute, 'client'), null);
  assert.equal(getEventDestination(workspace, 'client'), '/workspaces/workspace-1');
  assert.equal(
    getEventDestination(appEvent({ resourceType: 'UNKNOWN' as AppEvent['resourceType'] }), 'client'),
    null
  );
  assert.equal(getActivitiesRoute('client'), '/dashboard/client/activity');
  assert.equal(
    getActivitiesRoute('professional'),
    '/dashboard/professional/activities'
  );
});

test('formats unread counts and guards invalid timestamps', () => {
  assert.equal(formatUnreadCount(0), null);
  assert.equal(formatUnreadCount(-3), null);
  assert.equal(formatUnreadCount(1), '1');
  assert.equal(formatUnreadCount(99), '99');
  assert.equal(formatUnreadCount(100), '99+');
  assert.equal(formatUnreadCount(250), '99+');
  assert.equal(formatEventTimestamp('not-a-date'), '');
  assert.ok(
    formatEventTimestamp(new Date(Date.now() - 60_000).toISOString()).endsWith(
      'ago'
    )
  );
});

test('dedupes and stably orders visible events', () => {
  const older = appEvent({
    id: 'event-1',
    createdAt: '2026-01-01T00:00:00.000Z',
  });
  const newer = appEvent({
    id: 'event-2',
    createdAt: '2026-02-01T00:00:00.000Z',
  });
  const events = [older, { ...older }, newer];

  assert.deepEqual(
    dedupeEvents(events).map((event) => event.id),
    ['event-1', 'event-2']
  );
  assert.deepEqual(
    selectVisibleEvents([
      {
        data: events,
        pagination: { nextCursor: null, hasMore: false },
      },
    ]).map((event) => event.id),
    ['event-2', 'event-1']
  );
});

test('maps read-state mutations onto cached event pages', () => {
  const readAt = '2026-11-28T00:00:00.000Z';
  const pageData = {
    pages: [
      {
        data: [
          appEvent({ id: 'event-1', readAt: null }),
          appEvent({ id: 'event-2', readAt: null }),
        ],
        pagination: { nextCursor: null, hasMore: false },
      },
    ],
    pageParams: [null],
  };

  const oneRead = patchEventReadInPages(pageData, 'event-1', readAt);
  const allRead = patchAllEventsReadInPages(pageData, readAt);

  assert.equal(oneRead?.pages[0].data[0].readAt, readAt);
  assert.equal(oneRead?.pages[0].data[1].readAt, null);
  assert.equal(allRead?.pages[0].data[0].readAt, readAt);
  assert.equal(allRead?.pages[0].data[1].readAt, readAt);
  assert.equal(unreadCountAfterRead(3, true), 2);
  assert.equal(unreadCountAfterRead(3, false), 3);
  assert.equal(unreadCountAfterRead(0, true), 0);
});

test('uses real backend socket names and avoids dead subscriptions', () => {
  assert.equal(
    SOCKET_EVENTS.EVENT_NOTIFICATION_CREATED,
    'event:notification:created'
  );
  assert.equal(SOCKET_EVENTS.EVENT_NOTIFICATION_READ, 'event:notification:read');

  const dashboard = source('features/dashboard/hooks/useDashboardRealtime.ts');
  const agreement = source('features/agreement/hooks/useAgreementRealtime.ts');
  const socketManager = source('core/realtime/socket-manager.ts');

  assert.equal(dashboard.includes('SOCKET_EVENTS.SUBMISSION_CREATED'), false);
  assert.ok(
    agreement.includes('SOCKET_EVENTS.EVENT_NOTIFICATION_CREATED')
  );
  assert.ok(agreement.includes("notification.type === 'AGREEMENT_CREATED'"));
  assert.ok(agreement.includes("notification.type === 'AGREEMENT_UPDATED'"));
  assert.ok(socketManager.includes('payload?.event?.id'));
  assert.equal(socketManager.includes('listener(this.status)'), false);

  const values = Object.values(SOCKET_EVENTS);
  assert.ok(!values.includes('PROJECT_ACTIVATED'));
  assert.ok(!values.includes('PROJECT_COMPLETED'));
  assert.ok(!values.includes('NOTIFICATION_RECEIVED'));
});
