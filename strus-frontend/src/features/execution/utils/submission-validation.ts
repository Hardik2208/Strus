/**
 * Mirrors strus-backend/src/modules/execution/middleware/submission-upload.middleware.ts
 * and the submission DTO limits. These checks are UX-only; the backend remains
 * authoritative for validation.
 */
export const SUBMISSION_MAX_FILES = 10;
export const SUBMISSION_MAX_FILE_BYTES = 100 * 1024 * 1024;
export const SUBMISSION_MAX_TOTAL_BYTES = 300 * 1024 * 1024;
export const SUBMISSION_CONTENT_MAX_LENGTH = 10_000;
export const APPROVAL_CONTENT_MAX_LENGTH = 5_000;
export const REVISION_CONTENT_MAX_LENGTH = 10_000;

export const SUBMISSION_ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/svg+xml',
  'video/mp4',
  'video/quicktime',
  'video/webm',
  'video/x-msvideo',
  'video/x-matroska',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain',
  'text/csv',
  'application/json',
  'text/markdown',
  'application/zip',
  'application/x-zip-compressed',
  'application/x-rar-compressed',
  'application/vnd.rar',
  'application/x-7z-compressed',
  'application/octet-stream',
] as const;

export const SUBMISSION_FILE_ACCEPT = SUBMISSION_ALLOWED_MIME_TYPES.join(',');

const fileKey = (file: File) =>
  `${file.name.trim().toLowerCase()}-${file.size}`;

export const dedupeSubmissionFiles = (files: File[]) => {
  const seen = new Set<string>();
  return files.filter((file) => {
    const key = fileKey(file);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

export const validateSubmissionFiles = (files: File[]) => {
  const errors: string[] = [];
  if (files.length > SUBMISSION_MAX_FILES) {
    errors.push(`A maximum of ${SUBMISSION_MAX_FILES} attachments is allowed.`);
  }

  const totalBytes = files.reduce((sum, file) => sum + file.size, 0);
  if (totalBytes > SUBMISSION_MAX_TOTAL_BYTES) {
    errors.push('Total attachment size cannot exceed 300 MB.');
  }

  files.forEach((file) => {
    if (file.size > SUBMISSION_MAX_FILE_BYTES) {
      errors.push(`${file.name} exceeds the 100 MB limit.`);
    }
    if (
      !SUBMISSION_ALLOWED_MIME_TYPES.includes(
        file.type as (typeof SUBMISSION_ALLOWED_MIME_TYPES)[number]
      )
    ) {
      errors.push(`${file.name} has an unsupported file type.`);
    }
  });

  return errors;
};

export const validateSubmissionDraft = (content: string, files: File[]) => {
  const errors: string[] = [];
  if (!content.trim() && files.length === 0) {
    errors.push('Add a message or at least one attachment before submitting.');
  }
  if (content.length > SUBMISSION_CONTENT_MAX_LENGTH) {
    errors.push(
      `The submission message must be ${SUBMISSION_CONTENT_MAX_LENGTH} characters or fewer.`
    );
  }
  return [...errors, ...validateSubmissionFiles(files)];
};
