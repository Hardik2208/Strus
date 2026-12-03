import React, { useMemo, useRef, useState } from 'react';
import {
  Download,
  Eye,
  FileUp,
  FolderOpen,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { Button } from '../../../components/ui/Button';
import { openSafeUrl } from '../../../lib/security/safe-url';
import { Card } from '../../../components/ui/Card';
import { useAgreementParticipants } from '../../agreement/hooks/useAgreementQueries';
import { useProjectAssets, useProjectAudits } from '../hooks/useExecutionQueries';
import {
  useAddAssetFiles,
  useCreateAsset,
  useDeleteAsset,
} from '../hooks/useExecutionMutations';
import { executionService } from '../api/execution.service';
import type { ProjectAsset } from '../types/execution.types';
import {
  formatAssetFileSize,
  validateAssetFiles,
} from '../utils/asset-validation';
import { AssetDeleteDialog } from './AssetDeleteDialog';
import { ProjectAssetDetailDialog } from './ProjectAssetDetailDialog';

const showMutationError = (error: any, fallback: string) => {
  toast.error(error?.message ?? fallback);
};

const participantName = (participant: any) => {
  const profile = participant?.profile ?? participant?.user?.profile;
  if (!profile) return 'Professional';
  return `${profile.firstName ?? ''} ${profile.lastName ?? ''}`.trim() ||
    profile.username ||
    'Professional';
};

export const ProjectAssetsPanel: React.FC<{
  projectId: string;
  isCreator: boolean;
}> = ({ projectId, isCreator }) => {
  const fileInput = useRef<HTMLInputElement>(null);
  const addFileInput = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [addingToAssetId, setAddingToAssetId] = useState<string | null>(null);
  const [selectedOverride, setSelectedOverride] = useState<string[] | null>(null);
  const [deletingAsset, setDeletingAsset] = useState<ProjectAsset | null>(null);
  const [viewingAssetId, setViewingAssetId] = useState<string | null>(null);

  const participantsQuery = useAgreementParticipants(
    projectId,
    'PROFESSIONALS_ASSIGNED'
  );
  const assets = useProjectAssets(projectId);
  const audits = useProjectAudits(projectId);
  const createAsset = useCreateAsset(projectId);
  const addFiles = useAddAssetFiles(projectId);
  const removeAsset = useDeleteAsset(projectId);

  const acceptedProfessionals = useMemo(
    () =>
      (participantsQuery.data?.participants ?? []).filter(
        (p: any) =>
          p.role === 'PROFESSIONAL' && p.invitationStatus === 'ACCEPTED'
      ),
    [participantsQuery.data]
  );
  const defaultSelection = useMemo(
    () => acceptedProfessionals.map((p: any) => p.id as string),
    [acceptedProfessionals]
  );
  const selectedParticipants = selectedOverride ?? defaultSelection;

  const toggleParticipant = (id: string) => {
    setSelectedOverride(
      selectedParticipants.includes(id)
        ? selectedParticipants.filter((value) => value !== id)
        : [...selectedParticipants, id]
    );
  };

  const handleOpenAssetFile = async (
    assetId: string,
    fileId: string,
    filename: string
  ) => {
    try {
      const response =
        await executionService.getAssetFileAccessUrl(
          projectId,
          assetId,
          fileId
        );
      if (!openSafeUrl(response.data.url)) {
        toast.error('This asset URL is not safe to open.');
      }
    } catch (error) {
      showMutationError(error, `Unable to open ${filename}.`);
    }
  };

  const handleCreate = async () => {
    const errors = validateAssetFiles(files);
    if (errors.length > 0) {
      toast.error(errors[0]);
      return;
    }
    if (selectedParticipants.length === 0) {
      toast.error('Select at least one professional to share with.');
      return;
    }
    try {
      await createAsset.mutateAsync({
        files,
        participantIds: selectedParticipants,
      });
      setFiles([]);
      if (fileInput.current) fileInput.current.value = '';
      toast.success('Project asset shared.');
    } catch (error) {
      showMutationError(error, 'Unable to share the project asset.');
    }
  };

  const handleAddFiles = async () => {
    if (!addingToAssetId) return;
    const pending = addFileInput.current?.files
      ? Array.from(addFileInput.current.files)
      : [];
    const target = assets.data?.find(
      (asset) => asset.id === addingToAssetId
    );
    const errors = validateAssetFiles(
      pending,
      (target?.files ?? []).map((file) => file.originalName)
    );
    if (errors.length > 0) {
      toast.error(errors[0]);
      return;
    }
    try {
      await addFiles.mutateAsync({ assetId: addingToAssetId, files: pending });
      setAddingToAssetId(null);
      if (addFileInput.current) addFileInput.current.value = '';
      toast.success('Files added to the asset.');
    } catch (error) {
      showMutationError(error, 'Unable to add files to the asset.');
    }
  };

  const handleDelete = async () => {
    if (!deletingAsset) return;
    try {
      await removeAsset.mutateAsync(deletingAsset.id);
      setDeletingAsset(null);
      toast.success('Asset deleted.');
    } catch (error) {
      showMutationError(error, 'Unable to delete the asset.');
    }
  };

  return (
    <Card style={{ padding: 'var(--space-20)' }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          gap: 16,
          alignItems: 'start',
          marginBottom: 16,
        }}
      >
        <div>
          <h3 style={{ margin: 0 }}>Project assets</h3>
          <p
            style={{
              color: 'var(--color-text-secondary)',
              fontSize: 'var(--text-sm)',
              marginTop: 4,
            }}
          >
            Files shared with the professionals assigned to this project.
            Visibility is fixed when an asset is shared.
          </p>
        </div>
        {isCreator && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => fileInput.current?.click()}
          >
            <FileUp size={15} /> Add files
          </Button>
        )}
      </div>

      <input
        hidden
        ref={fileInput}
        type="file"
        multiple
        onChange={(event) =>
          setFiles((current) => [
            ...current,
            ...Array.from(event.target.files ?? []),
          ])
        }
      />

      {isCreator && participantsQuery.isError && (
        <div style={{ fontSize: 'var(--text-sm)', marginBottom: 12 }}>
          Unable to load professionals.{' '}
          <Button
            size="sm"
            variant="ghost"
            onClick={() => participantsQuery.refetch()}
          >
            <RefreshCw size={14} /> Retry
          </Button>
        </div>
      )}

      {isCreator && files.length > 0 && (
        <div
          style={{
            background: 'var(--color-surface-subtle)',
            padding: 12,
            borderRadius: 'var(--radius-md)',
            marginBottom: 16,
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: 'var(--text-sm)',
              fontWeight: 600,
            }}
          >
            <span>
              {files.length} file{files.length === 1 ? '' : 's'} ready to share
            </span>
            <Button
              size="sm"
              onClick={handleCreate}
              disabled={createAsset.isPending}
            >
              {createAsset.isPending ? 'Uploading…' : 'Share with selected professionals'}
            </Button>
          </div>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '8px 16px',
              marginTop: 10,
            }}
          >
            {acceptedProfessionals.map((participant: any) => (
              <label
                key={participant.id}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 'var(--text-xs)',
                }}
              >
                <input
                  type="checkbox"
                  checked={selectedParticipants.includes(participant.id)}
                  onChange={() => toggleParticipant(participant.id)}
                />
                {participantName(participant)}
              </label>
            ))}
          </div>
          <div
            style={{
              display: 'flex',
              gap: 8,
              flexWrap: 'wrap',
              marginTop: 8,
            }}
          >
            {files.map((file, index) => (
              <span key={`${file.name}-${index}`} style={{ fontSize: 'var(--text-xs)' }}>
                {file.name} ({formatAssetFileSize(file.size)}){' '}
                <button
                  type="button"
                  aria-label={`Remove ${file.name}`}
                  onClick={() =>
                    setFiles((all) => all.filter((_, i) => i !== index))
                  }
                  style={{ background: 'none', border: 'none', cursor: 'pointer' }}
                >
                  <X size={12} />
                </button>
              </span>
            ))}
          </div>
        </div>
      )}

      {assets.isLoading ? (
        <p style={{ color: 'var(--color-text-secondary)' }} role="status">
          Loading assets…
        </p>
      ) : assets.isError ? (
        <div style={{ color: 'var(--color-text-secondary)' }} role="alert">
          Unable to load project assets.{' '}
          <Button size="sm" variant="outline" onClick={() => assets.refetch()}>
            <RefreshCw size={14} /> Retry
          </Button>
        </div>
      ) : assets.data?.length ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {assets.data.map((asset) => (
            <div
              key={asset.id}
              style={{
                border: '1px solid var(--color-border)',
                padding: 12,
                borderRadius: 'var(--radius-md)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: 'var(--text-sm)' }}>
                  {asset.fileCount} file{asset.fileCount === 1 ? '' : 's'}
                </div>
                <div
                  style={{
                    display: 'flex',
                    gap: 10,
                    flexWrap: 'wrap',
                    marginTop: 4,
                  }}
                >
                  {asset.files.map((file) => (
                    <button
                      type="button"
                      key={file.id}
                      onClick={() =>
                        handleOpenAssetFile(asset.id, file.id, file.originalName)
                      }
                      style={{
                        fontSize: 'var(--text-xs)',
                        display: 'inline-flex',
                        gap: 4,
                        background: 'none',
                        border: 'none',
                        padding: 0,
                        cursor: 'pointer',
                        color: 'inherit',
                      }}
                    >
                      <Download size={12} /> {file.originalName}
                    </button>
                  ))}
                </div>
                {asset.visibleToParticipants?.length ? (
                  <div
                    style={{
                      fontSize: 'var(--text-xs)',
                      color: 'var(--color-text-tertiary)',
                      marginTop: 6,
                    }}
                  >
                    Visible to:{' '}
                    {asset.visibleToParticipants
                      .map((visibility) => visibility.participantName || 'Professional')
                      .join(', ')}
                    . Visibility is fixed at creation.
                  </div>
                ) : null}
              </div>
              <div style={{ display: 'flex', gap: 4 }}>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label="View asset details"
                  onClick={() => setViewingAssetId(asset.id)}
                >
                  <Eye size={15} />
                </Button>
                {isCreator && (
                  <>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label="Add files to asset"
                      onClick={() => {
                        setAddingToAssetId(asset.id);
                        addFileInput.current?.click();
                      }}
                    >
                      <FileUp size={15} />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label="Delete asset"
                      onClick={() => setDeletingAsset(asset)}
                      disabled={removeAsset.isPending}
                    >
                      <Trash2 size={15} />
                    </Button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div
          style={{
            textAlign: 'center',
            padding: 24,
            color: 'var(--color-text-secondary)',
          }}
        >
          <FolderOpen size={28} style={{ marginBottom: 8 }} />
          <div>No project assets have been shared yet.</div>
        </div>
      )}

      <input
        hidden
        ref={addFileInput}
        type="file"
        multiple
        onChange={(event) => {
          if (event.target.files?.length) {
            void handleAddFiles();
          }
        }}
      />

      <div
        style={{
          marginTop: 20,
          paddingTop: 16,
          borderTop: '1px solid var(--color-border)',
        }}
      >
        <div
          style={{
            fontSize: 'var(--text-xs)',
            fontWeight: 700,
            textTransform: 'uppercase',
            color: 'var(--color-text-muted)',
            marginBottom: 8,
          }}
        >
          Execution activity
        </div>
        {audits.isLoading ? (
          <span style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-secondary)' }}>
            Loading activity…
          </span>
        ) : audits.isError ? (
          <Button size="sm" variant="outline" onClick={() => audits.refetch()}>
            <RefreshCw size={14} /> Retry activity
          </Button>
        ) : audits.data?.length ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {audits.data.slice(0, 8).map((audit) => (
              <div
                key={audit.id}
                style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-secondary)' }}
              >
                {audit.action.replaceAll('_', ' ').toLowerCase()}{' '}
                <span style={{ color: 'var(--color-text-muted)' }}>
                  · {new Date(audit.createdAt).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <span style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-secondary)' }}>
            No execution activity yet.
          </span>
        )}
      </div>

      <AssetDeleteDialog
        asset={deletingAsset}
        isPending={removeAsset.isPending}
        onClose={() => setDeletingAsset(null)}
        onConfirm={handleDelete}
      />
      <ProjectAssetDetailDialog
        projectId={projectId}
        assetId={viewingAssetId}
        onClose={() => setViewingAssetId(null)}
        onOpenFile={handleOpenAssetFile}
      />
    </Card>
  );
};
