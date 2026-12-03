import React from 'react';
import { CheckCircle2, Hourglass, ListChecks, PlayCircle, Users } from 'lucide-react';

import { Card } from '../../../components/ui/Card';
import type { ProjectStatus } from '../../project/types/project.types';
import {
  calculateExecutionProgress,
  type ExecutionProgressStats,
} from '../utils/execution-progress';
import styles from './ExecutionDashboard.module.css';

interface MetricCardProps {
  label: string;
  value: React.ReactNode;
  icon: React.ElementType;
}

const MetricCard: React.FC<MetricCardProps> = ({ label, value, icon: Icon }) => (
  <Card style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-8)' }}>
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        fontSize: 'var(--text-sm)',
        color: 'var(--color-text-secondary)',
        fontWeight: 500,
      }}
    >
      <Icon size={13} /> {label}
    </span>
    <span
      style={{
        fontSize: 'var(--text-2xl)',
        fontFamily: 'var(--font-display)',
        color: 'var(--color-text-primary)',
      }}
    >
      {value}
    </span>
  </Card>
);

export const ExecutionDashboardStats: React.FC<{
  projectStatus: ProjectStatus;
  milestones: import('../types/execution.types').Milestone[];
  showPayment?: boolean;
}> = ({ projectStatus, milestones, showPayment = false }) => {
  const stats: ExecutionProgressStats = calculateExecutionProgress(milestones);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-16)' }}>
      <div className={styles.statsGrid}>
        <MetricCard
          label="Execution status"
          value={<span style={{ fontSize: 'var(--text-lg)' }}>{projectStatus.replaceAll('_', ' ')}</span>}
          icon={CheckCircle2}
        />
        <MetricCard label="Total milestones" value={stats.total} icon={ListChecks} />
        <MetricCard label="Completed" value={stats.completed} icon={CheckCircle2} />
        <MetricCard label="In progress" value={stats.active} icon={PlayCircle} />
        <MetricCard label="Not started" value={stats.notStarted} icon={Hourglass} />
        <MetricCard label="Professionals" value={stats.professionals} icon={Users} />
        {showPayment && (
          <MetricCard
            label="Budget allocated"
            value={`₹${stats.paymentTotal.toLocaleString()}`}
            icon={ListChecks}
          />
        )}
      </div>

      <Card style={{ padding: 'var(--space-16)' }}>
        <div className={styles.sectionHeader} style={{ marginBottom: 10 }}>
          <span style={{ fontSize: 'var(--text-sm)', fontWeight: 600 }}>
            Overall completion
          </span>
          <span style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-secondary)' }}>
            {stats.completed} of {stats.total} milestones · {stats.percentage}%
          </span>
        </div>
        <div className={styles.progressTrack}>
          <div
            className={`${styles.progressFill} ${stats.isComplete ? styles.progressFillComplete : ''}`}
            style={{ width: `${stats.percentage}%` }}
          />
        </div>
        {stats.needsAttention > 0 && (
          <p
            style={{
              margin: '10px 0 0',
              fontSize: 'var(--text-xs)',
              color: 'var(--color-warning)',
            }}
          >
            {stats.needsAttention} milestone{stats.needsAttention === 1 ? '' : 's'} need attention.
          </p>
        )}
      </Card>
    </div>
  );
};
