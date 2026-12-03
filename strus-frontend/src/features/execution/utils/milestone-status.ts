import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  PlayCircle,
  Send,
  type LucideIcon,
} from 'lucide-react';

import type { MilestoneStatus } from '../types/execution.types';

export const MILESTONE_STATUS_CONFIG: Record<
  MilestoneStatus,
  { label: string; color: string; bg: string; icon: LucideIcon }
> = {
  NOT_STARTED: {
    label: 'Not Started',
    color: 'var(--color-text-secondary)',
    bg: 'var(--color-surface-subtle)',
    icon: Clock,
  },
  IN_PROGRESS: {
    label: 'In Progress',
    color: 'var(--color-primary)',
    bg: 'var(--color-primary-light, var(--color-surface-subtle))',
    icon: PlayCircle,
  },
  SUBMITTED: {
    label: 'Submitted',
    color: 'var(--color-info, var(--color-primary))',
    bg: 'var(--color-info-light, var(--color-surface-subtle))',
    icon: Send,
  },
  REVISION_REQUESTED: {
    label: 'Revision Requested',
    color: 'var(--color-warning)',
    bg: 'var(--color-warning-light)',
    icon: AlertTriangle,
  },
  REVISION_LIMIT_REACHED: {
    label: 'Revision Limit Reached',
    color: 'var(--color-error)',
    bg: 'var(--color-error-light)',
    icon: AlertTriangle,
  },
  NEGOTIATION: {
    label: 'Negotiation',
    color: 'var(--color-warning)',
    bg: 'var(--color-warning-light)',
    icon: AlertTriangle,
  },
  UNDER_DISPUTE: {
    label: 'Under Dispute',
    color: 'var(--color-error)',
    bg: 'var(--color-error-light)',
    icon: AlertTriangle,
  },
  COMPLETED: {
    label: 'Completed',
    color: 'var(--color-success)',
    bg: 'var(--color-success-light)',
    icon: CheckCircle2,
  },
};
