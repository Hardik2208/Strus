import {
  EventType,
  UserStatus,
} from "../../../generated/prisma/enums.js";

import {
  prisma,
} from "../../../core/database/prisma.js";

import type {
  CreateEventDto,
} from "../dtos/create-event.dto.js";

import {
  EventEmailService,
} from "./event-email.service.js";

import {
  hasEmailTemplate,
} from "../utils/event-delivery.js";

type EmailRecipient = {
  email: string;
  firstName: string;
};

type EmailContext = {
  projectTitle: string;
  milestoneTitle: string;
  workspaceName: string;
};

function readMetadataString(
  metadata: unknown,
  key: string
): string | null {
  if (
    metadata === null ||
    typeof metadata !== "object" ||
    Array.isArray(metadata)
  ) {
    return null;
  }

  const value = (
    metadata as Record<string, unknown>
  )[key];

  return typeof value === "string" && value.trim()
    ? value
    : null;
}

function readMetadataNumber(
  metadata: unknown,
  key: string
): number | null {
  if (
    metadata === null ||
    typeof metadata !== "object" ||
    Array.isArray(metadata)
  ) {
    return null;
  }

  const value = (
    metadata as Record<string, unknown>
  )[key];

  return typeof value === "number" &&
    Number.isFinite(value)
    ? value
    : null;
}

/** All values interpolated into HTML templates are escaped before use. */
function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

export class EventEmailDispatcher {
  /**
   * ==================================================
   * Dispatch Email
   * ==================================================
   */
  static async dispatch(
    dto: CreateEventDto,
    eventId: string
  ): Promise<void> {
    if (!this.hasEmailTemplate(dto.type)) {
      return;
    }

    const recipients =
      await this.resolveRecipients(dto.recipientIds);

    if (recipients.length === 0) {
      return;
    }

    const context =
      await this.resolveContext(dto);

    await Promise.all(
      recipients.map((recipient) =>
        this.sendOne(
          dto,
          recipient,
          context,
          eventId
        )
      )
    );
  }

  /**
   * Sends one durable delivery-row attempt. Recipients without an eligible
   * account are treated as a completed no-op rather than a retryable failure.
   */
  static async dispatchToRecipient(
    dto: CreateEventDto,
    eventId: string,
    recipientId: string
  ): Promise<void> {
    if (!this.hasEmailTemplate(dto.type)) {
      return;
    }

    const recipients =
      await this.resolveRecipients([recipientId]);

    if (recipients.length === 0) {
      return;
    }

    const recipient = recipients[0];

    if (!recipient) {
      return;
    }

    const context =
      await this.resolveContext(dto);

    await this.sendOne(
      dto,
      recipient,
      context,
      eventId
    );
  }

  private static hasEmailTemplate(
    type: EventType
  ): boolean {
    return hasEmailTemplate(type);
  }

  private static async resolveRecipients(
    recipientIds: string[]
  ): Promise<EmailRecipient[]> {
    const users = await prisma.user.findMany({
      where: {
        id: {
          in: recipientIds,
        },
        deletedAt: null,
        status: UserStatus.ACTIVE,
      },
      select: {
        email: true,
        profile: {
          select: {
            firstName: true,
          },
        },
      },
    });

    return users
      .filter((user) => Boolean(user.email))
      .map((user) => ({
        email: user.email,
        firstName:
          user.profile?.firstName?.trim() || "there",
      }));
  }

  private static async resolveContext(
    dto: CreateEventDto
  ): Promise<EmailContext> {
    const metadataProjectTitle =
      readMetadataString(dto.metadata, "projectTitle");

    const milestoneOrder = readMetadataNumber(
      dto.metadata,
      "milestoneOrder"
    );

    const metadataMilestoneTitle = readMetadataString(
      dto.metadata,
      "milestoneTitle"
    );

    const projectId = readMetadataString(
      dto.metadata,
      "projectId"
    );

    let workspaceName = "";
    let projectTitle = metadataProjectTitle;

    if (projectId) {
      const project =
        await prisma.project.findUnique({
          where: {
            id: projectId,
          },
          select: {
            title: true,
            workspace: {
              select: {
                name: true,
              },
            },
          },
        });

      projectTitle =
        projectTitle ?? project?.title ?? null;
      workspaceName = project?.workspace.name ?? "";
    }

    return {
      projectTitle:
        projectTitle ?? "your project",
      milestoneTitle:
        metadataMilestoneTitle ??
        (milestoneOrder !== null
          ? `Milestone ${milestoneOrder}`
          : "the milestone"),
      workspaceName:
        workspaceName || "your workspace",
    };
  }

  private static async sendOne(
    dto: CreateEventDto,
    recipient: EmailRecipient,
    context: EmailContext,
    eventId: string
  ): Promise<void> {
    const email = recipient.email;
    const firstName = escapeHtml(
      recipient.firstName
    );
    const projectTitle = escapeHtml(
      context.projectTitle
    );
    const milestoneTitle = escapeHtml(
      context.milestoneTitle
    );
    const workspaceName = escapeHtml(
      context.workspaceName
    );

    switch (dto.type) {
      case EventType.PROJECT_ACTIVATED:
        return EventEmailService.sendProjectActivatedEmail(
          email,
          firstName,
          projectTitle,
          workspaceName
        );

      case EventType.SUBMISSION_UNDER_REVIEW:
        return EventEmailService.sendSubmissionUnderReviewEmail(
          email,
          firstName,
          projectTitle,
          milestoneTitle
        );

      case EventType.PROJECT_COMPLETED:
        return EventEmailService.sendProjectCompletedEmail(
          email,
          firstName,
          projectTitle
        );

      case EventType.NEGOTIATION_CREATED:
        return EventEmailService.sendNegotiationCreatedEmail(
          email,
          firstName,
          projectTitle,
          milestoneTitle
        );

      case EventType.NEGOTIATION_ACCEPTED:
        return EventEmailService.sendNegotiationAcceptedEmail(
          email,
          firstName,
          projectTitle,
          milestoneTitle
        );

      case EventType.NEGOTIATION_DECLINED:
        return EventEmailService.sendNegotiationDeclinedEmail(
          email,
          firstName,
          projectTitle,
          milestoneTitle
        );

      case EventType.NEGOTIATION_EXPIRED:
        return EventEmailService.sendNegotiationExpiredEmail(
          email,
          firstName,
          projectTitle,
          milestoneTitle
        );

      case EventType.DISPUTE_CREATED:
        return EventEmailService.sendDisputeCreatedEmail(
          email,
          firstName,
          projectTitle,
          milestoneTitle
        );

      case EventType.DISPUTE_RESOLUTION_PROPOSED:
        return EventEmailService.sendDisputeResolutionProposedEmail(
          email,
          firstName,
          projectTitle,
          milestoneTitle
        );

      case EventType.DISPUTE_RESOLVED:
        return EventEmailService.sendDisputeResolvedEmail(
          email,
          firstName,
          projectTitle,
          milestoneTitle
        );

      case EventType.DISPUTE_CLOSED:
        return EventEmailService.sendDisputeClosedEmail(
          email,
          firstName,
          projectTitle,
          milestoneTitle
        );

      default:
        // Keep the event id in scope for future per-event delivery logging.
        void eventId;
        return;
    }
  }
}
