import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Send, Timer } from 'lucide-react';
import toast from 'react-hot-toast';
import { Button } from '../../../components/ui/Button';
import { openSafeUrl } from '../../../lib/security/safe-url';
import {
  useMilestoneRevisions,
  useMilestoneSubmissions,
} from '../hooks/useExecutionQueries';
import { executionService } from '../api/execution.service';
import {
  useApproveSubmission,
  useGrantExtension,
  useRequestRevision,
  useSubmitWork,
} from '../hooks/useExecutionMutations';
import { MilestoneResolutionPanel } from '../../resolution/components/MilestoneResolutionPanel';
import type { Milestone, Submission } from '../types/execution.types';
import { sortSubmissionsNewestFirst } from '../utils/submission-status';
import { validateSubmissionDraft } from '../utils/submission-validation';
import {
  EXTENSION_REASON_MAX_LENGTH,
  validateExtensionInput,
} from '../utils/extension-validation';
import { MilestoneExtensionHistory } from './MilestoneExtensionHistory';
import { SubmissionAttachmentPicker } from './SubmissionAttachmentPicker';
import { SubmissionHistory } from './SubmissionHistory';
import {
  SubmissionReviewDialog,
  type SubmissionReviewMode,
} from './SubmissionReviewDialog';
import styles from './SubmissionWorkflow.module.css';

const showMutationError = (error: any, fallback: string) => {
  toast.error(error?.message ?? fallback);
};

export const MilestoneDeliveryPanel: React.FC<{
  milestone: Milestone;
  isCreator: boolean;
  canSubmitWork?: boolean;
}> = ({ milestone, isCreator, canSubmitWork = false }) => {
  const queryClient = useQueryClient();
  const [content, setContent] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [reviewMode, setReviewMode] = useState<SubmissionReviewMode | null>(null);
  const [reviewTarget, setReviewTarget] = useState<Submission | null>(null);
  const [showExtension, setShowExtension] = useState(false);
  const [daysAdded, setDaysAdded] = useState(1);
  const [reason, setReason] = useState('');

  const submissions = useMilestoneSubmissions(milestone.id);
  const revisions = useMilestoneRevisions(milestone.id);
  const submit = useSubmitWork(milestone.projectId, milestone.id);
  const approve = useApproveSubmission(milestone.projectId, milestone.id);
  const requestRevision = useRequestRevision(milestone.projectId, milestone.id);
  const grantExtension = useGrantExtension(milestone.projectId, milestone.id);

  const orderedSubmissions = sortSubmissionsNewestFirst(submissions.data ?? []);
  const latestSubmission = orderedSubmissions[0];
  const hasPendingSubmission =
    latestSubmission?.status === 'SUBMITTED' ||
    latestSubmission?.status === 'UNDER_REVIEW';
  const revisionRemaining = Math.max(
    0,
    milestone.revisionLimit - milestone.revisionCount
  );

  const canSubmit =
    canSubmitWork &&
    milestone.status === 'IN_PROGRESS' &&
    Boolean(milestone.startedAt) &&
    !hasPendingSubmission;

  const handleSubmit = async () => {
    const errors = validateSubmissionDraft(content, files);
    if (errors.length > 0) {
      toast.error(errors[0]);
      return;
    }
    setUploadProgress(0);
    try {
      await submit.mutateAsync({
        content,
        files,
        onUploadProgress: (event) => {
          setUploadProgress(
            event.total ? Math.round((event.loaded / event.total) * 100) : 0
          );
        },
      });
      setContent('');
      setFiles([]);
      setUploadProgress(0);
      toast.success('Work submitted for review.');
    } catch (error) {
      showMutationError(error, 'Unable to submit work.');
    }
  };

  const openReview = (mode: SubmissionReviewMode, submission: Submission) => {
    setReviewMode(mode);
    setReviewTarget(submission);
  };

  const closeReview = () => {
    setReviewMode(null);
    setReviewTarget(null);
  };

  const handleReviewConfirm = async (
    submissionId: string,
    reviewContent: string
  ) => {
    const mode = reviewMode;
    try {
      if (mode === 'approve') {
        await approve.mutateAsync({
          submissionId,
          content: reviewContent || undefined,
        });
        toast.success('Submission approved.');
      } else {
        await requestRevision.mutateAsync({
          submissionId,
          content: reviewContent,
        });
        toast.success('Revision requested.');
      }
      closeReview();
    } catch (error) {
      if (
        mode === 'revision' &&
        (error as any)?.code === 'REVISION_LIMIT_REACHED'
      ) {
        queryClient.invalidateQueries({ queryKey: ['execution'] });
        queryClient.invalidateQueries({ queryKey: ['negotiations'] });
        closeReview();
        toast.success(
          'Revision limit reached. Negotiation is now available.'
        );
        return;
      }

      showMutationError(
        error,
        mode === 'approve'
          ? 'Unable to approve the submission.'
          : 'Unable to request a revision.'
      );
    }
  };

  const handleOpenAttachment = async (
    submissionId: string,
    attachmentId: string,
    filename: string
  ) => {
    try {
      const response =
        await executionService.getSubmissionAttachmentUrl(
          submissionId,
          attachmentId
        );
      if (!openSafeUrl(response.data.url)) {
        toast.error('This attachment URL is not safe to open.');
      }
    } catch (error) {
      showMutationError(error, `Unable to open ${filename}.`);
    }
  };

  const extensionErrors = validateExtensionInput(daysAdded, reason);

  const handleExtension = async () => {
    if (extensionErrors.length > 0) {
      toast.error(extensionErrors[0]);
      return;
    }
    try {
      await grantExtension.mutateAsync({
        daysAdded,
        reason: reason.trim(),
      });
      setShowExtension(false);
      setDaysAdded(1);
      setReason('');
      toast.success('Extension granted.');
    } catch (error) {
      showMutationError(error, 'Unable to grant the extension.');
    }
  };

  const resetExtensionForm = () => {
    setShowExtension(false);
    setDaysAdded(1);
    setReason('');
  };

  const reviewPending = approve.isPending || requestRevision.isPending;

  return (
    <div
      style={{
        borderTop: '1px solid var(--color-border)',
        paddingTop: 16,
        marginTop: 4,
      }}
    >
      <div className={styles.sectionTitle}>Delivery &amp; review</div>

      <div className={styles.helperText}>
        Revision limit: {milestone.revisionCount}/{milestone.revisionLimit} used ·{' '}
        {revisionRemaining} remaining
      </div>

      <div style={{ marginTop: 8 }}>
        <SubmissionHistory
          submissions={submissions.data ?? []}
          revisions={revisions.data ?? []}
          isCreator={isCreator}
          isLoading={submissions.isLoading}
          isError={submissions.isError}
          revisionsLoading={revisions.isLoading}
          revisionsError={revisions.isError}
          milestoneStatus={milestone.status}
          revisionRemaining={revisionRemaining}
          approvePending={approve.isPending}
          revisionPendingId={
            requestRevision.isPending ? (reviewTarget?.id ?? null) : null
          }
          onRetry={() => {
            void submissions.refetch();
            void revisions.refetch();
          }}
          onOpenApproval={(submission) => openReview('approve', submission)}
          onOpenRevision={(submission) => openReview('revision', submission)}
          onOpenAttachment={handleOpenAttachment}
        />
      </div>

      {canSubmit && (
        <div className={styles.editor}>
          <textarea
            className={styles.editorField}
            value={content}
            maxLength={10_000}
            onChange={(event) => setContent(event.target.value)}
            rows={3}
            placeholder="Describe this delivery (optional if files are attached)"
          />
          <SubmissionAttachmentPicker
            files={files}
            onChange={setFiles}
            disabled={submit.isPending}
          />
          <div className={styles.editorRow}>
            <span className={styles.helperText}>
              {submit.isPending && uploadProgress > 0
                ? `Uploading… ${uploadProgress}%`
                : 'The backend validates file type and size before storing attachments.'}
            </span>
            <Button size="sm" onClick={handleSubmit} disabled={submit.isPending}>
              <Send size={14} /> {submit.isPending ? 'Submitting…' : 'Submit work'}
            </Button>
          </div>
          {submit.isPending && uploadProgress > 0 && (
            <div className={styles.progressTrack}>
              <div className={styles.progressFill} style={{ width: `${uploadProgress}%` }} />
            </div>
          )}
        </div>
      )}

      {isCreator && (
        <div style={{ marginTop: 12 }}>
          {showExtension ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <input
                  type="number"
                  min={1}
                  aria-label="Extension days"
                  value={daysAdded}
                  onChange={(event) =>
                    setDaysAdded(
                      event.target.value === '' ? 0 : Number(event.target.value)
                    )
                  }
                  style={{
                    width: 64,
                    padding: 6,
                    border: '1px solid var(--color-border)',
                    borderRadius: 'var(--radius-sm)',
                  }}
                />
                <input
                  value={reason}
                  maxLength={EXTENSION_REASON_MAX_LENGTH}
                  aria-label="Extension reason"
                  onChange={(event) => setReason(event.target.value)}
                  placeholder="Reason (at least 10 characters)"
                  style={{
                    flex: 1,
                    minWidth: 180,
                    padding: 6,
                    border: '1px solid var(--color-border)',
                    borderRadius: 'var(--radius-sm)',
                  }}
                />
                <Button
                  size="sm"
                  disabled={extensionErrors.length > 0 || grantExtension.isPending}
                  onClick={handleExtension}
                >
                  {grantExtension.isPending ? 'Granting…' : 'Grant'}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={resetExtensionForm}
                  disabled={grantExtension.isPending}
                >
                  Cancel
                </Button>
              </div>
              <span className={styles.helperText}>
                {reason.trim().length}/{EXTENSION_REASON_MAX_LENGTH} characters
                {extensionErrors.length > 0 ? ` · ${extensionErrors[0]}` : ''}
              </span>
            </div>
          ) : (
            <Button size="sm" variant="ghost" onClick={() => setShowExtension(true)}>
              <Timer size={14} /> Grant extension
            </Button>
          )}
        </div>
      )}

      <div style={{ marginTop: 12 }}>
        <div className={styles.sectionTitle}>Extension history</div>
        <MilestoneExtensionHistory
          projectId={milestone.projectId}
          milestoneId={milestone.id}
        />
      </div>

      <SubmissionReviewDialog
        key={`${reviewTarget?.id ?? 'none'}-${reviewMode ?? 'none'}`}
        isOpen={Boolean(reviewMode && reviewTarget)}
        mode={reviewMode ?? 'approve'}
        submission={reviewTarget}
        isPending={reviewPending}
        onClose={closeReview}
        onConfirm={handleReviewConfirm}
      />

      <MilestoneResolutionPanel
        milestoneId={milestone.id}
        isCreator={isCreator}
      />
    </div>
  );
};
