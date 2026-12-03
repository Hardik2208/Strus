import React from 'react';
import { Download, RefreshCw } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { Modal } from '../../../components/ui/Modal';
import { useProjectAsset } from '../hooks/useExecutionQueries';
import { formatAssetFileSize } from '../utils/asset-validation';

export const ProjectAssetDetailDialog: React.FC<{
  projectId: string;
  assetId: string | null;
  onClose: () => void;
  onOpenFile: (assetId: string, fileId: string, filename: string) => void;
}> = ({ projectId, assetId, onClose, onOpenFile }) => {
  const detail = useProjectAsset(projectId, assetId ?? '', Boolean(assetId));

  if (!assetId) return null;

  return (
    <Modal isOpen onClose={onClose} title="Project asset">
      {detail.isLoading ? (
        <p role="status">Loading asset details…</p>
      ) : detail.isError ? (
        <div>
          <p>Unable to load asset details.</p>
          <Button size="sm" variant="outline" onClick={() => detail.refetch()}>
            <RefreshCw size={14} /> Retry
          </Button>
        </div>
      ) : detail.data ? (
        <>
          <p style={{ color: 'var(--color-text-secondary)', marginTop: 0 }}>
            Shared by {detail.data.createdBy?.name || 'the project client'} on{' '}
            {new Date(detail.data.createdAt).toLocaleString()}.
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {detail.data.files.map((file) => (
              <div
                key={file.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  gap: 12,
                  alignItems: 'center',
                  borderBottom: '1px solid var(--color-border)',
                  paddingBottom: 8,
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 'var(--text-sm)', fontWeight: 600 }}>
                    {file.originalName}
                  </div>
                  <div style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)' }}>
                    {file.mimeType} · {formatAssetFileSize(file.size)}
                    {file.deliveryMode === 'public' && (
                      <> · legacy public resource</>
                    )}
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`Open ${file.originalName}`}
                  onClick={() => onOpenFile(assetId, file.id, file.originalName)}
                >
                  <Download size={14} />
                </Button>
              </div>
            ))}
          </div>
          {detail.data.visibleToParticipants?.length ? (
            <p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-secondary)' }}>
              Visibility is fixed at creation:{' '}
              {detail.data.visibleToParticipants
                .map((visibility) => visibility.participantName || 'Professional')
                .join(', ')}
              .
            </p>
          ) : null}
        </>
      ) : null}
    </Modal>
  );
};
