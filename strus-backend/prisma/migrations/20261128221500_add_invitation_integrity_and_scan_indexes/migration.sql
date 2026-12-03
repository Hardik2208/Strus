-- Partial unique constraints: at most one PENDING invitation per pair.
-- Existing duplicate pending rows must be resolved before this migration is
-- applied to a populated database; this migration intentionally does not
-- mutate application data.
CREATE UNIQUE INDEX "agreement_participant_pending_invitation_unique" ON "agreement_participants"("agreementId", "userId") WHERE ("invitation_status" = 'PENDING');
CREATE UNIQUE INDEX "workspace_invitation_pending_unique" ON "workspace_invitations"("workspace_id", "invited_user_id") WHERE ("status" = 'PENDING');

-- Invitation duplicate checks and bounded dashboard/expiry scans.
CREATE INDEX "agreement_participants_agreementId_userId_invitation_status_idx" ON "agreement_participants"("agreementId", "userId", "invitation_status");
CREATE INDEX "agreement_participants_userId_invitation_status_invited_at_idx" ON "agreement_participants"("userId", "invitation_status", "invited_at" DESC);
CREATE INDEX "workspace_invitations_workspace_id_invited_user_id_status_idx" ON "workspace_invitations"("workspace_id", "invited_user_id", "status");
CREATE INDEX "workspace_invitations_invited_user_id_status_expires_at_idx" ON "workspace_invitations"("invited_user_id", "status", "expires_at");
CREATE INDEX "workspace_members_user_id_joined_at_idx" ON "workspace_members"("user_id", "joined_at");
CREATE INDEX "projects_workspaceId_deleted_at_idx" ON "projects"("workspaceId", "deleted_at");
CREATE INDEX "milestone_submissions_status_submitted_at_idx" ON "milestone_submissions"("status", "submitted_at");
CREATE INDEX "negotiations_status_responseDeadline_idx" ON "negotiations"("status", "responseDeadline");
CREATE INDEX "ActionRequest_status_deadline_idx" ON "ActionRequest"("status", "deadline");
