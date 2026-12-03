import React, { useState } from 'react';
import { Modal } from '../../../components/ui/Modal';
import { Button } from '../../../components/ui/Button';
import type { Submission } from '../types/execution.types';
import {
  APPROVAL_CONTENT_MAX_LENGTH,
  REVISION_CONTENT_MAX_LENGTH,
} from '../utils/submission-validation';
import styles from './SubmissionWorkflow.module.css';

export type SubmissionReviewMode = 'approve' | 'revision';

export const SubmissionReviewDialog: React.FC<{
  isOpen: boolean;
  mode: SubmissionReviewMode;
  submission: Submission | null;
  isPending: boolean;
  onClose: () => void;
  onConfirm: (submissionId: string, content: string) => void;
}> = ({ isOpen, mode, submission, isPending, onClose, onConfirm }) => {
  const [content, setContent] = useState('');
  if (!isOpen || !submission) return null;

  const isRevision = mode === 'revision';
  const maxLength = isRevision
    ? REVISION_CONTENT_MAX_LENGTH
    : APPROVAL_CONTENT_MAX_LENGTH;
  const trimmed = content.trim();
  const error = trimmed.length > maxLength
    ? `Keep this under ${maxLength.toLocaleString()} characters.`
    : isRevision && !trimmed
      ? 'Describe the required revision before requesting it.'
      : null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isRevision ? 'Request revision' : 'Approve submission'}
    >
      <div className={styles.dialogBody}>
        {isRevision ? (
          <p>
            Tell the assigned professional exactly what must change. This
            feedback becomes visible on their revision request.
          </p>
        ) : (
          <div className={styles.dialogNotice}>
            Approving submission #{submission.submissionNumber} will complete
            this milestone, may start the next milestone for the same
            professional, and contributes to overall project completion when
            every milestone is complete.
          </div>
        )}

        <label htmlFor="submission-review-content">
          {isRevision ? 'Revision feedback (required)' : 'Review note (optional)'}
        </label>
        <textarea
          id="submission-review-content"
          className={styles.editorField}
          value={content}
          rows={4}
          maxLength={maxLength}
          onChange={(event) => setContent(event.target.value)}
          placeholder={
            isRevision
              ? 'Describe what needs to be revised…'
              : 'Add an optional approval note…'
          }
        />
        <div className={styles.helperText}>
          {trimmed.length.toLocaleString()} / {maxLength.toLocaleString()}
        </div>
        {error && <div className={styles.errorText}>{error}</div>}

        <div className={styles.dialogActions}>
          <Button variant="ghost" onClick={onClose} disabled={isPending}>
            Cancel
          </Button>
          <Button
            variant={isRevision ? 'outline' : 'primary'}
            disabled={Boolean(error) || isPending}
            onClick={() => onConfirm(submission.id, trimmed)}
          >
            {isPending
              ? 'Saving…'
              : isRevision
                ? 'Request revision'
                : 'Confirm approval'}
          </Button>
        </div>
      </div>
    </Modal>
  );
};
