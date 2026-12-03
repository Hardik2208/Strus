import assert from 'node:assert/strict';
import test from 'node:test';

import {
  APPROVAL_CONTENT_MAX_LENGTH,
  dedupeSubmissionFiles,
  REVISION_CONTENT_MAX_LENGTH,
  SUBMISSION_MAX_FILES,
  SUBMISSION_MAX_TOTAL_BYTES,
  validateSubmissionDraft,
  validateSubmissionFiles,
} from '../src/features/execution/utils/submission-validation';
import {
  formatFileSize,
  sortSubmissionsNewestFirst,
  SUBMISSION_STATUS_CONFIG,
} from '../src/features/execution/utils/submission-status';
import type { Submission } from '../src/features/execution/types/execution.types';

const file = (name: string, size: number, type = 'application/pdf') =>
  ({ name, size, type, lastModified: 1 }) as File;

test('submission file validation mirrors backend limits', () => {
  assert.equal(SUBMISSION_MAX_FILES, 10);
  assert.equal(SUBMISSION_MAX_TOTAL_BYTES, 300 * 1024 * 1024);
  assert.equal(APPROVAL_CONTENT_MAX_LENGTH, 5_000);
  assert.equal(REVISION_CONTENT_MAX_LENGTH, 10_000);

  assert.deepEqual(
    validateSubmissionFiles([
      file('a.pdf', 1024),
      file('b.pdf', 1024),
    ]),
    []
  );
  assert.ok(
    validateSubmissionFiles([
      file('bad.exe', 1024, 'application/x-msdownload'),
    ]).length > 0
  );
  assert.ok(
    validateSubmissionFiles([
      file('too-large.pdf', 101 * 1024 * 1024),
    ]).some((error) => error.includes('100 MB'))
  );
});

test('submission draft requires content or attachments', () => {
  assert.deepEqual(validateSubmissionDraft('', []), [
    'Add a message or at least one attachment before submitting.',
  ]);
  assert.deepEqual(validateSubmissionDraft('Ready', []), []);
  assert.deepEqual(validateSubmissionDraft('', [file('a.pdf', 1024)]), []);
});

test('duplicate staged files are removed before upload', () => {
  const deduped = dedupeSubmissionFiles([
    file('SAME.pdf', 1024),
    file('same.pdf', 1024),
    file('other.pdf', 2048),
  ]);
  assert.equal(deduped.length, 2);
});

test('submission history is sorted newest first with real backend statuses', () => {
  const submission = (number: number): Submission => ({
    id: `s-${number}`,
    submissionNumber: number,
    content: null,
    status: 'SUBMITTED',
    submittedAt: '2026-11-28T10:00:00.000Z',
    reviewedAt: null,
    attachments: [],
  });

  assert.deepEqual(
    sortSubmissionsNewestFirst([
      submission(1),
      submission(3),
      submission(2),
    ]).map((item) => item.submissionNumber),
    [3, 2, 1]
  );
  assert.equal(SUBMISSION_STATUS_CONFIG.REVISION_REQUESTED.label, 'Revision requested');
  assert.equal(SUBMISSION_STATUS_CONFIG.APPROVED.tone, 'success');
});

test('file sizes are formatted for review display', () => {
  assert.equal(formatFileSize(512), '512 B');
  assert.equal(formatFileSize(2048), '2.0 KB');
  assert.equal(formatFileSize(2 * 1024 * 1024), '2.0 MB');
});
