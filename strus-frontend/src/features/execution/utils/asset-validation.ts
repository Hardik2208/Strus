/**
 * Mirrors strus-backend/src/modules/execution/utils/asset-workflow.ts and the
 * project-asset upload middleware. UX-only; the backend remains authoritative.
 */
export const ASSET_MAX_FILES = 20;
export const ASSET_MAX_FILE_BYTES = 100 * 1024 * 1024;
export const ASSET_MAX_FILENAME_LENGTH = 255;

export const ASSET_ALLOWED_MIME_TYPES = [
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

const ALLOWED = new Set<string>(ASSET_ALLOWED_MIME_TYPES);

export const ASSET_FILE_ACCEPT = ASSET_ALLOWED_MIME_TYPES.join(',');

export const sanitizeAssetFileName = (name: string) =>
  String(name ?? '')
    .split('')
    .filter((character) => {
      const code = character.charCodeAt(0);
      return (
        character !== '\\' &&
        character !== '/' &&
        code > 31 &&
        code !== 127
      );
    })
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, ASSET_MAX_FILENAME_LENGTH) || 'asset-file';

export const formatAssetFileSize = (bytes?: number) => {
  if (typeof bytes !== 'number' || bytes < 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

export const validateAssetFiles = (
  files: File[],
  existingNames: string[] = []
): string[] => {
  const errors: string[] = [];
  if (files.length === 0) {
    return ['Select at least one file.'];
  }
  if (existingNames.length + files.length > ASSET_MAX_FILES) {
    errors.push(`A maximum of ${ASSET_MAX_FILES} files are allowed.`);
  }

  const seen = new Set(existingNames.map(sanitizeAssetFileName));
  for (const file of files) {
    if (!ALLOWED.has(file.type)) {
      errors.push(`Unsupported file type: ${file.type || 'unknown'}`);
    }
    if (file.size > ASSET_MAX_FILE_BYTES) {
      errors.push(`${file.name} exceeds the 100 MB per-file limit.`);
    }
    const name = sanitizeAssetFileName(file.name);
    if (seen.has(name)) {
      errors.push(`Duplicate file: ${name}`);
    }
    seen.add(name);
  }

  return errors;
};
