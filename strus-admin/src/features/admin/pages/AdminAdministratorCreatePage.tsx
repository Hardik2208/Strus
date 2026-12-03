import React, { useState } from "react";
import { AlertTriangle, Mail, ShieldCheck, UserPlus } from "lucide-react";
import { useNavigate } from "react-router-dom";

import { Button } from "../../../components/ui/Button";
import { Card } from "../../../components/ui/Card";
import { ErrorState } from "../../../components/ui/ErrorState";
import { Input } from "../../../components/ui/Input";
import { PageHeader } from "../../../components/ui/PageHeader";
import { RouteLoading } from "../../../components/ui/RouteLoading";
import { StatusBadge } from "../../../components/ui/StatusBadge";
import {
  formatAdministratorDate,
  formatAdministratorRole,
  formatAdministratorStatus,
  getAdministratorActionErrorMessage,
  getAdministratorDisplayName,
  getAdministratorInitials,
  getAdministratorStatusTone,
  isActionSubmittable,
  type PlatformAdminListItem,
} from "../platform-admin-management-view-model";
import {
  PLATFORM_ADMIN_ROLE_LABELS,
} from "../types/platform-admin.types";
import {
  type PlatformAdminManagementRole,
} from "../types/platform-admin-management.types";
import type { PlatformAdminStatus } from "../types/platform-admin.types";
import { platformAdminManagementApi } from "../api/platform-admin-management.api";
import { useAdminAuthStore } from "../../auth/store/admin-auth.store";
import styles from "./AdminAdministratorCreatePage.module.css";

const ALLOWED_ROLES: PlatformAdminManagementRole[] = [
  "PLATFORM_ADMIN",
  "PLATFORM_REVIEWER",
];

interface CandidateUser {
  id: string;
  email: string;
  status: string;
  profile: {
    fullName: string | null;
    username: string | null;
    avatarUrl: string | null;
  } | null;
}

interface CandidateResult {
  user: CandidateUser;
  eligible: boolean;
  reason: string | null;
}

export const AdminAdministratorCreatePage: React.FC = () => {
  const admin = useAdminAuthStore((state) => state.admin);
  const navigate = useNavigate();

  const isPrimaryOwner = Boolean(admin?.isPrimaryOwner);

  const [email, setEmail] = useState("");
  const [role, setRole] = useState<PlatformAdminManagementRole>("PLATFORM_ADMIN");
  const [reason, setReason] = useState("");
  const [candidate, setCandidate] = useState<CandidateResult | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [created, setCreated] = useState<PlatformAdminListItem | null>(null);
  const [createError, setCreateError] = useState<string | null>(null);
  const [isLookupLoading, setIsLookupLoading] = useState(false);
  const [isCreating, setIsCreating] = useState(false);

  if (!admin) {
    return <RouteLoading />;
  }

  if (!isPrimaryOwner) {
    return (
      <div>
        <PageHeader
          eyebrow="Administrator management"
          title="Create administrator"
          description="Provision a new platform administrator account."
        />

        <ErrorState
          title="Administrator creation is not available"
          message="Only the designated primary platform owner can create administrator accounts."
        />
      </div>
    );
  }

  const canSubmit = isActionSubmittable(reason, isCreating) && Boolean(email.trim()) && Boolean(role);

  const handleLookup = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLookupError(null);
    setCandidate(null);

    try {
      setIsLookupLoading(true);
      const result = await platformAdminManagementApi.lookupCandidate(email.trim().toLowerCase());
      setCandidate(result);
    } catch (error) {
      setLookupError(getAdministratorActionErrorMessage(error));
    } finally {
      setIsLookupLoading(false);
    }
  };

  const handleCreate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setCreateError(null);

    try {
      setIsCreating(true);
      const result = await platformAdminManagementApi.create({
        email: email.trim().toLowerCase(),
        role,
        reason: reason.trim(),
      });
      setCreated(result);
      setEmail("");
      setReason("");
      setCandidate(null);
    } catch (error) {
      setCreateError(getAdministratorActionErrorMessage(error));
    } finally {
      setIsCreating(false);
    }
  };

  const handleCreateAnother = () => {
    setCreated(null);
    setEmail("");
    setRole("PLATFORM_ADMIN");
    setReason("");
    setCandidate(null);
    setCreateError(null);
    setLookupError(null);
  };

  const handleViewCreated = () => {
    if (created) {
      navigate(`/administrators/${created.id}`);
    }
  };

  const renderAvatar = (user: CandidateUser | PlatformAdminListItem["user"]) => {
    if ("profile" in user && user.profile?.avatarUrl) {
      return <img src={user.profile.avatarUrl} alt="" />;
    }
    return getAdministratorInitials({
      id: user.id,
      userId: user.id,
      role: "PLATFORM_ADMIN",
      status: "ACTIVE",
      isPrimaryOwner: false,
      createdById: null,
      suspendedAt: null,
      revokedAt: null,
      lastRoleChangedAt: null,
      createdAt: "",
      updatedAt: "",
      user: {
        id: user.id,
        email: user.email,
        status: "ACTIVE",
        verificationLevel: "EMAIL",
        profileCompleted: false,
        lastLoginAt: null,
        createdAt: "",
        deletedAt: null,
        profile: "profile" in user ? user.profile : null,
      },
    } as PlatformAdminListItem);
  };

  const renderDisplayName = (user: CandidateUser | PlatformAdminListItem["user"]) => {
    return getAdministratorDisplayName({
      id: user.id,
      userId: user.id,
      role: "PLATFORM_ADMIN",
      status: "ACTIVE",
      isPrimaryOwner: false,
      createdById: null,
      suspendedAt: null,
      revokedAt: null,
      lastRoleChangedAt: null,
      createdAt: "",
      updatedAt: "",
      user: {
        id: user.id,
        email: user.email,
        status: "ACTIVE",
        verificationLevel: "EMAIL",
        profileCompleted: false,
        lastLoginAt: null,
        createdAt: "",
        deletedAt: null,
        profile: "profile" in user ? user.profile : null,
      },
    } as unknown as PlatformAdminListItem);
  };

  return (
    <div className={styles.page}>
      <PageHeader
        eyebrow="Administrator management"
        title="Create administrator"
        description="Provision a new platform administrator account from an existing Strus user. The account must be active and not already an administrator."
      />

      {!created ? (
        <>
          <Card className={styles.lookupCard}>
            <div className={styles.cardHeader}>
              <span className={styles.icon} aria-hidden="true">
                <Mail size={20} />
              </span>
              <div>
                <h2>Find an existing user</h2>
                <p>
                  Enter the email address of a registered Strus user to review
                  their eligibility for administrator provisioning.
                </p>
              </div>
            </div>

            <form onSubmit={handleLookup} className={styles.lookupForm}>
              <Input
                label="Email address"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="user@strus.example"
                error={lookupError ? lookupError : undefined}
                disabled={isLookupLoading}
              />

              <div className={styles.actions}>
                <Button
                  type="submit"
                  variant="primary"
                  disabled={!email.trim() || isLookupLoading}
                >
                  {isLookupLoading ? "Looking up…" : "Review user"}
                </Button>
              </div>
            </form>

            {lookupError && (
              <div className={styles.errorAlert} role="alert">
                <AlertTriangle size={16} />
                <span>{lookupError}</span>
              </div>
            )}
          </Card>

          {candidate && (
            <Card className={styles.candidateCard}>
              <div className={styles.cardHeader}>
                <span className={styles.icon} aria-hidden="true">
                  <UserPlus size={20} />
                </span>
                <div>
                  <h2>Review identity</h2>
                  <p>
                    Confirm the target user before provisioning administrator
                    access.
                  </p>
                </div>
              </div>

              <div className={styles.candidateDetail}>
                <div className={styles.avatar}>{renderAvatar(candidate.user)}</div>

                <div className={styles.identity}>
                  <strong>{renderDisplayName(candidate.user)}</strong>
                  <span>{candidate.user.email}</span>
                  <span className={styles.meta}>
                    Account status: {candidate.user.status}
                  </span>
                </div>
              </div>

              {!candidate.eligible && (
                <div className={styles.ineligibleBanner} role="alert">
                  <AlertTriangle size={16} />
                  <span>{candidate.reason}</span>
                </div>
              )}

              <form onSubmit={handleCreate} className={styles.createForm}>
                <label className={styles.roleLabel}>
                  <span>Administrator role</span>
                  <select
                    value={role}
                    onChange={(event) =>
                      setRole(event.target.value as PlatformAdminManagementRole)
                    }
                    disabled={isCreating || !candidate.eligible}
                  >
                    {ALLOWED_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {PLATFORM_ADMIN_ROLE_LABELS[r]}
                      </option>
                    ))}
                  </select>
                  <span className={styles.roleHint}>
                    Super administrator cannot be assigned through this form.
                  </span>
                </label>

                <Input
                  label="Administrative reason"
                  type="text"
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  placeholder="Why is this user being provisioned as an administrator?"
                  maxLength={500}
                  disabled={isCreating || !candidate.eligible}
                />

                <div className={styles.actions}>
                  <Button
                    type="submit"
                    variant="primary"
                    disabled={
                      !canSubmit ||
                      !candidate.eligible ||
                      isCreating
                    }
                  >
                    {isCreating ? "Provisioning…" : "Create administrator"}
                  </Button>
                </div>
              </form>

              {createError && (
                <div className={styles.errorAlert} role="alert">
                  <AlertTriangle size={16} />
                  <span>{createError}</span>
                </div>
              )}
            </Card>
          )}
        </>
      ) : (
        <Card className={styles.successCard}>
          <div className={styles.cardHeader}>
            <span className={styles.icon} aria-hidden="true">
              <ShieldCheck size={20} />
            </span>
            <div>
              <h2>Administrator provisioned</h2>
              <p>
                The new platform administrator account has been created and the
                action has been recorded in the audit log.
              </p>
            </div>
          </div>

          <div className={styles.createdDetail}>
            <div className={styles.avatar}>{renderAvatar(created.user)}</div>

            <div className={styles.identity}>
              <strong>{renderDisplayName(created.user)}</strong>
              <span>{created.user.email}</span>
              <span className={styles.meta}>
                Administrator ID: {created.id}
              </span>
            </div>
          </div>

          <div className={styles.createdMeta}>
            <div className={styles.metaItem}>
              <span className={styles.metaLabel}>Role</span>
              <span className={styles.metaValue}>
                {formatAdministratorRole(created.role)}
              </span>
            </div>

            <div className={styles.metaItem}>
              <span className={styles.metaLabel}>Status</span>
              <StatusBadge
                tone={getAdministratorStatusTone(created.status as PlatformAdminStatus)}
              >
                {formatAdministratorStatus(created.status as PlatformAdminStatus)}
              </StatusBadge>
            </div>

            <div className={styles.metaItem}>
              <span className={styles.metaLabel}>Provisioned</span>
              <span className={styles.metaValue}>
                {formatAdministratorDate(created.createdAt)}
              </span>
            </div>
          </div>

          <div className={styles.actions}>
            <Button type="button" variant="outline" onClick={handleCreateAnother}>
              Create another administrator
            </Button>
            <Button type="button" onClick={handleViewCreated}>
              View administrator
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
};
