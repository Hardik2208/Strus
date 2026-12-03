import type { AppEvent, DashboardPerspective } from '../types/event.types';

type ProjectTab = 'agreement' | 'execution' | 'activity';

function metadataString(
  metadata: Record<string, unknown>,
  key: string
): string | null {
  const value = metadata[key];
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function projectBaseRoute(
  perspective: DashboardPerspective,
  projectId: string | null,
  workspaceId: string | null
): string | null {
  if (!projectId) return null;

  if (perspective === 'professional') {
    return `/dashboard/professional/projects/${projectId}`;
  }

  // Client project pages are nested under a workspace. Without a workspace id
  // there is no valid route, so the event stays informational.
  return workspaceId ? `/workspaces/${workspaceId}/projects/${projectId}` : null;
}

function projectTabRoute(
  perspective: DashboardPerspective,
  projectId: string | null,
  workspaceId: string | null,
  tab: ProjectTab
): string | null {
  const base = projectBaseRoute(perspective, projectId, workspaceId);
  return base ? `${base}/${tab}` : null;
}

export function getActivitiesRoute(perspective: DashboardPerspective): string {
  return perspective === 'professional'
    ? '/dashboard/professional/activities'
    : '/dashboard/client/activity';
}

/**
 * Resolves an event to a route that exists in App.tsx. `null` means the event
 * is informational; callers must not navigate to an invented route.
 */
export function getEventDestination(
  event: AppEvent,
  perspective: DashboardPerspective
): string | null {
  if (!event.resourceId) return null;

  const workspaceId = metadataString(event.metadata ?? {}, 'workspaceId');
  const projectId = metadataString(event.metadata ?? {}, 'projectId');
  const resourceType = String(event.resourceType).toUpperCase();

  switch (resourceType) {
    case 'WORKSPACE':
      return `/workspaces/${event.resourceId}`;

    case 'PROJECT':
      return projectBaseRoute(perspective, event.resourceId, workspaceId);

    case 'AGREEMENT':
      return projectTabRoute(perspective, projectId, workspaceId, 'agreement');

    case 'MILESTONE':
    case 'SUBMISSION':
      return projectTabRoute(perspective, projectId, workspaceId, 'execution');

    case 'NEGOTIATION':
    case 'DISPUTE':
    case 'ACTION_REQUEST':
      return projectTabRoute(perspective, projectId, workspaceId, 'activity');

    default:
      return null;
  }
}
