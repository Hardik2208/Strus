import type { AgreementParticipant } from '../../agreement/types/agreement.types';
import type { Milestone, MilestoneStatus } from '../types/execution.types';

export type MilestonePhase = 'COMPLETED' | 'CURRENT' | 'NEXT' | 'UPCOMING';

const ATTENTION_STATUSES: MilestoneStatus[] = [
  'REVISION_REQUESTED',
  'REVISION_LIMIT_REACHED',
  'NEGOTIATION',
  'UNDER_DISPUTE',
];

export const isMilestoneCompleted = (milestone: Milestone) =>
  milestone.status === 'COMPLETED';

export const isMilestoneActive = (milestone: Milestone) =>
  !isMilestoneCompleted(milestone) && milestone.status !== 'NOT_STARTED';

export const needsAttention = (milestone: Milestone) =>
  ATTENTION_STATUSES.includes(milestone.status);

export interface ExecutionProgressStats {
  total: number;
  completed: number;
  active: number;
  notStarted: number;
  needsAttention: number;
  professionals: number;
  percentage: number;
  paymentTotal: number;
  isComplete: boolean;
}

/**
 * All values are derived from persisted milestone statuses. No frontend state
 * is used to advance or infer completion.
 */
export const calculateExecutionProgress = (
  milestones: Milestone[]
): ExecutionProgressStats => {
  const total = milestones.length;
  const completed = milestones.filter(isMilestoneCompleted).length;
  const active = milestones.filter(isMilestoneActive).length;
  const notStarted = milestones.filter(
    (milestone) => milestone.status === 'NOT_STARTED'
  ).length;
  const attention = milestones.filter(needsAttention).length;
  const professionals = new Set(
    milestones.map((milestone) => milestone.agreementParticipantId)
  ).size;
  const paymentTotal = milestones.reduce(
    (sum, milestone) => sum + (Number(milestone.paymentAllocation) || 0),
    0
  );

  return {
    total,
    completed,
    active,
    notStarted,
    needsAttention: attention,
    professionals,
    percentage: total === 0 ? 0 : Math.round((completed / total) * 100),
    paymentTotal,
    isComplete: total > 0 && completed === total,
  };
};

export interface ProfessionalProgress {
  participantId: string;
  participant?: AgreementParticipant;
  milestones: Milestone[];
  total: number;
  completed: number;
  active: number;
  notStarted: number;
  percentage: number;
  paymentTotal: number;
  currentMilestone?: Milestone;
  nextMilestone?: Milestone;
  upcomingMilestones: Milestone[];
}

const sortByOrder = (a: Milestone, b: Milestone) =>
  a.order - b.order || a.createdAt.localeCompare(b.createdAt);

export const buildProfessionalProgress = (
  participantId: string,
  milestones: Milestone[],
  participants: AgreementParticipant[] = []
): ProfessionalProgress => {
  const ordered = [...milestones].sort(sortByOrder);
  const completed = ordered.filter(isMilestoneCompleted);
  const active = ordered.find(isMilestoneActive);
  const firstIncomplete = ordered.find((milestone) => !isMilestoneCompleted(milestone));
  const currentMilestone = active ?? firstIncomplete;
  const nextMilestone = ordered.find(
    (milestone) =>
      !isMilestoneCompleted(milestone) && milestone.id !== currentMilestone?.id
  );
  const upcomingMilestones = ordered.filter(
    (milestone) =>
      !isMilestoneCompleted(milestone) &&
      milestone.id !== currentMilestone?.id &&
      milestone.id !== nextMilestone?.id
  );

  return {
    participantId,
    participant: participants.find((p) => p.id === participantId),
    milestones: ordered,
    total: ordered.length,
    completed: completed.length,
    active: ordered.filter(isMilestoneActive).length,
    notStarted: ordered.filter(
      (milestone) => milestone.status === 'NOT_STARTED'
    ).length,
    percentage:
      ordered.length === 0
        ? 0
        : Math.round((completed.length / ordered.length) * 100),
    paymentTotal: ordered.reduce(
      (sum, milestone) => sum + (Number(milestone.paymentAllocation) || 0),
      0
    ),
    currentMilestone,
    nextMilestone,
    upcomingMilestones,
  };
};

export const groupMilestonesByProfessional = (
  milestones: Milestone[]
): Map<string, Milestone[]> => {
  const groups = new Map<string, Milestone[]>();
  milestones.forEach((milestone) => {
    const existing = groups.get(milestone.agreementParticipantId) ?? [];
    existing.push(milestone);
    groups.set(milestone.agreementParticipantId, existing);
  });
  return groups;
};

export const getMilestonePhase = (
  milestone: Milestone,
  progress: ProfessionalProgress
): MilestonePhase => {
  if (isMilestoneCompleted(milestone)) return 'COMPLETED';
  if (milestone.id === progress.currentMilestone?.id) {
    return progress.currentMilestone.status === 'NOT_STARTED' ? 'NEXT' : 'CURRENT';
  }
  if (milestone.id === progress.nextMilestone?.id) return 'NEXT';
  return 'UPCOMING';
};

export const formatDate = (value?: string | null) =>
  value ? new Date(value).toLocaleDateString() : null;
