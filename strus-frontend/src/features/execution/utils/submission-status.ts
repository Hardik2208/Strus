import type { Submission, SubmissionStatus } from '../types/execution.types';

type SubmissionTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

export const SUBMISSION_STATUS_CONFIG: Record<
  SubmissionStatus,
  { label: string; tone: SubmissionTone }
> = {
  SUBMITTED: { label: 'Submitted', tone: 'info' },
  UNDER_REVIEW: { label: 'Under review', tone: 'info' },
  APPROVED: { label: 'Approved', tone: 'success' },
  REVISION_REQUESTED: { label: 'Revision requested', tone: 'warning' },
  REJECTED: { label: 'Rejected', tone: 'danger' },
};

export const formatSubmissionDate = (value?: string | null) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString();
};

export const formatFileSize = (bytes?: number) => {
  if (typeof bytes !== 'number' || bytes < 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

export const sortSubmissionsNewestFirst = (submissions: Submission[]) =>
  [...submissions].sort((a, b) => b.submissionNumber - a.submissionNumber);

export const isActionableSubmission = (status: SubmissionStatus) =>
  status === 'SUBMITTED' || status === 'UNDER_REVIEW';

export const getSubmissionStage = (submission: Submission) => {
  if (submission.submissionNumber > 1) return 'Resubmission';
  return 'Initial submission';
};
