import type {
  DashboardActivitiesNextCursor,
  DashboardActivityResponse,
  EventCreatedByResponse,
  EventResponse,
} from "../interfaces/event.interface.js";

import type {
  DashboardActivityRecord,
} from "../repositories/event.repository.js";

type DashboardActivity = DashboardActivityRecord;

export class EventMapper {
  // ==================================================
  // Creator
  // ==================================================

  static toCreatedByResponse(
    createdBy: DashboardActivity["event"]["createdBy"]
  ): EventCreatedByResponse {
    const profile = createdBy.profile;

    return {
      id: createdBy.id,

      username:
        profile?.username ?? null,

      firstName:
        profile?.firstName ?? "",

      lastName:
        profile?.lastName ?? "",

      // Never expose the permanent Cloudinary URL.
      avatarUrl: null,
    };
  }

  // ==================================================
  // Event
  // ==================================================

  static toResponse(
    activity: DashboardActivity
  ): EventResponse {
    return {
      id: activity.event.id,

      type:
        activity.event.type,

      audience:
        activity.event.audience,

      resourceType:
        activity.event.resourceType,

      resourceId:
        activity.event.resourceId,

      title:
        activity.event.title,

      description:
        activity.event.description,

      metadata:
        activity.event.metadata,

      createdAt:
        activity.event.createdAt,

      readAt:
        activity.readAt ?? null,

      createdBy:
        this.toCreatedByResponse(
          activity.event.createdBy
        ),
    };
  }

  // ==================================================
  // Event List
  // ==================================================

  static toResponseList(
    activities: DashboardActivity[]
  ): EventResponse[] {
    return activities.map((activity) =>
      this.toResponse(activity)
    );
  }

  // ==================================================
  // Dashboard Response
  // ==================================================

  static toDashboardResponse(
    activities: DashboardActivity[],
    hasMore: boolean,
    nextCursor: DashboardActivitiesNextCursor | null
  ): DashboardActivityResponse {
    return {
      activities:
        this.toResponseList(
          activities
        ),

      hasMore,

      nextCursor,
    };
  }
}