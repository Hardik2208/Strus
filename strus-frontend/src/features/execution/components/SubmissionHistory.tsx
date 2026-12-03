import React from 'react';
import { Check, Download, FileText, RefreshCw } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { EmptyState } from '../../dashboard/components/widgets/EmptyStates';
import type {
  MilestoneStatus,
  RevisionRequest,
  Submission,
  SubmissionStatus,
} from '../types/execution.types';
import {
  formatSubmissionDate,
  getSubmissionStage,
  sortSubmissionsNewestFirst,
  SUBMISSION_STATUS_CONFIG,
} from '../utils/submission-status';
import { formatFileSize } from '../utils/submission-status';
import styles from './SubmissionWorkflow.module.css';

const toneClass: Record<
  (typeof SUBMISSION_STATUS_CONFIG)[SubmissionStatus]['tone'],
  string
> = {
  neutral: styles.statusNeutral,
  info: styles.statusInfo,
  success: styles.statusSuccess,
  warning: styles.statusWarning,
  danger: styles.statusDanger,
};

export const SubmissionHistory: React.FC<{
  submissions: Submission[];
  revisions: RevisionRequest[];
  isCreator: boolean;
  isLoading: boolean;
  isError: boolean;
  revisionsLoading: boolean;
  revisionsError: boolean;
  milestoneStatus: MilestoneStatus;
  revisionRemaining: number;
  approvePending: boolean;
  revisionPendingId: string | null;
  onRetry: () => void;
  onOpenApproval: (submission: Submission) => void;
  onOpenRevision: (submission: Submission) => void;
  onOpenAttachment: (
    submissionId: string,
    attachmentId: string,
    filename: string
  ) => void;
}> = ({
  submissions,
  revisions,
  isCreator,
  isLoading,
  isError,
  revisionsLoading,
  revisionsError,
  milestoneStatus,
  revisionRemaining,
  approvePending,
  revisionPendingId,
  onRetry,
  onOpenApproval,
  onOpenRevision,
  onOpenAttachment,
}) => {
  if (isLoading || revisionsLoading) {
    return (
      <p className={styles.helperText} role="status">
        Loading submissions…
      </p>
    );
  }

  if (isError || revisionsError) {
    return (
      <div className={styles.errorText} role="alert">
        Unable to load submission history.
        <div style={{ marginTop: 8 }}>
          <Button size="sm" variant="outline" onClick={onRetry}>
            <RefreshCw size={14} /> Retry
          </Button>
        </div>
      </div>
    );
  }

  if (submissions.length === 0) {
    return (
      <p className={styles.helperText} role="status">
        No submissions yet.
      </p>
    );
  }

  const ordered = sortSubmissionsNewestFirst(submissions);

  return (
    <div className={styles.history}>
      {ordered.map((submission, index) => {
        const config = SUBMISSION_STATUS_CONFIG[submission.status] ?? {
          label: submission.status.replaceAll('_', ' '),
          tone: 'neutral' as const,
        };
        const canReview =
          isCreator &&
          milestoneStatus === 'SUBMITTED' &&
          submission.status === 'SUBMITTED' &&
          !submission.reviewedAt;
        const submissionRevisions = revisions.filter(
          (request) => request.submissionId === submission.id
        );

        return (
          <article className={styles.historyCard} key={submission.id}>
            <div className={styles.historyHeader}>
              <div className={styles.historyTitle}>
                <span className={styles.sequence}>
                  Submission #{submission.submissionNumber}
                </span>
                {index === 0 && <span className={styles.stage}>Latest</span>}
                <span className={styles.stage}>
                  {getSubmissionStage(submission)}
                </span>
              </div>
              <span className={`${styles.status} ${toneClass[config.tone]}`}>
                {config.label}
              </span>
            </div>

            <div className={styles.meta}>
              <span>Submitted {formatSubmissionDate(submission.submittedAt)}</span>
              {submission.timing && (
                <span
                  className={`${styles.status} ${
                    submission.timing === 'LATE'
                      ? styles.statusWarning
                      : styles.statusSuccess
                  }`}
                  title="Timing recorded when the submission was created"
                >
                  {submission.timing === 'LATE' ? 'Late' : 'On time'}
                </span>
              )}
              {submission.reviewedAt && (
                <span>Reviewed {formatSubmissionDate(submission.reviewedAt)}</span>
              )}
              {submission.reviewedBy && (
                <span>
                  By{' '}
                  {submission.reviewedBy.firstName ||
                    submission.reviewedBy.username ||
                    submission.reviewedBy.id}
                </span>
              )}
            </div>

            {submission.content && (
              <p className={styles.content}>{submission.content}</p>
            )}

            {submissionRevisions.map((request) => (
              <div className={styles.feedback} key={request.id}>
                <strong>Revision request #{request.revisionNumber ?? '—'}</strong>
                <div>{request.content}</div>
                <small>
                  Requested {formatSubmissionDate(request.requestedAt)}
                  {request.requestedBy
                    ? ` by ${request.requestedBy.firstName || request.requestedBy.username || request.requestedBy.id}`
                    : ''}
                </small>
              </div>
            ))}

            {submission.attachments.length > 0 && (
              <div className={styles.attachments}>
                {submission.attachments.map((file) => (
                  <button
                    type="button"
                    className={styles.attachment}
                    key={file.id}
                    onClick={() =>
                      onOpenAttachment(
                        submission.id,
                        file.id,
                        file.originalName
                      )
                    }
                  >
                    <span>
                      <FileText size={12} /> {file.originalName}
                    </span>
                    <span className={styles.attachmentMetadata}>
                      {file.mimeType} · {formatFileSize(file.size)} <Download size={12} />
                    </span>
                  </button>
                ))}
              </div>
            )}

            {submission.status === 'APPROVED' && (
              <div className={styles.helperText}>
                <Check size={12} /> Approved submission retained in history.
              </div>
            )}

            {canReview && (
              <div className={styles.actions}>
                <Button
                  size="sm"
                  disabled={approvePending || revisionPendingId !== null}
                  onClick={() => onOpenApproval(submission)}
                >
                  <Check size={14} /> Approve
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={
                    approvePending || revisionPendingId !== null
                  }
                  onClick={() => onOpenRevision(submission)}
                >
                  {revisionRemaining <= 0
                    ? 'Finalize revision limit'
                    : 'Request revision'}
                </Button>
                {revisionRemaining <= 0 && (
                  <span className={styles.helperText}>
                    Revision limit reached; confirming this finalizes the
                    rejection and unlocks negotiation.
                  </span>
                )}
              </div>
            )}
          </article>
        );
      })}
    </div>
  );
};

export const SubmissionHistoryEmpty = () => (
  <EmptyState
    title="No submissions"
    description="Submitted work and review feedback will appear here."
  />
);
