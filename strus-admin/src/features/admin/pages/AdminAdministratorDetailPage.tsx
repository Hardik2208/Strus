import React, { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  AlertTriangle,
  ChevronLeft,
  ShieldCheck,
  ShieldOff,
  RotateCcw,
} from "lucide-react";

import { Button } from "../../../components/ui/Button";
import { Card } from "../../../components/ui/Card";
import { ErrorState } from "../../../components/ui/ErrorState";
import { PageHeader } from "../../../components/ui/PageHeader";
import { RouteLoading } from "../../../components/ui/RouteLoading";
import { StatusBadge } from "../../../components/ui/StatusBadge";
import {
  formatAdministratorDate,
  formatAdministratorRole,
  formatAdministratorStatus,
  getAdministratorActionErrorMessage,
  getAdministratorActionAvailability,
  getAdministratorDisplayName,
  getAdministratorInitials,
  getAdministratorStatusTone,
  isActionSubmittable,
  type AdministratorActionAvailability,
  type PlatformAdminListItem,
} from "../platform-admin-management-view-model";
import { platformAdminManagementApi } from "../api/platform-admin-management.api";
import { useAdminAuthStore } from "../../auth/store/admin-auth.store";
import styles from "./AdminAdministratorDetailPage.module.css";

type ActionKind = "suspend" | "restore" | "revoke" | "regrant";

export const AdminAdministratorDetailPage: React.FC = () => {
  const admin = useAdminAuthStore((state) => state.admin);
  const { adminId } = useParams();
  const navigate = useNavigate();

  const isPrimaryOwner = Boolean(admin?.isPrimaryOwner);
  const [administrator, setAdministrator] = useState<PlatformAdminListItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{
    kind: ActionKind | null;
    administrator: PlatformAdminListItem | null;
  } | null>(null);

  useEffect(() => {
    if (!adminId) {
      return;
    }

    let active = true;

    platformAdminManagementApi
      .get(adminId)
      .then((result) => {
        if (!active) return;
        setAdministrator(result);
        setError(null);
      })
      .catch((fetchError) => {
        if (!active) return;
        setError(getAdministratorActionErrorMessage(fetchError));
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [adminId]);

  const availability: AdministratorActionAvailability = administrator
    ? getAdministratorActionAvailability(administrator, isPrimaryOwner)
    : {
        canChangeRole: false,
        canSuspend: false,
        canRestore: false,
        canRevoke: false,
        canRegrant: false,
        message: null,
      };

  if (!admin) {
    return <RouteLoading />;
  }

  if (!isPrimaryOwner) {
    return (
      <div>
        <PageHeader
          eyebrow="Administrator management"
          title="Administrator details"
          description="Inspect a platform administrator account."
        />

        <ErrorState
          title="Administrator details are not available"
          message="Only the designated primary platform owner can view administrator details."
        />
      </div>
    );
  }

  if (!adminId) {
    return (
      <div>
        <PageHeader
          eyebrow="Administrator management"
          title="Administrator details"
          description="Inspect a platform administrator account."
        />

        <ErrorState
          title="Administrator ID is required"
          message="No administrator ID was provided in the URL."
        />
      </div>
    );
  }

  if (loading) {
    return <RouteLoading />;
  }

  if (error || !administrator) {
    return (
      <div>
        <PageHeader
          eyebrow="Administrator management"
          title="Administrator details"
          description="Inspect a platform administrator account."
        />

        <ErrorState
          title="Could not load administrator"
          message={error ?? "Administrator not found."}
          onRetry={() => {
            setLoading(true);
            setError(null);
            void (adminId
              ? platformAdminManagementApi
                  .get(adminId)
                  .then((result) => {
                    setAdministrator(result);
                    setLoading(false);
                  })
                  .catch((fetchError) => {
                    setError(getAdministratorActionErrorMessage(fetchError));
                    setLoading(false);
                  })
              : null);
          }}
        />
      </div>
    );
  }

  const handleOpenDialog = (kind: ActionKind) => {
    setDialog({ kind, administrator });
  };

  const handleCloseDialog = () => {
    setDialog(null);
  };

  const handleActionConfirm = async (kind: ActionKind, reason: string) => {
    if (!administrator) return;

    try {
      switch (kind) {
        case "suspend":
          await platformAdminManagementApi.suspend(administrator.id, reason);
          break;
        case "restore":
          await platformAdminManagementApi.restore(administrator.id, reason);
          break;
        case "revoke":
          await platformAdminManagementApi.revoke(administrator.id, reason);
          break;
        case "regrant":
          await platformAdminManagementApi.regrant(administrator.id, {
            role: administrator.role,
            reason,
          });
          break;
      }

      setDialog(null);

      // Refresh the detail to reflect the new status.
      const updated = await platformAdminManagementApi.get(administrator.id);
      setAdministrator(updated);
    } catch (error) {
      setError(getAdministratorActionErrorMessage(error));
    }
  };

  const actionConfig: Record<
    ActionKind,
    {
      title: string;
      eyebrow: string;
      confirmLabel: string;
      submittingLabel: string;
      description: string;
      buttonVariant: "primary" | "danger";
    }
  > = {
    suspend: {
      title: "Suspend this administrator?",
      eyebrow: "Administrator suspension",
      confirmLabel: "Suspend administrator",
      submittingLabel: "Suspending…",
      description:
        "The administrator will lose platform access immediately. All active sessions are revoked. The underlying user account is preserved and can be restored later.",
      buttonVariant: "danger",
    },
    restore: {
      title: "Restore this administrator?",
      eyebrow: "Administrator restoration",
      confirmLabel: "Restore administrator",
      submittingLabel: "Restoring…",
      description:
        "The administrator will regain platform access with their previous role and status. They can sign in again with their existing credentials.",
      buttonVariant: "primary",
    },
    revoke: {
      title: "Revoke administrator access?",
      eyebrow: "Administrator revocation",
      confirmLabel: "Revoke administrator",
      submittingLabel: "Revoking…",
      description:
        "Administrator privileges are removed. The underlying user account is preserved as an ordinary Strus account. Access can be regranted later by the primary owner.",
      buttonVariant: "danger",
    },
    regrant: {
      title: "Regrant administrator access?",
      eyebrow: "Administrator regrant",
      confirmLabel: "Regrant administrator",
      submittingLabel: "Regranting…",
      description:
        "Administrator privileges are restored with the selected role. The administrator can sign in and exercise platform access again.",
      buttonVariant: "primary",
    },
  };

  const currentConfig = dialog?.kind
    ? actionConfig[dialog.kind]
    : null;

  return (
    <div className={styles.page}>
      <div className={styles.pageHeader}>
        <PageHeader
          eyebrow="Administrator management"
          title="Administrator details"
          description="Inspect a platform administrator account and manage its role and status."
        />

        <div className={styles.headerActions}>
          <Button
            type="button"
            variant="outline"
            onClick={() => navigate("/administrators")}
          >
            <ChevronLeft size={16} />
            Back to administrators
          </Button>
        </div>
      </div>

      <Card className={styles.detailCard}>
        <div className={styles.detailHeader}>
          <div className={styles.avatar}>
            {administrator.user.profile?.avatarUrl ? (
              <img src={administrator.user.profile.avatarUrl} alt="" />
            ) : (
              getAdministratorInitials(administrator)
            )}
          </div>

          <div className={styles.identity}>
            <strong>{getAdministratorDisplayName(administrator)}</strong>
            <span>{administrator.user.email}</span>
            <span className={styles.meta}>
              Administrator ID: {administrator.id}
            </span>
          </div>
        </div>

        <div className={styles.detailGrid}>
          <div className={styles.detailField}>
            <span className={styles.fieldLabel}>Role</span>
            <StatusBadge
              tone={
                administrator.role === "PLATFORM_SUPER_ADMIN"
                  ? ("info" as const)
                  : ("neutral" as const)
              }
            >
              {formatAdministratorRole(administrator.role)}
            </StatusBadge>
          </div>

          <div className={styles.detailField}>
            <span className={styles.fieldLabel}>Status</span>
            <StatusBadge
              tone={getAdministratorStatusTone(
                administrator.status as import("../types/platform-admin.types").PlatformAdminStatus
              )}
            >
              {formatAdministratorStatus(
                administrator.status as import("../types/platform-admin.types").PlatformAdminStatus
              )}
            </StatusBadge>
          </div>

          <div className={styles.detailField}>
            <span className={styles.fieldLabel}>Primary owner</span>
            <StatusBadge
              tone={administrator.isPrimaryOwner ? ("success" as const) : ("neutral" as const)}
            >
              {administrator.isPrimaryOwner ? "Yes" : "No"}
            </StatusBadge>
          </div>

          <div className={styles.detailField}>
            <span className={styles.fieldLabel}>Provisioned</span>
            <span className={styles.fieldValue}>
              {formatAdministratorDate(administrator.createdAt)}
            </span>
          </div>

          {administrator.suspendedAt && (
            <div className={styles.detailField}>
              <span className={styles.fieldLabel}>Suspended</span>
              <span className={styles.fieldValue}>
                {formatAdministratorDate(administrator.suspendedAt)}
              </span>
            </div>
          )}

          {administrator.revokedAt && (
            <div className={styles.detailField}>
              <span className={styles.fieldLabel}>Revoked</span>
              <span className={styles.fieldValue}>
                {formatAdministratorDate(administrator.revokedAt)}
              </span>
            </div>
          )}
        </div>

        <div className={styles.actionGroup}>
          <h3>Available actions</h3>

          {availability.canChangeRole && (
            <Button
              type="button"
              variant="outline"
              onClick={() => navigate(`/administrators/${administrator.id}/role`)}
            >
              Change role
            </Button>
          )}

          {availability.canSuspend && (
            <Button
              type="button"
              variant="danger"
              onClick={() => handleOpenDialog("suspend")}
            >
              Suspend administrator
            </Button>
          )}

          {availability.canRestore && (
            <Button
              type="button"
              variant="primary"
              onClick={() => handleOpenDialog("restore")}
            >
              Restore administrator
            </Button>
          )}

          {availability.canRevoke && (
            <Button
              type="button"
              variant="danger"
              onClick={() => handleOpenDialog("revoke")}
            >
              Revoke administrator
            </Button>
          )}

          {availability.canRegrant && (
            <Button
              type="button"
              variant="primary"
              onClick={() => handleOpenDialog("regrant")}
            >
              Regrant administrator
            </Button>
          )}

          {!availability.canChangeRole &&
            !availability.canSuspend &&
            !availability.canRestore &&
            !availability.canRevoke &&
            !availability.canRegrant && (
              <p className={styles.noActions}>
                {availability.message ?? "No actions are available for this administrator."}
              </p>
            )}
        </div>

        {error && (
          <div className={styles.errorAlert} role="alert">
            <AlertTriangle size={16} />
            <span>{error}</span>
          </div>
        )}
      </Card>

      {dialog && currentConfig && dialog.kind && (
        <AdminActionDialog
          kind={dialog.kind}
          administrator={administrator}
          config={currentConfig}
          onConfirm={handleActionConfirm}
          onCancel={handleCloseDialog}
        />
      )}
    </div>
  );
};

interface AdminActionDialogProps {
  kind: ActionKind;
  administrator: PlatformAdminListItem;
  config: {
    title: string;
    eyebrow: string;
    confirmLabel: string;
    submittingLabel: string;
    description: string;
    buttonVariant: "primary" | "danger";
  };
  onConfirm: (kind: ActionKind, reason: string) => void;
  onCancel: () => void;
}

function AdminActionDialog({
  kind,
  administrator,
  config,
  onConfirm,
  onCancel,
}: AdminActionDialogProps) {
  const [reason, setReason] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const reasonId = `admin-action-reason-${kind}`;

  const canSubmit = isActionSubmittable(reason, isSubmitting);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!canSubmit) return;

    setIsSubmitting(true);
    setDialogError(null);

    try {
      await onConfirm(kind, reason.trim());
    } catch (error) {
      setDialogError(getAdministratorActionErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  const Icon = kind === "suspend" || kind === "revoke" ? ShieldOff : RotateCcw;

  return (
    <div
      className={styles.dialogOverlay}
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !isSubmitting) {
          onCancel();
        }
      }}
    >
      <div
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${reasonId}-title`}
        aria-describedby={`${reasonId}-description`}
      >
        <button
          type="button"
          className={styles.dialogClose}
          onClick={onCancel}
          disabled={isSubmitting}
          aria-label="Close dialog"
        >
          <ShieldCheck size={18} />
        </button>

        <div className={styles.dialogIcon} aria-hidden="true">
          <Icon size={22} />
        </div>

        <p className={styles.dialogEyebrow}>{config.eyebrow}</p>
        <h2 id={`${reasonId}-title`}>{config.title}</h2>

        <div className={styles.dialogTarget}>
          <div>
            <strong>{getAdministratorDisplayName(administrator)}</strong>
            <span>{administrator.user.email}</span>
            <span className={styles.dialogMeta}>
              Current status: {formatAdministratorStatus(
                administrator.status as import("../types/platform-admin.types").PlatformAdminStatus
              )}
            </span>
          </div>
        </div>

        <p className={styles.dialogDescription} id={`${reasonId}-description`}>
          {config.description}
        </p>

        <form onSubmit={handleSubmit} className={styles.dialogForm}>
          <label className={styles.dialogLabel} htmlFor={reasonId}>
            Administrative reason
          </label>

          <textarea
            id={reasonId}
            className={styles.dialogTextarea}
            value={reason}
            onChange={(event) => {
              setReason(event.target.value);
              if (dialogError) setDialogError(null);
            }}
            maxLength={500}
            rows={4}
            required
            disabled={isSubmitting}
            placeholder="Explain why this administrator action is being taken."
          />

          <div className={styles.dialogReasonMeta}>
            <span>Recorded in the platform audit log.</span>
            <span>{reason.length}/500</span>
          </div>

          {dialogError && (
            <div className={styles.dialogError} role="alert">
              <AlertTriangle size={16} />
              <span>{dialogError}</span>
            </div>
          )}

          <div className={styles.dialogActions}>
            <Button
              type="button"
              variant="outline"
              onClick={onCancel}
              disabled={isSubmitting}
            >
              Cancel
            </Button>

            <Button
              type="submit"
              variant={config.buttonVariant}
              disabled={!canSubmit}
            >
              {isSubmitting ? config.submittingLabel : config.confirmLabel}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};
