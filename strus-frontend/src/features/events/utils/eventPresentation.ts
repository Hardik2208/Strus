import {
  Bell,
  Building2,
  CheckCircle,
  Clock,
  Crown,
  FileEdit,
  FileSignature,
  FileText,
  Gavel,
  Inbox,
  LogOut,
  MessageSquare,
  Paperclip,
  Send,
  UserMinus,
  UserPlus,
  XCircle,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import { EVENT_TYPES } from '../types/event.types';
import type { EventType } from '../types/event.types';

export type EventCategory =
  | 'workspace'
  | 'agreement'
  | 'project'
  | 'execution'
  | 'negotiation'
  | 'dispute'
  | 'action-request'
  | 'unknown';

interface PresentationSpec {
  icon: LucideIcon;
  color: string;
  bgColor: string;
  category: EventCategory;
  label: string;
  description: string;
}

export interface EventPresentation extends PresentationSpec {
  title: string;
  message: string;
}

const PRIMARY = 'var(--color-primary)';
const PRIMARY_LIGHT = 'var(--color-primary-light)';
const SUCCESS = 'var(--color-success)';
const SUCCESS_LIGHT = 'var(--color-success-light)';
const WARNING = 'var(--color-warning)';
const WARNING_LIGHT = 'var(--color-warning-light)';
const INFO = 'var(--color-info)';
const INFO_LIGHT = 'var(--color-info-light)';
const ERROR = 'var(--color-error)';
const ERROR_LIGHT = 'var(--color-error-light)';

/** Complete presentation table for every Prisma `EventType`. */
export const EVENT_PRESENTATIONS: Record<EventType, PresentationSpec> = {
  // Workspace
  [EVENT_TYPES.WORKSPACE_CREATED]: {
    icon: Building2,
    color: PRIMARY,
    bgColor: PRIMARY_LIGHT,
    category: 'workspace',
    label: 'Workspace created',
    description: 'A workspace was created.',
  },
  [EVENT_TYPES.WORKSPACE_DELETED]: {
    icon: XCircle,
    color: ERROR,
    bgColor: ERROR_LIGHT,
    category: 'workspace',
    label: 'Workspace deleted',
    description: 'A workspace was deleted.',
  },
  [EVENT_TYPES.WORKSPACE_MEMBER_JOINED]: {
    icon: UserPlus,
    color: SUCCESS,
    bgColor: SUCCESS_LIGHT,
    category: 'workspace',
    label: 'Member joined',
    description: 'A new member joined a workspace.',
  },
  [EVENT_TYPES.WORKSPACE_MEMBER_REMOVED]: {
    icon: UserMinus,
    color: ERROR,
    bgColor: ERROR_LIGHT,
    category: 'workspace',
    label: 'Member removed',
    description: 'A member was removed from a workspace.',
  },
  [EVENT_TYPES.WORKSPACE_OWNERSHIP_TRANSFERRED]: {
    icon: Crown,
    color: WARNING,
    bgColor: WARNING_LIGHT,
    category: 'workspace',
    label: 'Ownership transferred',
    description: 'Workspace ownership was transferred.',
  },
  [EVENT_TYPES.WORKSPACE_MEMBER_LEFT]: {
    icon: LogOut,
    color: WARNING,
    bgColor: WARNING_LIGHT,
    category: 'workspace',
    label: 'Member left',
    description: 'A member left a workspace.',
  },

  // Agreement
  [EVENT_TYPES.AGREEMENT_SENT]: {
    icon: Send,
    color: PRIMARY,
    bgColor: PRIMARY_LIGHT,
    category: 'agreement',
    label: 'Agreement sent',
    description: 'An agreement was sent for review.',
  },
  [EVENT_TYPES.AGREEMENT_SIGNED]: {
    icon: CheckCircle,
    color: SUCCESS,
    bgColor: SUCCESS_LIGHT,
    category: 'agreement',
    label: 'Agreement signed',
    description: 'An agreement was signed.',
  },
  [EVENT_TYPES.AGREEMENT_REJECTED]: {
    icon: XCircle,
    color: ERROR,
    bgColor: ERROR_LIGHT,
    category: 'agreement',
    label: 'Agreement rejected',
    description: 'An agreement was rejected.',
  },
  [EVENT_TYPES.AGREEMENT_CREATED]: {
    icon: FileSignature,
    color: PRIMARY,
    bgColor: PRIMARY_LIGHT,
    category: 'agreement',
    label: 'Agreement created',
    description: 'A new agreement was created.',
  },
  [EVENT_TYPES.AGREEMENT_UPDATED]: {
    icon: FileEdit,
    color: WARNING,
    bgColor: WARNING_LIGHT,
    category: 'agreement',
    label: 'Agreement updated',
    description: 'An agreement was updated.',
  },
  [EVENT_TYPES.AGREEMENT_PROFESSIONAL_INVITED]: {
    icon: Send,
    color: PRIMARY,
    bgColor: PRIMARY_LIGHT,
    category: 'agreement',
    label: 'Professional invited',
    description: 'A professional was invited to an agreement.',
  },
  [EVENT_TYPES.AGREEMENT_INVITATION_ACCEPTED]: {
    icon: CheckCircle,
    color: SUCCESS,
    bgColor: SUCCESS_LIGHT,
    category: 'agreement',
    label: 'Invitation accepted',
    description: 'An agreement invitation was accepted.',
  },
  [EVENT_TYPES.AGREEMENT_INVITATION_DECLINED]: {
    icon: XCircle,
    color: ERROR,
    bgColor: ERROR_LIGHT,
    category: 'agreement',
    label: 'Invitation declined',
    description: 'An agreement invitation was declined.',
  },
  [EVENT_TYPES.AGREEMENT_INVITATION_WITHDRAWN]: {
    icon: XCircle,
    color: WARNING,
    bgColor: WARNING_LIGHT,
    category: 'agreement',
    label: 'Invitation withdrawn',
    description: 'An agreement invitation was withdrawn.',
  },
  [EVENT_TYPES.AGREEMENT_PROFESSIONAL_REMOVED]: {
    icon: UserMinus,
    color: ERROR,
    bgColor: ERROR_LIGHT,
    category: 'agreement',
    label: 'Professional removed',
    description: 'A professional was removed from an agreement.',
  },

  // Project
  [EVENT_TYPES.PROJECT_CREATED]: {
    icon: FileText,
    color: PRIMARY,
    bgColor: PRIMARY_LIGHT,
    category: 'project',
    label: 'Project created',
    description: 'A new project was created.',
  },
  [EVENT_TYPES.PROJECT_UPDATED]: {
    icon: FileEdit,
    color: WARNING,
    bgColor: WARNING_LIGHT,
    category: 'project',
    label: 'Project updated',
    description: 'A project was updated.',
  },
  [EVENT_TYPES.PROJECT_ACTIVATED]: {
    icon: CheckCircle,
    color: SUCCESS,
    bgColor: SUCCESS_LIGHT,
    category: 'project',
    label: 'Project activated',
    description: 'A project is now active.',
  },
  [EVENT_TYPES.PROJECT_COMPLETED]: {
    icon: CheckCircle,
    color: SUCCESS,
    bgColor: SUCCESS_LIGHT,
    category: 'project',
    label: 'Project completed',
    description: 'A project was completed.',
  },
  [EVENT_TYPES.PROJECT_DELETED]: {
    icon: XCircle,
    color: ERROR,
    bgColor: ERROR_LIGHT,
    category: 'project',
    label: 'Project deleted',
    description: 'A project was deleted.',
  },
  [EVENT_TYPES.PROJECT_WORKSPACE_TRANSFERRED]: {
    icon: Building2,
    color: WARNING,
    bgColor: WARNING_LIGHT,
    category: 'project',
    label: 'Project transferred',
    description: 'A project was moved to another workspace.',
  },
  [EVENT_TYPES.PROJECT_CANCELLED]: {
    icon: XCircle,
    color: ERROR,
    bgColor: ERROR_LIGHT,
    category: 'project',
    label: 'Project cancelled',
    description: 'A project was cancelled.',
  },

  // Execution
  [EVENT_TYPES.EXECUTION_PLAN_CREATED]: {
    icon: FileText,
    color: PRIMARY,
    bgColor: PRIMARY_LIGHT,
    category: 'execution',
    label: 'Execution plan created',
    description: 'An execution plan was created.',
  },
  [EVENT_TYPES.EXECUTION_PLAN_UPDATED]: {
    icon: FileEdit,
    color: WARNING,
    bgColor: WARNING_LIGHT,
    category: 'execution',
    label: 'Execution plan updated',
    description: 'An execution plan was updated.',
  },
  [EVENT_TYPES.MILESTONE_STARTED]: {
    icon: Clock,
    color: INFO,
    bgColor: INFO_LIGHT,
    category: 'execution',
    label: 'Milestone started',
    description: 'A milestone is now in progress.',
  },
  [EVENT_TYPES.SUBMISSION_UNDER_REVIEW]: {
    icon: FileText,
    color: INFO,
    bgColor: INFO_LIGHT,
    category: 'execution',
    label: 'Submission under review',
    description: 'A submission is awaiting review.',
  },
  [EVENT_TYPES.REVISION_REQUESTED]: {
    icon: FileEdit,
    color: WARNING,
    bgColor: WARNING_LIGHT,
    category: 'execution',
    label: 'Revision requested',
    description: 'A revision was requested.',
  },
  [EVENT_TYPES.EXTENSION_GRANTED]: {
    icon: CheckCircle,
    color: SUCCESS,
    bgColor: SUCCESS_LIGHT,
    category: 'execution',
    label: 'Extension granted',
    description: 'A deadline extension was granted.',
  },
  [EVENT_TYPES.MILESTONE_COMPLETED]: {
    icon: CheckCircle,
    color: SUCCESS,
    bgColor: SUCCESS_LIGHT,
    category: 'execution',
    label: 'Milestone completed',
    description: 'A milestone was completed.',
  },
  [EVENT_TYPES.PROJECT_ASSET_SHARED]: {
    icon: Paperclip,
    color: PRIMARY,
    bgColor: PRIMARY_LIGHT,
    category: 'execution',
    label: 'Asset shared',
    description: 'A new project asset was shared.',
  },

  // Negotiation
  [EVENT_TYPES.NEGOTIATION_CREATED]: {
    icon: MessageSquare,
    color: PRIMARY,
    bgColor: PRIMARY_LIGHT,
    category: 'negotiation',
    label: 'Negotiation created',
    description: 'A new negotiation was opened.',
  },
  [EVENT_TYPES.NEGOTIATION_ACCEPTED]: {
    icon: CheckCircle,
    color: SUCCESS,
    bgColor: SUCCESS_LIGHT,
    category: 'negotiation',
    label: 'Negotiation accepted',
    description: 'A negotiation was accepted.',
  },
  [EVENT_TYPES.NEGOTIATION_DECLINED]: {
    icon: XCircle,
    color: ERROR,
    bgColor: ERROR_LIGHT,
    category: 'negotiation',
    label: 'Negotiation declined',
    description: 'A negotiation was declined.',
  },
  [EVENT_TYPES.NEGOTIATION_EXPIRED]: {
    icon: Clock,
    color: WARNING,
    bgColor: WARNING_LIGHT,
    category: 'negotiation',
    label: 'Negotiation expired',
    description: 'A negotiation expired.',
  },

  // Dispute
  [EVENT_TYPES.DISPUTE_CREATED]: {
    icon: Gavel,
    color: ERROR,
    bgColor: ERROR_LIGHT,
    category: 'dispute',
    label: 'Dispute opened',
    description: 'A dispute was opened.',
  },
  [EVENT_TYPES.DISPUTE_RESOLUTION_PROPOSED]: {
    icon: MessageSquare,
    color: WARNING,
    bgColor: WARNING_LIGHT,
    category: 'dispute',
    label: 'Resolution proposed',
    description: 'A dispute resolution was proposed.',
  },
  [EVENT_TYPES.DISPUTE_RESOLVED]: {
    icon: CheckCircle,
    color: SUCCESS,
    bgColor: SUCCESS_LIGHT,
    category: 'dispute',
    label: 'Dispute resolved',
    description: 'A dispute was resolved.',
  },
  [EVENT_TYPES.DISPUTE_CLOSED]: {
    icon: CheckCircle,
    color: INFO,
    bgColor: INFO_LIGHT,
    category: 'dispute',
    label: 'Dispute closed',
    description: 'A dispute was closed.',
  },

  // Action request
  [EVENT_TYPES.ACTION_REQUEST_CREATED]: {
    icon: Inbox,
    color: WARNING,
    bgColor: WARNING_LIGHT,
    category: 'action-request',
    label: 'Action requested',
    description: 'Your action is required.',
  },
  [EVENT_TYPES.ACTION_REQUEST_RESPONDED]: {
    icon: CheckCircle,
    color: SUCCESS,
    bgColor: SUCCESS_LIGHT,
    category: 'action-request',
    label: 'Action completed',
    description: 'An action request was answered.',
  },
  [EVENT_TYPES.ACTION_REQUEST_EXPIRED]: {
    icon: XCircle,
    color: ERROR,
    bgColor: ERROR_LIGHT,
    category: 'action-request',
    label: 'Action expired',
    description: 'An action request expired.',
  },
};

const UNKNOWN_PRESENTATION: PresentationSpec = {
  icon: Bell,
  color: 'var(--color-text-secondary)',
  bgColor: 'var(--color-surface-hover)',
  category: 'unknown',
  label: 'Notification',
  description: 'You have a new update.',
};

/**
 * Presentation for an event type. Optional fallbacks let rows use backend
 * title/description when available without ever rendering raw metadata.
 */
export function getEventPresentation(
  type: string,
  fallbackTitle?: string,
  fallbackMessage?: string
): EventPresentation {
  const spec = EVENT_PRESENTATIONS[type as EventType] ?? UNKNOWN_PRESENTATION;

  return {
    ...spec,
    title: fallbackTitle?.trim() || spec.label,
    message: fallbackMessage?.trim() || spec.description,
  };
}
