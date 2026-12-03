import React from 'react';
import { RefreshCw, Timer } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { useMilestoneExtensions } from '../hooks/useExecutionQueries';
import styles from './SubmissionWorkflow.module.css';

export const MilestoneExtensionHistory: React.FC<{
  projectId: string;
  milestoneId: string;
}> = ({ projectId, milestoneId }) => {
  const extensions = useMilestoneExtensions(projectId, milestoneId);

  if (extensions.isLoading) {
    return (
      <p className={styles.helperText} role="status">
        Loading extension history…
      </p>
    );
  }

  if (extensions.isError) {
    return (
      <div className={styles.errorText} role="alert">
        Unable to load extension history.
        <div style={{ marginTop: 8 }}>
          <Button size="sm" variant="outline" onClick={() => extensions.refetch()}>
            <RefreshCw size={14} /> Retry
          </Button>
        </div>
      </div>
    );
  }

  if (!extensions.data?.length) {
    return (
      <p className={styles.helperText} role="status">
        No extensions have been granted for this milestone.
      </p>
    );
  }

  return (
    <div className={styles.history}>
      {extensions.data.map((extension) => (
        <article className={styles.historyCard} key={extension.id}>
          <div className={styles.historyHeader}>
            <div className={styles.historyTitle}>
              <span className={styles.sequence}>
                <Timer size={12} /> +{extension.daysAdded} day
                {extension.daysAdded === 1 ? '' : 's'}
              </span>
            </div>
            <span className={styles.stage}>
              {new Date(extension.createdAt).toLocaleString()}
            </span>
          </div>
          <p className={styles.content}>{extension.reason || 'No reason recorded.'}</p>
          <div className={styles.meta}>
            <span>
              Approved by{' '}
              {extension.approvedBy?.name ||
                extension.approvedById}
            </span>
          </div>
        </article>
      ))}
    </div>
  );
};
