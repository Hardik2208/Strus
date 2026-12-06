import React, { useCallback, useEffect, useState } from 'react';
import {
  Download,
  FileText,
  Image as ImageIcon,
  LoaderCircle,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import toast from 'react-hot-toast';

import { Button } from '../../../components/ui/Button';
import { isSafeHttpsUrl } from '../../../lib/security/safe-url';
import { communicationService } from '../api/communication.service';
import type { MessageAttachment } from '../types/communication.types';
import {
  communicationErrorMessage,
  formatFileSize,
} from '../utils/communication';

interface Props {
  attachment: MessageAttachment;
  messageId: string;
}

export const MessageAttachmentItem: React.FC<Props> = ({
  attachment,
  messageId,
}) => {
  const [signedUrl, setSignedUrl] = useState<string | null>(
    null
  );
  const [urlLoading, setUrlLoading] = useState(false);
  const [urlError, setUrlError] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [previewError, setPreviewError] = useState(false);

  const fileName =
    attachment.originalFileName ||
    attachment.fileName ||
    'Attachment';

  const isImage = attachment.mimeType.startsWith('image/');
  const isPdf = attachment.mimeType === 'application/pdf';
  const canPreview = isImage || isPdf;

  const loadSecureUrl = useCallback(async () => {
    setSignedUrl(null);
    setUrlLoading(true);
    setUrlError(false);

    try {
      const response =
        await communicationService.getAttachmentAccessUrl(
          messageId,
          attachment.id
        );

      if (!isSafeHttpsUrl(response.data.url)) {
        setUrlError(true);
        toast.error('Unable to open this attachment.');
        return;
      }

      setSignedUrl(response.data.url);
      setPreviewError(false);
    } catch (error) {
      setUrlError(true);
      toast.error(
        communicationErrorMessage(
          error,
          'Unable to open this attachment.'
        )
      );
    } finally {
      setUrlLoading(false);
    }
  }, [attachment.id, messageId]);

  // Always resolve through the authorized signed-URL endpoint. The legacy
  // stored URL field is intentionally ignored: it may contain a permanent
  // public Cloudinary URL that bypasses authorization.
  useEffect(() => {
    void loadSecureUrl();
  }, [loadSecureUrl]);

  const resolvedUrl = isSafeHttpsUrl(signedUrl)
    ? signedUrl
    : null;

  const downloadFile = async () => {
    if (!resolvedUrl) {
      toast.error(
        'This attachment is unavailable. Try re-opening it.'
      );
      return;
    }

    try {
      setDownloading(true);

      const response = await fetch(resolvedUrl);

      if (!response.ok) {
        throw new Error('Unable to download attachment.');
      }

      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);

      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = fileName;

      document.body.appendChild(link);
      link.click();
      link.remove();

      window.setTimeout(() => {
        URL.revokeObjectURL(objectUrl);
      }, 1000);
    } catch {
      toast.error(
        'Download failed. The signed link may have expired; reopen the attachment and try again.'
      );
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div
      style={{
        marginTop: 10,
        padding: 10,
        maxWidth: 420,
        border: '1px solid var(--color-border)',
        borderRadius: 'var(--radius-md)',
        background: 'var(--color-surface)',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
        }}
      >
        {isImage ? (
          <ImageIcon size={22} />
        ) : (
          <FileText size={22} />
        )}

        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              fontSize: 'var(--text-sm)',
              fontWeight: 600,
              overflowWrap: 'anywhere',
            }}
          >
            {fileName}
          </div>

          <div
            style={{
              fontSize: 'var(--text-xs)',
              color: 'var(--color-text-secondary)',
              marginTop: 3,
            }}
          >
            {attachment.mimeType} ·{' '}
            {attachment.fileSize !== undefined
              ? formatFileSize(attachment.fileSize)
              : 'Size unavailable'}
          </div>
        </div>

        <Button
          variant="ghost"
          size="sm"
          onClick={() => void downloadFile()}
          disabled={downloading || urlLoading}
        >
          {downloading || urlLoading ? (
            <LoaderCircle size={15} />
          ) : (
            <Download size={15} />
          )}
          {downloading
            ? 'Downloading…'
            : urlLoading
              ? 'Preparing…'
              : 'Download'}
        </Button>
      </div>

      {canPreview && resolvedUrl && !previewError && (
        <div
          style={{
            marginTop: 10,
            borderRadius: 'var(--radius-md)',
            overflow: 'hidden',
            background: 'var(--color-surface-subtle)',
          }}
        >
          {isImage ? (
            <img
              src={resolvedUrl}
              alt={fileName}
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => setPreviewError(true)}
              style={{
                display: 'block',
                width: '100%',
                maxHeight: 320,
                objectFit: 'contain',
              }}
            />
          ) : (
            <iframe
              src={resolvedUrl}
              title={fileName}
              referrerPolicy="no-referrer"
              onError={() => setPreviewError(true)}
              style={{
                width: '100%',
                height: 360,
                border: 0,
                display: 'block',
              }}
            />
          )}
        </div>
      )}

      {canPreview && previewError && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            marginTop: 10,
            color: 'var(--color-text-secondary)',
            fontSize: 'var(--text-xs)',
          }}
        >
          <AlertCircle size={16} />
          Preview unavailable. You can still download this file.
        </div>
      )}

      {!resolvedUrl && !urlLoading && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            marginTop: 10,
            color: 'var(--color-text-secondary)',
            fontSize: 'var(--text-xs)',
          }}
        >
          <AlertCircle size={16} />
          {urlError
            ? 'Secure link unavailable.'
            : 'Preparing secure link…'}

          {urlError && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void loadSecureUrl()}
            >
              <RefreshCw size={14} />
              Retry
            </Button>
          )}
        </div>
      )}
    </div>
  );
};
