import { apiClient } from "../../../lib/api/api-client";
import type { ApiSuccess } from "../../../lib/api/api-error";

import { eventService } from "../../events/services/event.service";
import type { EventCursor } from "../../events/types/event.types";

import type {
  ClientDashboardOverview,
  RequiresAttentionItem,
  ProfessionalDashboardOverview,
  ActiveProject,
  QuickAction,
} from "../types/dashboard.types";

export const dashboardService = {
  // CLIENT DASHBOARD

  getClientOverview() {
    return apiClient.get<unknown, ApiSuccess<ClientDashboardOverview>>(
      "/dashboard/client/client-dashboard/overview"
    );
  },

  getClientAttention() {
    return apiClient.get<unknown, ApiSuccess<RequiresAttentionItem[]>>(
      "/dashboard/client/client-dashboard/requires-attention"
    );
  },

  // PROFESSIONAL DASHBOARD

  getProfessionalOverview() {
    return apiClient.get<unknown, ApiSuccess<ProfessionalDashboardOverview>>(
      "/dashboard/professional/overview"
    );
  },

  getProfessionalActiveProjects() {
    return apiClient.get<unknown, ApiSuccess<ActiveProject[]>>(
      "/dashboard/professional/active-projects"
    );
  },

  getProfessionalQuickActions() {
    return apiClient.get<unknown, ApiSuccess<QuickAction[]>>(
      "/dashboard/professional/quick-actions"
    );
  },

  // EVENTS MODULE INTEGRATION
  // These are events endpoints, centralized in the events service.

  getClientActivities(limit = 5, cursor?: EventCursor | null) {
    return eventService.getEvents("client", cursor, limit);
  },

  getProfessionalActivities(limit = 5, cursor?: EventCursor | null) {
    return eventService.getEvents("professional", cursor, limit);
  },
};
