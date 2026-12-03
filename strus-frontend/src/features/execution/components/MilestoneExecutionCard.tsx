import React, { useState } from 'react';
import {
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  DollarSign,
  ListChecks,
  Package,
  Repeat2,
  Send,
  Target,
  UserRound,
} from 'lucide-react';

import type { Milestone } from '../types/execution.types';
import { formatDate, type MilestonePhase } from '../utils/execution-progress';
import { MilestoneDeliveryPanel } from './MilestoneDeliveryPanel';
import { MilestoneStatusBadge } from './MilestoneStatusBadge';
import styles from './ExecutionDashboard.module.css';

interface MilestoneExecutionCardProps {
  milestone: Milestone;
  phase: MilestonePhase;
  professionalName: string;
  isCreator: boolean;
  showPayment: boolean;
  canSubmitWork?: boolean;
}

const PHASE_LABELS: Record<MilestonePhase, string> = {
  COMPLETED: 'Completed',
  CURRENT: 'Current',
  NEXT: 'Next',
  UPCOMING: 'Upcoming',
};

const phaseClass = (phase: MilestonePhase) => {
  if (phase === 'CURRENT') return styles.phaseCurrent;
  if (phase === 'NEXT') return styles.phaseNext;
  if (phase === 'COMPLETED') return styles.phaseComplete;
  return '';
};

const DetailList: React.FC<{
  icon: React.ElementType;
  title: string;
  items: { id: string; content: string; optional?: boolean }[];
}> = ({ icon: Icon, title, items }) => {
  if (items.length === 0) return null;

  return (
    <div>
      <div className={styles.detailHeading}>
        <Icon size={12} /> {title}
      </div>
      <ul className={styles.detailList}>
        {items.map((item) => (
          <li key={item.id} className={styles.detailItem}>
            {item.content}
            {item.optional && (
              <span
                style={{
                  marginLeft: 6,
                  fontSize: 10,
                  color: 'var(--color-text-tertiary)',
                  backgroundColor: 'var(--color-border)',
                  padding: '1px 6px',
                  borderRadius: 4,
                }}
              >
                optional
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
};

export const MilestoneExecutionCard: React.FC<MilestoneExecutionCardProps> = ({
  milestone,
  phase,
  professionalName,
  isCreator,
  showPayment,
  canSubmitWork,
}) => {
  const [expanded, setExpanded] = useState(false);
  const startedAt = formatDate(milestone.startedAt);
  const completedAt = formatDate(milestone.completedAt);
  const submittedAt = formatDate(milestone.submittedAt);
  const effectiveDeadline = formatDate(milestone.effectiveDeadline);

  return (
    <div className={styles.milestoneCard}>
      <button
        type="button"
        className={styles.milestoneHeader}
        onClick={() => setExpanded((value) => !value)}
        aria-expanded={expanded}
      >
        <div className={styles.milestoneHeaderMain}>
          <span
            className={`${styles.orderBadge} ${
              phase === 'COMPLETED' ? styles.orderBadgeComplete : ''
            }`}
          >
            {milestone.order}
          </span>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                flexWrap: 'wrap',
              }}
            >
              <span className={styles.milestoneTitle}>
                Milestone {milestone.order}
              </span>
              <span className={`${styles.phaseBadge} ${phaseClass(phase)}`}>
                {PHASE_LABELS[phase]}
              </span>
            </div>
            <div className={styles.milestoneMeta}>
              <span className={styles.metaItem}>
                <UserRound size={12} /> {professionalName}
              </span>
              <span className={styles.metaItem}>
                <CalendarDays size={12} /> {milestone.allocatedDays}d
                {milestone.extensionDays ? ` +${milestone.extensionDays}d` : ''}
              </span>
              {showPayment && (
                <span className={styles.metaItem}>
                  <DollarSign size={12} /> ₹
                  {Number(milestone.paymentAllocation).toLocaleString()}
                </span>
              )}
              <span className={styles.metaItem}>
                <Repeat2 size={12} /> {milestone.revisionCount}/
                {milestone.revisionLimit} revisions
              </span>
            </div>
            {(startedAt || submittedAt || completedAt) && (
              <div className={styles.timeline} style={{ marginTop: 8 }}>
                {startedAt && (
                  <span className={styles.timelineItem}>
                    <Clock size={11} /> Started {startedAt}
                  </span>
                )}
                {effectiveDeadline && (
                  <span className={styles.timelineItem}>
                    <CalendarDays size={11} /> Effective deadline{' '}
                    {effectiveDeadline}
                    {milestone.effectiveTotalDays
                      ? ` (${milestone.effectiveTotalDays}d)`
                      : ''}
                  </span>
                )}
                {submittedAt && (
                  <span className={styles.timelineItem}>
                    <Send size={11} /> Submitted {submittedAt}
                  </span>
                )}
                {completedAt && (
                  <span className={styles.timelineItem}>
                    <CheckCircle2 size={11} /> Completed {completedAt}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <MilestoneStatusBadge status={milestone.status} />
          {expanded ? (
            <ChevronUp size={16} color="var(--color-text-tertiary)" />
          ) : (
            <ChevronDown size={16} color="var(--color-text-tertiary)" />
          )}
        </div>
      </button>

      {expanded && (
        <div className={styles.cardBody}>
          <DetailList
            icon={Target}
            title="Requirements"
            items={(milestone.requirements ?? []).map((item) => ({
              id: item.id,
              content: item.content,
            }))}
          />
          <DetailList
            icon={Package}
            title="Deliverables"
            items={(milestone.deliverables ?? []).map((item) => ({
              id: item.id,
              content: item.content,
              optional: item.isMandatory === false,
            }))}
          />
          <DetailList
            icon={ListChecks}
            title="Acceptance criteria"
            items={(milestone.acceptanceCriteria ?? []).map((item) => ({
              id: item.id,
              content: item.content,
            }))}
          />
          <MilestoneDeliveryPanel
            milestone={milestone}
            isCreator={isCreator}
            canSubmitWork={canSubmitWork}
          />
        </div>
      )}
    </div>
  );
};
