import React from 'react';
import { Modal } from '../../../components/ui/Modal';
import { Button } from '../../../components/ui/Button';
import type { ProjectAsset } from '../types/execution.types';

export const AssetDeleteDialog: React.FC<{
  asset: ProjectAsset | null;
  isPending: boolean;
  onClose: () => void;
  onConfirm: () => void;
}> = ({ asset, isPending, onClose, onConfirm }) => {
  if (!asset) return null;

  return (
    <Modal isOpen onClose={onClose} title="Delete project asset?">
      <p style={{ marginTop: 0, color: 'var(--color-text-secondary)' }}>
        This removes the asset from project views and records a deletion in the
        execution audit trail. It is a soft delete: stored files are retained
        and cannot be restored through the UI.
      </p>
      <div
        style={{
          background: 'var(--color-surface-subtle)',
          borderRadius: 'var(--radius-md)',
          padding: 12,
          marginBottom: 20,
        }}
      >
        <strong>{asset.fileCount} file{asset.fileCount === 1 ? '' : 's'}</strong>
        <ul style={{ margin: '8px 0 0', paddingLeft: 18 }}>
          {asset.files.map((file) => (
            <li key={file.id} style={{ fontSize: 'var(--text-sm)' }}>
              {file.originalName}
            </li>
          ))}
        </ul>
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
        <Button variant="outline" onClick={onClose} disabled={isPending}>
          Cancel
        </Button>
        <Button
          onClick={onConfirm}
          disabled={isPending}
          style={{ color: 'var(--color-danger, #b91c1c)' }}
        >
          {isPending ? 'Deleting…' : 'Delete asset'}
        </Button>
      </div>
    </Modal>
  );
};
