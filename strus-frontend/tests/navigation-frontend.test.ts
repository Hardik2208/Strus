import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { getActivitiesRoute } from '../src/features/events/utils/eventNavigation';
import { navigationConfig } from '../src/features/navigation/navigation.config';
import {
  getNavigation,
  isRouteActive,
} from '../src/features/navigation/navigation.utils';

function source(relativePath: string): string {
  return readFileSync(new URL(relativePath, import.meta.url), 'utf8');
}

test('client Recent Activity uses the canonical registered activity route', () => {
  const clientItems = getNavigation('client');
  const activities = clientItems.find((item) => item.id === 'activities');
  const settings = clientItems.find((item) => item.id === 'settings');

  assert.ok(activities);
  assert.equal(activities.label, 'Recent Activity');
  assert.equal(activities.section, 'WORKSPACE');
  assert.equal(activities.route, '/dashboard/client/activity');
  assert.equal(activities.route, getActivitiesRoute('client'));

  assert.ok(settings);
  assert.equal(settings.label, 'Settings');
  assert.equal(settings.route, '/dashboard/client/settings');
  assert.equal(settings.section, 'ACCOUNT');
});

test('professional Recent Activity navigation remains unchanged', () => {
  const professionalItems = getNavigation('professional');
  const activities = professionalItems.find((item) => item.id === 'activities');
  const settings = professionalItems.find((item) => item.id === 'settings');

  assert.ok(activities);
  assert.equal(activities.route, '/dashboard/professional/activities');
  assert.equal(activities.route, getActivitiesRoute('professional'));

  assert.ok(settings);
  assert.equal(settings.route, '/dashboard/professional/settings');
});

test('active sidebar state is scoped to the matching client item', () => {
  const clientItems = getNavigation('client');
  const dashboard = clientItems.find((item) => item.id === 'dashboard');
  const activities = clientItems.find((item) => item.id === 'activities');
  const settings = clientItems.find((item) => item.id === 'settings');

  assert.ok(dashboard);
  assert.ok(activities);
  assert.ok(settings);

  assert.equal(isRouteActive('/dashboard/client/activity', activities.route), true);
  assert.equal(isRouteActive('/dashboard/client/activity', dashboard.route), false);
  assert.equal(isRouteActive('/dashboard/client/activity', settings.route), false);

  assert.equal(isRouteActive('/dashboard/client/settings', settings.route), true);
  assert.equal(isRouteActive('/dashboard/client/settings', activities.route), false);
  assert.equal(isRouteActive('/dashboard/client/settings', dashboard.route), false);

  assert.equal(isRouteActive('/dashboard/client', dashboard.route), true);
  assert.equal(isRouteActive('/dashboard/client', activities.route), false);
});

test('App registers canonical activity routes without the stale client plural route', () => {
  const app = source('../src/App.tsx');

  assert.match(app, /path="\/dashboard\/client\/activity"/);
  assert.match(app, /path="\/dashboard\/professional\/activities"/);
  assert.ok(!app.includes('path="/dashboard/client/activities"'));

  const layoutStart = app.indexOf('<Route element={<DashboardLayout />}>');
  const clientActivity = app.indexOf('path="/dashboard/client/activity"');
  const clientSettingsMarker = app.indexOf('{/* Client Settings */}');

  assert.ok(layoutStart >= 0);
  assert.ok(clientActivity > layoutStart);
  assert.ok(clientActivity < clientSettingsMarker);
});

test('client navigation config does not drift from the events route helper', () => {
  assert.equal(
    navigationConfig.client.find((item) => item.id === 'activities')?.route,
    getActivitiesRoute('client')
  );
  assert.equal(
    navigationConfig.professional.find((item) => item.id === 'activities')?.route,
    getActivitiesRoute('professional')
  );
});

test('client dashboard still reads activities through the events API layer', () => {
  const dashboard = source('../src/features/dashboard/pages/ClientDashboardPage.tsx');
  const service = source('../src/features/events/services/event.service.ts');

  assert.ok(dashboard.includes('useEventList('));
  assert.ok(dashboard.includes('perspective="client"'));
  assert.match(service, /\/events\/dashboard\/\$\{perspective\}/);
  assert.ok(!dashboard.includes('mockActivities'));
});
