import React from 'react';

import { Card } from '../../../components/ui/Card';
import type { AgreementParticipant } from '../../agreement/types/agreement.types';
import { getMilestonePhase, type ProfessionalProgress } from '../utils/execution-progress';
import { MilestoneExecutionCard } from './MilestoneExecutionCard';
import styles from './ExecutionDashboard.module.css';

const getProfessionalName = (
  participant: AgreementParticipant | undefined,
  participantId: string
) => {
  const profile = participant?.profile ?? participant?.user?.profile;
  if (!profile) return `Professional (${participantId.slice(0, 6)})`;
  return `${profile.firstName} ${profile.lastName} (@${profile.username})`;
};

export const ProfessionalProgressSection: React.FC<{
  progress: ProfessionalProgress;
  isCreator: boolean;
  currentParticipantId?: string | null;
}> = ({ progress, isCreator, currentParticipantId }) => {
  const isOwnSection =
    currentParticipantId !== null &&
    currentParticipantId !== undefined &&
    currentParticipantId === progress.participantId;
  const showPayment = isCreator || isOwnSection;
  const professionalName = getProfessionalName(
    progress.participant,
    progress.participantId
  );

  return (
    <Card style={{ padding: 'var(--space-20)' }}>
      <div className={styles.sectionHeader} style={{ marginBottom: 14 }}>
        <div style={{ minWidth: 0 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              flexWrap: 'wrap',
            }}
          >
            <h3
              style={{
                fontSize: 'var(--text-base)',
                fontWeight: 700,
                color: 'var(--color-text-primary)',
              }}
            >
              {professionalName}
            </h3>
            {isOwnSection && (
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  padding: '2px 8px',
                  borderRadius: 12,
                  color: 'var(--color-primary)',
                  background:
                    'var(--color-primary-light, var(--color-surface-subtle))',
                }}
              >
                You
              </span>
            )}
          </div>
          <span
            style={{
              fontSize: 'var(--text-xs)',
              color: 'var(--color-text-secondary)',
            }}
          >
            {progress.total} milestone{progress.total === 1 ? '' : 's'} ·{' '}
            {progress.completed} completed · {progress.active} active ·{' '}
            {progress.notStarted} not started
          </span>
        </div>
        <div style={{ textAlign: 'right', flexShrink: 0 }}>
          <span
            style={{
              fontSize: 'var(--text-xl)',
              fontFamily: 'var(--font-display)',
              color: 'var(--color-text-primary)',
            }}
          >
            {progress.percentage}%
          </span>
          <div
            style={{
              fontSize: 'var(--text-xs)',
              color: 'var(--color-text-secondary)',
            }}
          >
            {showPayment
              ? `₹${progress.paymentTotal.toLocaleString()} allocated`
              : 'Individual progress'}
          </div>
        </div>
      </div>

      <div className={styles.progressTrack} style={{ marginBottom: 12 }}>
        <div
          className={`${styles.progressFill} ${
            progress.percentage === 100 ? styles.progressFillComplete : ''
          }`}
          style={{ width: `${progress.percentage}%` }}
        />
      </div>

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '6px 18px',
          fontSize: 'var(--text-xs)',
          color: 'var(--color-text-secondary)',
          marginBottom: 16,
        }}
      >
        <span>
          <strong>Current:</strong>{' '}
          {progress.currentMilestone
            ? `Milestone ${progress.currentMilestone.order}`
            : progress.total === 0
              ? '—'
              : 'All complete'}
        </span>
        <span>
          <strong>Next:</strong>{' '}
          {progress.nextMilestone
            ? `Milestone ${progress.nextMilestone.order}`
            : '—'}
        </span>
        {progress.upcomingMilestones.length > 0 && (
          <span>
            <strong>Upcoming:</strong>{' '}
            {progress.upcomingMilestones
              .map((milestone) => milestone.order)
              .join(', ')}
          </span>
        )}
      </div>

      <div className={styles.milestoneList}>
        {progress.milestones.map((milestone) => (
          <MilestoneExecutionCard
            key={milestone.id}
            milestone={milestone}
            phase={getMilestonePhase(milestone, progress)}
            professionalName={professionalName}
            isCreator={isCreator}
            showPayment={showPayment}
            canSubmitWork={isOwnSection}
          />
        ))}
      </div>
    </Card>
  );
};
