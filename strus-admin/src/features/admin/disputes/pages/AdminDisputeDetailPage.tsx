import React, {
  useCallback,
  useEffect,
  useState,
} from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  FileText,
  FolderKanban,
  History,
  MessageSquare,
  Paperclip,
  Scale,
} from "lucide-react";
import { Link, useParams } from "react-router-dom";

import { Button } from "../../../../components/ui/Button";
import { Card } from "../../../../components/ui/Card";
import { ErrorState } from "../../../../components/ui/ErrorState";
import { PageHeader } from "../../../../components/ui/PageHeader";
import { RouteLoading } from "../../../../components/ui/RouteLoading";
import { StatusBadge } from "../../../../components/ui/StatusBadge";
import { getAdminErrorMessage } from "../../../../lib/api/api-error";
import { useAdminAuthStore } from "../../../auth/store/admin-auth.store";
import {
  canReadDisputes,
  formatBytes,
  formatDisputeDateTime,
  formatDisputeOrigin,
  formatDisputeStatus,
  getDisputeReviewAvailability,
  getDisputeStatusTone,
  getDisputeUserDisplayName,
  getDisputeUserInitials,
} from "../admin-disputes-view-model";
import { adminDisputesApi } from "../api/admin-disputes.api";
import type {
  AdminDisputeAttachment,
  AdminDisputeDetail,
  AdminDisputeSubmission,
} from "../types/admin-dispute.types";
import styles from "./AdminDisputeDetailPage.module.css";

const DetailSkeleton: React.FC = () => (
  <div className={styles.skeleton} aria-hidden="true">
    <span className={styles.skeletonBlock} />
    <span className={styles.skeletonBlock} />
    <span className={styles.skeletonBlock} />
  </div>
);

function UserChip({
  user,
}: {
  user: AdminDisputeDetail["createdBy"];
}) {
  return (
    <span className={styles.userChip}>
      <span className={styles.avatar} aria-hidden="true">
        {getDisputeUserInitials(user)}
      </span>
      <span className={styles.userChipText}>
        <strong>{getDisputeUserDisplayName(user)}</strong>
        <span>{user.email}</span>
      </span>
    </span>
  );
}

export const AdminDisputeDetailPage: React.FC = () => {
  const { disputeId = "" } = useParams<{
    disputeId: string;
  }>();
  const admin = useAdminAuthStore((state) => state.admin);

  const [fetched, setFetched] =
    useState<AdminDisputeDetail | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(
    null
  );
  const [errorState, setErrorState] = useState<{
    key: string;
    message: string;
  } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewReason, setReviewReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<
    string | null
  >(null);
  const [evidenceKey, setEvidenceKey] = useState<
    string | null
  >(null);

  const canRead = admin ? canReadDisputes(admin.role) : false;
  const requestKey = `${disputeId}\u0000${reloadKey}`;
  const dispute =
    fetched && fetched.id === disputeId ? fetched : null;
  const isLoading =
    canRead && Boolean(disputeId) && loadedKey !== requestKey;
  const error =
    errorState?.key === requestKey
      ? errorState.message
      : null;

  useEffect(() => {
    if (!canRead || !disputeId) {
      return;
    }

    let active = true;

    adminDisputesApi
      .get(disputeId)
      .then((response) => {
        if (!active) return;

        setFetched(response);
        setErrorState(null);
      })
      .catch((fetchError) => {
        if (!active) return;

        setErrorState({
          key: requestKey,
          message: getAdminErrorMessage(fetchError),
        });
      })
      .finally(() => {
        if (active) {
          setLoadedKey(requestKey);
        }
      });

    return () => {
      active = false;
    };
  }, [canRead, disputeId, requestKey]);

  const handleEvidence = useCallback(
    async (
      submission: AdminDisputeSubmission,
      attachment: AdminDisputeAttachment
    ) => {
      const key = `${submission.id}\u0000${attachment.id}`;

      setEvidenceKey(key);
      setActionError(null);

      try {
        const result = await adminDisputesApi.getEvidenceUrl(
          disputeId,
          submission.id,
          attachment.id
        );

        window.open(
          result.url,
          "_blank",
          "noopener,noreferrer"
        );
      } catch (evidenceError) {
        setActionError(getAdminErrorMessage(evidenceError));
      } finally {
        setEvidenceKey(null);
      }
    },
    [disputeId]
  );

  const handleBeginReview = useCallback(async () => {
    if (!reviewReason.trim()) {
      return;
    }

    setSubmitting(true);
    setActionError(null);

    try {
      const updated = await adminDisputesApi.beginReview(
        disputeId,
        reviewReason.trim()
      );

      setFetched(updated);
      setReviewOpen(false);
      setReviewReason("");
      setNotice(
        "Dispute review started. The dispute is now UNDER_REVIEW and the transition was written to the execution audit trail."
      );
    } catch (reviewError) {
      setActionError(getAdminErrorMessage(reviewError));
    } finally {
      setSubmitting(false);
    }
  }, [disputeId, reviewReason]);

  if (!admin) {
    return <RouteLoading />;
  }

  if (!canRead) {
    return (
      <div className={styles.page}>
        <PageHeader
          eyebrow="Dispute administration"
          title="Dispute detail"
          description="Inspect a platform dispute."
        />

        <ErrorState
          title="Dispute administration is not available"
          message="This account does not have permission to view disputes."
        />
      </div>
    );
  }

  if (isLoading && !dispute) {
    return (
      <div className={styles.page}>
        <PageHeader
          eyebrow="Dispute administration"
          title="Dispute detail"
          description="Inspect a platform dispute."
        />
        <Card>
          <DetailSkeleton />
        </Card>
      </div>
    );
  }

  if (error && !dispute) {
    return (
      <div className={styles.page}>
        <PageHeader
          eyebrow="Dispute administration"
          title="Dispute detail"
          description="Inspect a platform dispute."
        />

        <ErrorState
          title="Could not load this dispute"
          message={error}
          onRetry={() => setReloadKey((key) => key + 1)}
        />

        <div>
          <Link className={styles.backLink} to="/disputes">
            <ArrowLeft size={16} />
            Back to disputes
          </Link>
        </div>
      </div>
    );
  }

  if (!dispute) {
    return (
      <div className={styles.page}>
        <PageHeader
          eyebrow="Dispute administration"
          title="Dispute detail"
          description="Inspect a platform dispute."
        />

        <ErrorState
          title="Dispute not found"
          message="This dispute does not exist or is no longer available."
        />

        <div>
          <Link className={styles.backLink} to="/disputes">
            <ArrowLeft size={16} />
            Back to disputes
          </Link>
        </div>
      </div>
    );
  }

  const availability = getDisputeReviewAvailability(
    dispute.status
  );

  return (
    <div className={styles.page}>
      <div>
        <Link className={styles.backLink} to="/disputes">
          <ArrowLeft size={16} />
          Back to disputes
        </Link>
      </div>

      <PageHeader
        eyebrow="Dispute administration"
        title={`Dispute ${dispute.id.slice(0, 8)}`}
        description={`${dispute.milestone.project.title} · Milestone ${dispute.milestone.order}`}
        actions={
          availability.canBeginReview ? (
            <Button
              onClick={() => {
                setNotice(null);
                setActionError(null);
                setReviewOpen(true);
              }}
            >
              <Scale size={16} />
              Begin review
            </Button>
          ) : undefined
        }
      />

      {notice && (
        <div className={styles.notice} role="status">
          <CheckCircle2 size={18} />
          <span>{notice}</span>
        </div>
      )}

      {actionError && (
        <div className={styles.errorBanner} role="alert">
          <AlertTriangle size={18} />
          <span>{actionError}</span>
        </div>
      )}

      {availability.message && (
        <div className={styles.infoBanner}>
          <AlertTriangle size={18} />
          <span>{availability.message}</span>
        </div>
      )}

      {reviewOpen && (
        <Card className={styles.reviewCard}>
          <div className={styles.cardHeader}>
            <span className={styles.cardIcon} aria-hidden="true">
              <Scale size={18} />
            </span>
            <div>
              <h2>Begin review</h2>
              <p>
                This moves the dispute from OPEN to UNDER_REVIEW. It
                does not publish a ruling or apply a continuation
                outcome.
              </p>
            </div>
          </div>

          <label className={styles.textareaField}>
            <span>Reason for review</span>
            <textarea
              value={reviewReason}
              onChange={(event) =>
                setReviewReason(event.target.value)
              }
              rows={3}
              maxLength={500}
              disabled={submitting}
              placeholder="Describe why this dispute is moving into review."
            />
          </label>

          <div className={styles.reviewActions}>
            <Button
              variant="outline"
              onClick={() => {
                setReviewOpen(false);
                setReviewReason("");
              }}
              disabled={submitting}
            >
              Cancel
            </Button>

            <Button
              onClick={handleBeginReview}
              disabled={
                submitting || reviewReason.trim().length === 0
              }
            >
              {submitting ? "Starting…" : "Confirm review"}
            </Button>
          </div>
        </Card>
      )}

      <div className={styles.hero}>
        <div className={styles.identity}>
          <span className={styles.heroIcon} aria-hidden="true">
            <Scale size={22} />
          </span>

          <div className={styles.identityText}>
            <h2>{dispute.reason}</h2>
            <div className={styles.badges}>
              <StatusBadge
                tone={getDisputeStatusTone(dispute.status)}
              >
                {formatDisputeStatus(dispute.status)}
              </StatusBadge>
              <StatusBadge tone="neutral">
                {formatDisputeOrigin(dispute.origin)}
              </StatusBadge>
            </div>
          </div>
        </div>

        <dl className={styles.heroMeta}>
          <div>
            <dt>Dispute ID</dt>
            <dd className={styles.mono}>{dispute.id}</dd>
          </div>
          <div>
            <dt>Milestone ID</dt>
            <dd className={styles.mono}>
              {dispute.milestoneId}
            </dd>
          </div>
          <div>
            <dt>Hold started</dt>
            <dd>{formatDisputeDateTime(dispute.holdStartedAt)}</dd>
          </div>
          <div>
            <dt>Created</dt>
            <dd>{formatDisputeDateTime(dispute.createdAt)}</dd>
          </div>
        </dl>
      </div>

      <div className={styles.grid}>
        <Card>
          <div className={styles.cardHeader}>
            <span className={styles.cardIcon} aria-hidden="true">
              <FileText size={18} />
            </span>
            <h2>Dispute request</h2>
          </div>

          <dl className={styles.details}>
            <div>
              <dt>Raised by</dt>
              <dd>
                <UserChip user={dispute.createdBy} />
              </dd>
            </div>
            <div>
              <dt>Reason</dt>
              <dd className={styles.preWrap}>
                {dispute.reason}
              </dd>
            </div>
            <div>
              <dt>Requested resolution</dt>
              <dd className={styles.preWrap}>
                {dispute.requestedResolution || "—"}
              </dd>
            </div>
            <div>
              <dt>Negotiation rounds</dt>
              <dd>{dispute.negotiationCount}</dd>
            </div>
          </dl>
        </Card>

        <Card>
          <div className={styles.cardHeader}>
            <span className={styles.cardIcon} aria-hidden="true">
              <FolderKanban size={18} />
            </span>
            <h2>Project and milestone</h2>
          </div>

          <dl className={styles.details}>
            <div>
              <dt>Project</dt>
              <dd>{dispute.milestone.project.title}</dd>
            </div>
            <div>
              <dt>Project status</dt>
              <dd>{dispute.milestone.project.status}</dd>
            </div>
            <div>
              <dt>Milestone</dt>
              <dd>#{dispute.milestone.order}</dd>
            </div>
            <div>
              <dt>Milestone status</dt>
              <dd>{dispute.milestone.status}</dd>
            </div>
            <div>
              <dt>Allocated / extension days</dt>
              <dd>
                {dispute.milestone.allocatedDays} /{" "}
                {dispute.milestone.extensionDays}
              </dd>
            </div>
            <div>
              <dt>Revisions</dt>
              <dd>
                {dispute.milestone.revisionCount} of{" "}
                {dispute.milestone.revisionLimit}
              </dd>
            </div>
            <div>
              <dt>Started</dt>
              <dd>
                {formatDisputeDateTime(
                  dispute.milestone.startedAt
                )}
              </dd>
            </div>
            <div>
              <dt>Submitted</dt>
              <dd>
                {formatDisputeDateTime(
                  dispute.milestone.submittedAt
                )}
              </dd>
            </div>
            <div>
              <dt>Completed</dt>
              <dd>
                {formatDisputeDateTime(
                  dispute.milestone.completedAt
                )}
              </dd>
            </div>
            <div>
              <dt>Assigned professional</dt>
              <dd>
                <UserChip
                  user={dispute.milestone.professional.user}
                />
              </dd>
            </div>
          </dl>
        </Card>

        <Card>
          <div className={styles.cardHeader}>
            <span className={styles.cardIcon} aria-hidden="true">
              <Paperclip size={18} />
            </span>
            <h2>Submissions and evidence</h2>
          </div>

          {dispute.submissions.length === 0 ? (
            <p className={styles.emptyCopy}>
              No submissions exist for this milestone.
            </p>
          ) : (
            <div className={styles.stackList}>
              {dispute.submissions.map((submission) => (
                <div
                  className={styles.submission}
                  key={submission.id}
                >
                  <div className={styles.submissionHeader}>
                    <div>
                      <strong>
                        Submission #{submission.submissionNumber}
                      </strong>
                      <span>
                        {submission.status} ·{" "}
                        {submission.timing} ·{" "}
                        {formatDisputeDateTime(
                          submission.submittedAt
                        )}
                      </span>
                    </div>
                  </div>

                  {submission.content && (
                    <p className={styles.preWrap}>
                      {submission.content}
                    </p>
                  )}

                  {submission.revisionRequest && (
                    <div className={styles.revision}>
                      <strong>
                        Revision request #
                        {submission.revisionRequest.revisionNumber}
                      </strong>
                      <p>{submission.revisionRequest.content}</p>
                    </div>
                  )}

                  {submission.attachments.length === 0 ? (
                    <p className={styles.mutedCopy}>
                      No attachments on this submission.
                    </p>
                  ) : (
                    <ul className={styles.attachmentList}>
                      {submission.attachments.map(
                        (attachment) => {
                          const key = `${submission.id}\u0000${attachment.id}`;

                          return (
                            <li
                              className={styles.attachment}
                              key={attachment.id}
                            >
                              <span
                                className={styles.attachmentIcon}
                                aria-hidden="true"
                              >
                                <Paperclip size={14} />
                              </span>
                              <span
                                className={styles.attachmentText}
                              >
                                <strong>
                                  {attachment.originalName}
                                </strong>
                                <span>
                                  {attachment.attachmentType} ·{" "}
                                  {formatBytes(attachment.size)}
                                </span>
                              </span>
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() =>
                                  void handleEvidence(
                                    submission,
                                    attachment
                                  )
                                }
                                disabled={
                                  evidenceKey === key
                                }
                              >
                                {evidenceKey === key
                                  ? "Opening…"
                                  : "Open"}
                              </Button>
                            </li>
                          );
                        }
                      )}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <div className={styles.cardHeader}>
            <span className={styles.cardIcon} aria-hidden="true">
              <Scale size={18} />
            </span>
            <h2>Ruling result</h2>
          </div>

          {dispute.result ? (
            <dl className={styles.details}>
              <div>
                <dt>Decision</dt>
                <dd>{dispute.result.decision}</dd>
              </div>
              <div>
                <dt>Explanation</dt>
                <dd className={styles.preWrap}>
                  {dispute.result.explanation}
                </dd>
              </div>
              <div>
                <dt>Published</dt>
                <dd>
                  {formatDisputeDateTime(
                    dispute.result.resultPublishedAt
                  )}
                </dd>
              </div>
              <div>
                <dt>Continuation request</dt>
                <dd>
                  {dispute.result.actionRequest
                    ? `${dispute.result.actionRequest.status} · deadline ${formatDisputeDateTime(
                        dispute.result.actionRequest.deadline
                      )}`
                    : "None"}
                </dd>
              </div>
            </dl>
          ) : (
            <p className={styles.emptyCopy}>
              No ruling has been published. Ruling publication and
              continuation are blocked until the business rules are
              approved.
            </p>
          )}
        </Card>

        <Card>
          <div className={styles.cardHeader}>
            <span className={styles.cardIcon} aria-hidden="true">
              <MessageSquare size={18} />
            </span>
            <h2>Negotiations</h2>
          </div>

          {dispute.negotiations.length === 0 ? (
            <p className={styles.emptyCopy}>
              No negotiation rounds have been recorded.
            </p>
          ) : (
            <div className={styles.stackList}>
              {dispute.negotiations.map((negotiation) => (
                <div
                  className={styles.negotiation}
                  key={negotiation.id}
                >
                  <div className={styles.negotiationHeader}>
                    <strong>
                      Round #{negotiation.negotiationNumber}
                    </strong>
                    <StatusBadge tone="neutral">
                      {negotiation.status}
                    </StatusBadge>
                  </div>
                  <dl className={styles.compactDetails}>
                    <div>
                      <dt>Proposal</dt>
                      <dd>
                        {negotiation.proposedSettlement} ·{" "}
                        {negotiation.proposedPercentage}%
                        {negotiation.proposedAmount
                          ? ` · ${negotiation.proposedAmount}`
                          : ""}
                      </dd>
                    </div>
                    <div>
                      <dt>Waiting status</dt>
                      <dd>{negotiation.waitingStatus}</dd>
                    </div>
                    <div>
                      <dt>Deadline</dt>
                      <dd>
                        {formatDisputeDateTime(
                          negotiation.responseDeadline
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt>Initiated by</dt>
                      <dd>
                        {getDisputeUserDisplayName(
                          negotiation.initiatedBy
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt>Reason</dt>
                      <dd className={styles.preWrap}>
                        {negotiation.reason}
                      </dd>
                    </div>
                  </dl>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <div className={styles.cardHeader}>
            <span className={styles.cardIcon} aria-hidden="true">
              <History size={18} />
            </span>
            <h2>Execution audit</h2>
          </div>

          {dispute.executionAudits.length === 0 ? (
            <p className={styles.emptyCopy}>
              No execution audit entries for this milestone.
            </p>
          ) : (
            <ol className={styles.auditList}>
              {dispute.executionAudits.map((audit) => (
                <li className={styles.auditItem} key={audit.id}>
                  <div className={styles.auditHeader}>
                    <strong>{audit.action}</strong>
                    <span>
                      {formatDisputeDateTime(audit.createdAt)}
                    </span>
                  </div>
                  {audit.actorId && (
                    <span className={styles.mono}>
                      actor {audit.actorId}
                    </span>
                  )}
                  {audit.metadata && (
                    <pre className={styles.metadata}>
                      {JSON.stringify(
                        audit.metadata,
                        null,
                        2
                      )}
                    </pre>
                  )}
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>
    </div>
  );
};
