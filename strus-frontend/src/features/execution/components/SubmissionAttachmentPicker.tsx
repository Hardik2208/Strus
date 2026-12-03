import React, { useRef, useState } from 'react';
import { FileUp, X } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import {
  dedupeSubmissionFiles,
  SUBMISSION_FILE_ACCEPT,
  SUBMISSION_MAX_FILES,
  validateSubmissionFiles,
} from '../utils/submission-validation';
import { formatFileSize } from '../utils/submission-status';
import styles from './SubmissionWorkflow.module.css';

export const SubmissionAttachmentPicker: React.FC<{
  files: File[];
  onChange: (files: File[]) => void;
  disabled?: boolean;
}> = ({ files, onChange, disabled = false }) => {
  const input = useRef<HTMLInputElement>(null);
  const [errors, setErrors] = useState<string[]>([]);

  const addFiles = (incoming: File[]) => {
    const nextFiles = dedupeSubmissionFiles([...files, ...incoming]);
    const nextErrors = validateSubmissionFiles(nextFiles);
    setErrors(nextErrors);
    if (nextErrors.length === 0) onChange(nextFiles);
  };

  return (
    <div>
      <div className={styles.editorRow}>
        <Button
          size="sm"
          variant="ghost"
          disabled={disabled || files.length >= SUBMISSION_MAX_FILES}
          onClick={() => input.current?.click()}
        >
          <FileUp size={14} /> Attach {files.length ? `(${files.length})` : ''}
        </Button>
        <input
          ref={input}
          hidden
          type="file"
          multiple
          accept={SUBMISSION_FILE_ACCEPT}
          onChange={(event) => {
            addFiles(Array.from(event.target.files ?? []));
            event.target.value = '';
          }}
        />
      </div>

      {files.length > 0 && (
        <div className={styles.fileChips}>
          {files.map((file, index) => (
            <span
              className={styles.fileChip}
              key={`${file.name}-${file.size}-${file.lastModified}-${index}`}
            >
              {file.name} ({formatFileSize(file.size)})
              <button
                type="button"
                className={styles.fileRemove}
                aria-label={`Remove ${file.name}`}
                disabled={disabled}
                onClick={() => onChange(files.filter((_, i) => i !== index))}
              >
                <X size={12} />
              </button>
            </span>
          ))}
        </div>
      )}

      <div className={styles.helperText}>
        Up to {SUBMISSION_MAX_FILES} files, 100 MB each and 300 MB total.
        Unsupported types are rejected before upload.
      </div>
      {errors.length > 0 && (
        <div className={styles.errorText} role="alert">
          {errors.map((error) => (
            <div key={error}>{error}</div>
          ))}
        </div>
      )}
    </div>
  );
};
