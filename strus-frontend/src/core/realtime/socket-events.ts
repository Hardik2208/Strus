export const SOCKET_EVENTS = {
  // Workspace invitations
  INVITATION_CREATED: "workspace.invitation.created",
  INVITATION_CANCELLED: "workspace.invitation.cancelled",
  INVITATION_ACCEPTED: "workspace.invitation.accepted",
  INVITATION_DECLINED: "workspace.invitation.declined",

  // Workspace membership
  MEMBER_JOINED: "workspace.member.joined",
  MEMBER_REMOVED: "workspace.member.removed",
  MEMBER_ROLE_UPDATED: "workspace.member.role.updated",
  OWNERSHIP_TRANSFERRED: "workspace.owner.transferred",
  WORKSPACE_UPDATED: "workspace.updated",
  WORKSPACE_DELETED: "workspace.deleted",
  MEMBER_LEFT: "workspace.member.left",

  // Agreement
  AGREEMENT_CREATED: "agreement:created",
  AGREEMENT_UPDATED: "agreement:updated",
  AGREEMENT_INVITATION_CREATED: "agreement:invitation:created",
  AGREEMENT_INVITATION_ACCEPTED: "agreement:invitation:accepted",
  AGREEMENT_INVITATION_DECLINED: "agreement:invitation:declined",
  AGREEMENT_INVITATION_WITHDRAWN: "agreement:invitation:withdrawn",
  AGREEMENT_PARTICIPANT_REMOVED: "agreement:participant:removed",

  // Execution
  SUBMISSION_CREATED: "execution:submission:created",
  SUBMISSION_APPROVED: "execution:submission:approved",
  SUBMISSION_REVISION_REQUESTED: "execution:submission:revision-requested",
  PENDING_REVIEWS_UPDATED: "execution:pending-reviews:updated",

  // Event notifications
  EVENT_NOTIFICATION_CREATED: "event:notification:created",
  EVENT_NOTIFICATION_READ: "event:notification:read",

  // Negotiation
  NEGOTIATION_ACTION_REQUEST_CREATED: "negotiation:action-request:created",
  NEGOTIATION_ACCEPTED: "negotiation:accepted",
  NEGOTIATION_DECLINED: "negotiation:declined",
  NEGOTIATION_EXPIRED: "negotiation:expired",

  // Communication
  MESSAGE_SENT: "communication:message:sent",
  MESSAGE_UPDATED: "communication:message:updated",
  MESSAGE_DELETED: "communication:message:deleted",
  MESSAGE_READ: "communication:message:read",
  CONVERSATION_JOINED: "communication:conversation:joined",
  CONVERSATION_LEFT: "communication:conversation:left",
} as const;

export type SocketEventType =
  (typeof SOCKET_EVENTS)[keyof typeof SOCKET_EVENTS];
