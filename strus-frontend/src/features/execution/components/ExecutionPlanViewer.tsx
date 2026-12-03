import React from 'react';
import { useAgreementParticipants } from '../../agreement/hooks/useAgreementQueries';
import type { Milestone } from '../types/execution.types';
import {
  buildProfessionalProgress,
  groupMilestonesByProfessional,
} from '../utils/execution-progress';
import { ProfessionalProgressSection } from './ProfessionalProgressSection';
import styles from './ExecutionDashboard.module.css';

interface ExecutionPlanViewerProps {
  projectId: string;
  milestones: Milestone[];
  isCreator: boolean;
  canManagePlan: boolean;
  currentParticipantId?: string | null;
  onEdit: () => void;
  onDelete: () => void;
  isDeleting: boolean;
}

export const ExecutionPlanViewer: React.FC<ExecutionPlanViewerProps> = ({
  projectId,
  milestones,
  isCreator,
  canManagePlan,
  currentParticipantId,
  onEdit,
  onDelete,
  isDeleting,
}) => {
  const { data: participantsData } = useAgreementParticipants(
    projectId,
    'PROFESSIONALS_ASSIGNED'
  );
  const participants = participantsData?.participants ?? [];
  const grouped = groupMilestonesByProfessional(milestones);
  const progressSections = Array.from(grouped.entries()).map(
    ([participantId, participantMilestones]) =>
      buildProfessionalProgress(
        participantId,
        participantMilestones,
        participants
      )
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-24)' }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '12px',
          padding: '16px 20px',
          borderRadius: '10px',
          backgroundColor: 'var(--color-primary)',
          color: 'white',
        }}
      >
        <div>
          <div style={{ fontSize: '18px', fontWeight: 700, marginBottom: '2px' }}>
            Execution Plan
          </div>
          <div style={{ fontSize: '13px', opacity: 0.85 }}>
            Each professional progresses through their own milestone sequence.
          </div>
        </div>
        {canManagePlan && (
          <div style={{ display: 'flex', gap: '10px' }}>
            <button
              onClick={onEdit}
              style={{
                padding: '8px 16px',
                borderRadius: '6px',
                border: '1px solid rgba(255,255,255,0.4)',
                background: 'rgba(255,255,255,0.15)',
                color: 'white',
                cursor: 'pointer',
                fontSize: '13px',
                fontWeight: 500,
                backdropFilter: 'blur(4px)',
              }}
            >
              Edit Plan
            </button>
            <button
              onClick={onDelete}
              disabled={isDeleting}
              style={{
                padding: '8px 16px',
                borderRadius: '6px',
                border: '1px solid rgba(255,100,100,0.5)',
                background: 'rgba(220,38,38,0.25)',
                color: 'white',
                cursor: isDeleting ? 'not-allowed' : 'pointer',
                fontSize: '13px',
                fontWeight: 500,
                opacity: isDeleting ? 0.6 : 1,
              }}
            >
              {isDeleting ? 'Deleting…' : 'Delete Plan'}
            </button>
          </div>
        )}
      </div>

      {progressSections.length === 0 ? (
        <div
          style={{
            padding: 'var(--space-24)',
            textAlign: 'center',
            color: 'var(--color-text-secondary)',
            border: '1px dashed var(--color-border-strong)',
            borderRadius: 10,
          }}
        >
          No milestones have been assigned yet.
        </div>
      ) : (
        <div className={styles.professionalGrid}>
          {progressSections.map((progress) => (
            <ProfessionalProgressSection
              key={progress.participantId}
              progress={progress}
              isCreator={isCreator}
              currentParticipantId={currentParticipantId}
            />
          ))}
        </div>
      )}
    </div>
  );
};
