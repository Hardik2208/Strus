import React, { useEffect, useId, useRef, useState } from "react";
import {
  AlertTriangle,
  RotateCcw,
  ShieldOff,
  X,
} from "lucide-react";

import { Button } from "../../../../components/ui/Button";
import { StatusBadge } from "../../../../components/ui/StatusBadge";
import {
  formatUserStatus,
  getUserDisplayName,
  getUserStatusTone,
  getUserActionErrorMessage,
  isActionSubmittable,
} from "../admin-users-view-model";
import type { AdminUserListItem } from "../types/admin-user.types";
import styles from "./UserActionDialog.module.css";

export type UserAction = "suspend" | "reactivate";

export interface UserActionDialogProps {
  action: UserAction;
  user: AdminUserListItem;
  onCancel: () => void;
  onConfirm: (reason: string) => Promise<void>;
}

const ACTION_COPY: Record<
  UserAction,
  {
    title: string;
    eyebrow: string;
    confirmLabel: string;
    submittingLabel: string;
    description: string;
  }
> = {
  suspend: {
    title: "Suspend this user?",
    eyebrow: "Account suspension",
    confirmLabel: "Suspend user",
    submittingLabel: "Suspending…",
    description:
      "The user will immediately lose access to Strus. Every active session is revoked, connected devices are signed out, and the user cannot sign in or refresh tokens until an administrator reactivates the account.",
  },
  reactivate: {
    title: "Reactivate this user?",
    eyebrow: "Account reactivation",
    confirmLabel: "Reactivate user",
    submittingLabel: "Reactivating…",
    description:
      "The user will be able to sign in again with their existing credentials. Previously revoked sessions are not restored, so every device must authenticate again.",
  },
};

export const UserActionDialog: React.FC<
  UserActionDialogProps
> = ({ action, user, onCancel, onConfirm }) => {
  const [reason, setReason] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const reasonId = useId();
  const copy = ACTION_COPY[action];
  const canSubmit = isActionSubmittable(reason, isSubmitting);

  useEffect(() => {
    textareaRef.current?.focus();
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isSubmitting) {
        onCancel();
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isSubmitting, onCancel]);

  const handleSubmit = async (
    event: React.FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();

    if (!canSubmit) {
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      await onConfirm(reason.trim());
    } catch (submitError) {
      setError(getUserActionErrorMessage(submitError));
    } finally {
      setIsSubmitting(false);
    }
  };

  const Icon = action === "suspend" ? ShieldOff : RotateCcw;

  return (
    <div
      className={styles.overlay}
      role="presentation"
      onMouseDown={(event) => {
        if (
          event.target === event.currentTarget &&
          !isSubmitting
        ) {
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
          className={styles.close}
          onClick={onCancel}
          disabled={isSubmitting}
          aria-label="Close dialog"
        >
          <X size={18} />
        </button>

        <div className={styles.icon} aria-hidden="true">
          <Icon size={22} />
        </div>

        <p className={styles.eyebrow}>{copy.eyebrow}</p>
        <h2 id={`${reasonId}-title`}>{copy.title}</h2>

        <div className={styles.target}>
          <div>
            <strong>{getUserDisplayName(user)}</strong>
            <span>{user.email}</span>
          </div>

          <StatusBadge tone={getUserStatusTone(user.status)}>
            {formatUserStatus(user.status)}
          </StatusBadge>
        </div>

        <p
          className={styles.description}
          id={`${reasonId}-description`}
        >
          {copy.description}
        </p>

        <form onSubmit={handleSubmit} className={styles.form}>
          <label className={styles.label} htmlFor={reasonId}>
            Administrative reason
          </label>

          <textarea
            ref={textareaRef}
            id={reasonId}
            className={styles.textarea}
            value={reason}
            onChange={(event) => {
              setReason(event.target.value);
              if (error) {
                setError(null);
              }
            }}
            maxLength={500}
            rows={4}
            required
            disabled={isSubmitting}
            placeholder="Explain why this account status is changing."
          />

          <div className={styles.reasonMeta}>
            <span>Recorded in the platform audit log.</span>
            <span>{reason.length}/500</span>
          </div>

          {error && (
            <div className={styles.error} role="alert">
              <AlertTriangle size={16} />
              <span>{error}</span>
            </div>
          )}

          <div className={styles.actions}>
            <Button
              variant="outline"
              type="button"
              onClick={onCancel}
              disabled={isSubmitting}
            >
              Cancel
            </Button>

            <Button
              type="submit"
              variant={
                action === "suspend" ? "danger" : "primary"
              }
              disabled={!canSubmit}
            >
              {isSubmitting
                ? copy.submittingLabel
                : copy.confirmLabel}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};
