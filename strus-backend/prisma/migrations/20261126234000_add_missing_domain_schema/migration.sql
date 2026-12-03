-- CreateEnum
CREATE TYPE "WorkspaceInvitationStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "AuditAction" AS ENUM ('WORKSPACE_CREATED', 'WORKSPACE_UPDATED', 'WORKSPACE_DELETED', 'MEMBER_JOINED', 'MEMBER_REMOVED', 'MEMBER_PROMOTED', 'MEMBER_DEMOTED', 'INVITATION_CREATED', 'INVITATION_ACCEPTED', 'INVITATION_DECLINED', 'INVITATION_CANCELLED', 'OWNERSHIP_TRANSFERRED');

-- CreateEnum
CREATE TYPE "ProjectStatus" AS ENUM ('DRAFT', 'ACTIVE', 'COMPLETED', 'CANCELLED', 'MUTUALLY_TERMINATED', 'DISPUTE_TERMINATED');

-- CreateEnum
CREATE TYPE "ProjectAuditAction" AS ENUM ('CREATED', 'UPDATED', 'STATUS_CHANGED', 'ACTIVATED', 'COMPLETED', 'CANCELLED', 'MUTUALLY_TERMINATED', 'DELETED');

-- CreateEnum
CREATE TYPE "ProjectSetupStage" AS ENUM ('PROJECT_CREATED', 'AGREEMENT_COMPLETED', 'PROFESSIONALS_ASSIGNED', 'MILESTONES_CREATED', 'READY_TO_START');

-- CreateEnum
CREATE TYPE "AgreementParticipantRole" AS ENUM ('CLIENT', 'PROFESSIONAL');

-- CreateEnum
CREATE TYPE "AgreementInvitationStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "AgreementAuditAction" AS ENUM ('CREATED', 'UPDATED', 'PROFESSIONAL_INVITED', 'INVITATION_ACCEPTED', 'INVITATION_DECLINED', 'INVITATION_WITHDRAWN', 'PROFESSIONAL_REMOVED');

-- CreateEnum
CREATE TYPE "MilestoneStatus" AS ENUM ('NOT_STARTED', 'IN_PROGRESS', 'SUBMITTED', 'REVISION_REQUESTED', 'REVISION_LIMIT_REACHED', 'NEGOTIATION', 'UNDER_DISPUTE', 'COMPLETED');

-- CreateEnum
CREATE TYPE "ExecutionAuditAction" AS ENUM ('MILESTONE_CREATED', 'MILESTONE_UPDATED', 'MILESTONE_DELETED', 'MILESTONE_STARTED', 'MILESTONE_SUBMITTED', 'MILESTONE_APPROVED', 'MILESTONE_REJECTED', 'DEPENDENCY_CREATED', 'DEPENDENCY_REMOVED', 'EXTENSION_GRANTED', 'REVISION_REQUESTED', 'REVISION_SUBMITTED', 'REVISION_LIMIT_REACHED', 'PROJECT_ASSET_CREATED', 'PROJECT_ASSET_UPDATED', 'PROJECT_ASSET_DELETED', 'NEGOTIATION_CREATED', 'NEGOTIATION_ACCEPTED', 'NEGOTIATION_DECLINED', 'NEGOTIATION_EXPIRED', 'NEGOTIATION_CONTINUATION_REQUESTED', 'NEGOTIATION_CONTINUED', 'NEGOTIATION_ON_HOLD', 'PRE_SUBMISSION_DISPUTE_CREATED', 'POST_SUBMISSION_DISPUTE_CREATED', 'DISPUTE_UNDER_REVIEW', 'DISPUTE_RESULT_PUBLISHED', 'DISPUTE_CONTINUATION_REQUESTED', 'DISPUTE_CONTINUED', 'DISPUTE_TERMINATED', 'DISPUTE_CLOSED', 'EXECUTION_PAUSED', 'EXECUTION_RESUMED');

-- CreateEnum
CREATE TYPE "SubmissionStatus" AS ENUM ('SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'REVISION_REQUESTED', 'REJECTED');

-- CreateEnum
CREATE TYPE "SubmissionAttachmentType" AS ENUM ('DOCUMENT', 'IMAGE', 'VIDEO', 'ARCHIVE', 'OTHER');

-- CreateEnum
CREATE TYPE "SubmissionTiming" AS ENUM ('ON_TIME', 'LATE');

-- CreateEnum
CREATE TYPE "ConversationType" AS ENUM ('WORKSPACE', 'PROJECT');

-- CreateEnum
CREATE TYPE "ConversationStatus" AS ENUM ('ACTIVE', 'READ_ONLY');

-- CreateEnum
CREATE TYPE "MessageType" AS ENUM ('USER', 'SYSTEM');

-- CreateEnum
CREATE TYPE "MessageStatus" AS ENUM ('ACTIVE', 'EDITED', 'DELETED');

-- CreateEnum
CREATE TYPE "MessageAttachmentType" AS ENUM ('DOCUMENT', 'IMAGE', 'VIDEO', 'AUDIO', 'ARCHIVE', 'OTHER');

-- CreateEnum
CREATE TYPE "EventType" AS ENUM ('WORKSPACE_CREATED', 'WORKSPACE_DELETED', 'WORKSPACE_MEMBER_JOINED', 'WORKSPACE_MEMBER_REMOVED', 'WORKSPACE_OWNERSHIP_TRANSFERRED', 'WORKSPACE_MEMBER_LEFT', 'AGREEMENT_SENT', 'AGREEMENT_SIGNED', 'AGREEMENT_REJECTED', 'AGREEMENT_CREATED', 'AGREEMENT_UPDATED', 'AGREEMENT_PROFESSIONAL_INVITED', 'AGREEMENT_INVITATION_ACCEPTED', 'AGREEMENT_INVITATION_DECLINED', 'AGREEMENT_INVITATION_WITHDRAWN', 'AGREEMENT_PROFESSIONAL_REMOVED', 'PROJECT_CREATED', 'PROJECT_UPDATED', 'PROJECT_ACTIVATED', 'PROJECT_COMPLETED', 'PROJECT_DELETED', 'PROJECT_WORKSPACE_TRANSFERRED', 'PROJECT_CANCELLED', 'EXECUTION_PLAN_CREATED', 'EXECUTION_PLAN_UPDATED', 'MILESTONE_STARTED', 'SUBMISSION_UNDER_REVIEW', 'REVISION_REQUESTED', 'EXTENSION_GRANTED', 'MILESTONE_COMPLETED', 'PROJECT_ASSET_SHARED', 'NEGOTIATION_CREATED', 'NEGOTIATION_ACCEPTED', 'NEGOTIATION_DECLINED', 'NEGOTIATION_EXPIRED', 'DISPUTE_CREATED', 'DISPUTE_RESOLUTION_PROPOSED', 'DISPUTE_RESOLVED', 'DISPUTE_CLOSED', 'ACTION_REQUEST_CREATED', 'ACTION_REQUEST_RESPONDED', 'ACTION_REQUEST_EXPIRED');

-- CreateEnum
CREATE TYPE "EventResourceType" AS ENUM ('WORKSPACE', 'PROJECT', 'AGREEMENT', 'MILESTONE', 'SUBMISSION', 'NEGOTIATION', 'DISPUTE', 'ACTION_REQUEST');

-- CreateEnum
CREATE TYPE "EventAudience" AS ENUM ('CLIENT', 'PROFESSIONAL', 'BOTH');

-- CreateEnum
CREATE TYPE "DisputeStatus" AS ENUM ('OPEN', 'UNDER_REVIEW', 'RESOLUTION_PROPOSED', 'CLOSED');

-- CreateEnum
CREATE TYPE "SettlementProposal" AS ENUM ('FULL_PAYMENT', 'PARTIAL_PAYMENT', 'NO_PAYMENT');

-- CreateEnum
CREATE TYPE "NegotiationStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "PartyResponseStatus" AS ENUM ('WAITING_FOR_BOTH', 'WAITING_FOR_CLIENT', 'WAITING_FOR_PROFESSIONAL', 'COMPLETED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "ContinueProjectDecision" AS ENUM ('CONTINUE', 'TERMINATE');

-- CreateEnum
CREATE TYPE "ContinueProjectStatus" AS ENUM ('PENDING', 'COMPLETED', 'TERMINATED');

-- CreateEnum
CREATE TYPE "DisputeDecision" AS ENUM ('FULL_PAYMENT', 'PARTIAL_PAYMENT', 'NO_PAYMENT');

-- CreateEnum
CREATE TYPE "DisputeOrigin" AS ENUM ('PRE_SUBMISSION', 'POST_SUBMISSION');

-- CreateEnum
CREATE TYPE "NegotiationContinuationStatus" AS ENUM ('PENDING', 'COMPLETED', 'ON_HOLD');

-- CreateEnum
CREATE TYPE "ActionRequestType" AS ENUM ('NEGOTIATION_CONTINUATION', 'DISPUTE_CONTINUATION');

-- CreateEnum
CREATE TYPE "ActionRequestStatus" AS ENUM ('PENDING', 'COMPLETED', 'EXPIRED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ActionParticipantStatus" AS ENUM ('PENDING', 'RESPONDED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "ActionDecision" AS ENUM ('CONTINUE', 'TERMINATE');

-- CreateTable
CREATE TABLE "workspace_invitations" (
    "id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "invited_by_user_id" UUID NOT NULL,
    "invited_user_id" UUID NOT NULL,
    "status" "WorkspaceInvitationStatus" NOT NULL DEFAULT 'PENDING',
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "workspace_invitations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workspace_audit_logs" (
    "id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "actor_id" UUID NOT NULL,
    "action" "AuditAction" NOT NULL,
    "entity_id" UUID,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workspace_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects" (
    "id" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,
    "createdById" UUID NOT NULL,
    "title" VARCHAR(150) NOT NULL,
    "description" VARCHAR(5000),
    "status" "ProjectStatus" NOT NULL DEFAULT 'DRAFT',
    "setup_stage" "ProjectSetupStage" NOT NULL DEFAULT 'PROJECT_CREATED',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "projects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_audits" (
    "id" UUID NOT NULL,
    "projectId" UUID NOT NULL,
    "actorId" UUID,
    "action" "ProjectAuditAction" NOT NULL,
    "metadata" JSONB,
    "ipAddress" VARCHAR(45),
    "userAgent" VARCHAR(512),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_audits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agreements" (
    "id" UUID NOT NULL,
    "projectId" UUID NOT NULL,
    "title" VARCHAR(150) NOT NULL,
    "description" VARCHAR(5000),
    "scope" TEXT,
    "outOfScope" TEXT,
    "budget" DECIMAL(15,2) NOT NULL,
    "expected_duration" INTEGER NOT NULL,
    "createdById" UUID NOT NULL,
    "lastUpdatedById" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "agreements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agreement_participants" (
    "id" UUID NOT NULL,
    "agreementId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "role" "AgreementParticipantRole" NOT NULL,
    "invitation_status" "AgreementInvitationStatus" NOT NULL DEFAULT 'PENDING',
    "invited_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "responded_at" TIMESTAMP(3),
    "joined_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "agreement_participants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agreement_audits" (
    "id" UUID NOT NULL,
    "agreementId" UUID NOT NULL,
    "actorId" UUID,
    "action" "AgreementAuditAction" NOT NULL,
    "metadata" JSONB,
    "ipAddress" VARCHAR(45),
    "userAgent" VARCHAR(512),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agreement_audits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "milestones" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "agreement_participant_id" UUID NOT NULL,
    "order" INTEGER NOT NULL,
    "allocated_days" INTEGER NOT NULL,
    "extension_days" INTEGER NOT NULL DEFAULT 0,
    "payment_allocation" DECIMAL(18,2) NOT NULL,
    "revision_limit" INTEGER NOT NULL DEFAULT 0,
    "revision_count" INTEGER NOT NULL DEFAULT 0,
    "status" "MilestoneStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "started_at" TIMESTAMP(3),
    "submitted_at" TIMESTAMP(3),
    "completed_at" TIMESTAMP(3),
    "created_by_id" UUID NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "milestones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "milestone_extensions" (
    "id" UUID NOT NULL,
    "milestone_id" UUID NOT NULL,
    "days_added" INTEGER NOT NULL,
    "reason" TEXT,
    "approved_by_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "milestone_extensions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "execution_audits" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "actor_id" UUID,
    "milestone_id" UUID,
    "action" "ExecutionAuditAction" NOT NULL,
    "metadata" JSONB,
    "ip_address" VARCHAR(45),
    "user_agent" VARCHAR(512),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "execution_audits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "milestone_requirements" (
    "id" UUID NOT NULL,
    "milestone_id" UUID NOT NULL,
    "content" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "milestone_requirements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "milestone_deliverables" (
    "id" UUID NOT NULL,
    "milestone_id" UUID NOT NULL,
    "content" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "is_mandatory" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "milestone_deliverables_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "milestone_acceptance_criteria" (
    "id" UUID NOT NULL,
    "milestone_id" UUID NOT NULL,
    "content" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "milestone_acceptance_criteria_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_assets" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "project_assets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_asset_files" (
    "id" UUID NOT NULL,
    "project_asset_id" UUID NOT NULL,
    "public_id" VARCHAR(255) NOT NULL,
    "url" TEXT NOT NULL,
    "original_name" VARCHAR(255) NOT NULL,
    "mime_type" VARCHAR(100) NOT NULL,
    "extension" VARCHAR(20) NOT NULL,
    "size" BIGINT NOT NULL,
    "uploaded_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_asset_files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_asset_visibility" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "project_asset_id" UUID NOT NULL,
    "agreement_participant_id" UUID NOT NULL,

    CONSTRAINT "project_asset_visibility_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "milestone_submissions" (
    "id" UUID NOT NULL,
    "milestone_id" UUID NOT NULL,
    "submitted_by_id" UUID NOT NULL,
    "submission_number" INTEGER NOT NULL,
    "content" TEXT,
    "status" "SubmissionStatus" NOT NULL DEFAULT 'SUBMITTED',
    "timing" "SubmissionTiming" NOT NULL DEFAULT 'ON_TIME',
    "reviewed_by_id" UUID,
    "submitted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "milestone_submissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "submission_attachments" (
    "id" UUID NOT NULL,
    "submission_id" UUID NOT NULL,
    "public_id" VARCHAR(255) NOT NULL,
    "url" TEXT NOT NULL,
    "original_name" VARCHAR(255) NOT NULL,
    "mime_type" VARCHAR(100) NOT NULL,
    "extension" VARCHAR(20) NOT NULL,
    "attachment_type" "SubmissionAttachmentType" NOT NULL,
    "size" BIGINT NOT NULL,
    "uploaded_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "submission_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RevisionRequest" (
    "id" TEXT NOT NULL,
    "milestoneId" UUID NOT NULL,
    "submissionId" UUID NOT NULL,
    "requestedById" UUID NOT NULL,
    "revisionNumber" INTEGER NOT NULL,
    "content" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RevisionRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Conversation" (
    "id" UUID NOT NULL,
    "type" "ConversationType" NOT NULL,
    "status" "ConversationStatus" NOT NULL DEFAULT 'ACTIVE',
    "workspaceId" UUID,
    "projectId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "lastMessageId" UUID,
    "lastActivityAt" TIMESTAMP(3),
    "nextMessageSequence" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "Conversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "conversation_participants" (
    "id" UUID NOT NULL,
    "conversationId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastReadSequence" INTEGER,
    "lastReadAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "conversation_participants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "messages" (
    "id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "sender_id" UUID NOT NULL,
    "reply_to_id" UUID,
    "sequence" INTEGER NOT NULL,
    "type" "MessageType" NOT NULL DEFAULT 'USER',
    "status" "MessageStatus" NOT NULL DEFAULT 'ACTIVE',
    "content" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "message_attachments" (
    "id" UUID NOT NULL,
    "message_id" UUID NOT NULL,
    "public_id" VARCHAR(255) NOT NULL,
    "url" TEXT NOT NULL,
    "original_name" VARCHAR(255) NOT NULL,
    "mime_type" VARCHAR(100) NOT NULL,
    "extension" VARCHAR(20) NOT NULL,
    "attachment_type" "MessageAttachmentType" NOT NULL,
    "size" BIGINT NOT NULL,
    "uploaded_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "message_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "message_edit_history" (
    "id" UUID NOT NULL,
    "message_id" UUID NOT NULL,
    "edited_by_id" UUID NOT NULL,
    "previous_content" TEXT NOT NULL,
    "edited_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "message_edit_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "events" (
    "id" UUID NOT NULL,
    "type" "EventType" NOT NULL,
    "audience" "EventAudience" NOT NULL,
    "created_by_id" UUID NOT NULL,
    "resource_type" "EventResourceType" NOT NULL,
    "resource_id" UUID NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "description" VARCHAR(500) NOT NULL,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "event_recipients" (
    "event_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "read_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "event_recipients_pkey" PRIMARY KEY ("event_id","user_id")
);

-- CreateTable
CREATE TABLE "Dispute" (
    "id" UUID NOT NULL,
    "milestoneId" UUID NOT NULL,
    "createdById" UUID NOT NULL,
    "status" "DisputeStatus" NOT NULL,
    "origin" "DisputeOrigin" NOT NULL,
    "reason" TEXT NOT NULL,
    "requestedResolution" TEXT,
    "holdStartedAt" TIMESTAMP(3) NOT NULL,
    "resolvedAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "negotiationCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "holdDurationSeconds" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Dispute_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "negotiations" (
    "id" UUID NOT NULL,
    "projectId" UUID NOT NULL,
    "milestoneId" UUID NOT NULL,
    "negotiationNumber" INTEGER NOT NULL,
    "initiatedById" UUID NOT NULL,
    "proposedSettlement" "SettlementProposal" NOT NULL,
    "proposedPercentage" INTEGER NOT NULL,
    "proposedAmount" DECIMAL(18,2),
    "reason" TEXT NOT NULL,
    "status" "NegotiationStatus" NOT NULL,
    "waitingStatus" "PartyResponseStatus" NOT NULL,
    "respondedAt" TIMESTAMP(3),
    "responseDeadline" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "negotiations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dispute_results" (
    "id" UUID NOT NULL,
    "disputeId" UUID NOT NULL,
    "decision" "DisputeDecision" NOT NULL,
    "explanation" TEXT NOT NULL,
    "resultPublishedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "dispute_results_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ActionRequest" (
    "id" UUID NOT NULL,
    "type" "ActionRequestType" NOT NULL,
    "status" "ActionRequestStatus" NOT NULL DEFAULT 'PENDING',
    "deadline" TIMESTAMP(3) NOT NULL,
    "completedAt" TIMESTAMP(3),
    "disputeResultId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "negotiationId" UUID,

    CONSTRAINT "ActionRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ActionRequestParticipant" (
    "id" UUID NOT NULL,
    "actionRequestId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "decision" "ActionDecision",
    "status" "ActionParticipantStatus" NOT NULL DEFAULT 'PENDING',
    "respondedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ActionRequestParticipant_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "workspace_invitations_workspace_id_idx" ON "workspace_invitations"("workspace_id");

-- CreateIndex
CREATE INDEX "workspace_invitations_invited_user_id_idx" ON "workspace_invitations"("invited_user_id");

-- CreateIndex
CREATE INDEX "workspace_invitations_status_idx" ON "workspace_invitations"("status");

-- CreateIndex
CREATE INDEX "workspace_audit_logs_workspace_id_created_at_idx" ON "workspace_audit_logs"("workspace_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "workspace_audit_logs_actor_id_idx" ON "workspace_audit_logs"("actor_id");

-- CreateIndex
CREATE INDEX "projects_workspaceId_idx" ON "projects"("workspaceId");

-- CreateIndex
CREATE INDEX "projects_createdById_idx" ON "projects"("createdById");

-- CreateIndex
CREATE INDEX "projects_status_idx" ON "projects"("status");

-- CreateIndex
CREATE INDEX "projects_deleted_at_idx" ON "projects"("deleted_at");

-- CreateIndex
CREATE INDEX "projects_workspaceId_status_idx" ON "projects"("workspaceId", "status");

-- CreateIndex
CREATE INDEX "projects_workspaceId_created_at_idx" ON "projects"("workspaceId", "created_at" DESC);

-- CreateIndex
CREATE INDEX "project_audits_projectId_idx" ON "project_audits"("projectId");

-- CreateIndex
CREATE INDEX "project_audits_actorId_idx" ON "project_audits"("actorId");

-- CreateIndex
CREATE INDEX "project_audits_action_idx" ON "project_audits"("action");

-- CreateIndex
CREATE INDEX "project_audits_created_at_idx" ON "project_audits"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "agreements_projectId_key" ON "agreements"("projectId");

-- CreateIndex
CREATE INDEX "agreements_createdById_idx" ON "agreements"("createdById");

-- CreateIndex
CREATE INDEX "agreement_participants_agreementId_created_at_idx" ON "agreement_participants"("agreementId", "created_at" DESC);

-- CreateIndex
CREATE INDEX "agreement_participants_agreementId_userId_responded_at_idx" ON "agreement_participants"("agreementId", "userId", "responded_at");

-- CreateIndex
CREATE INDEX "agreement_participants_userId_idx" ON "agreement_participants"("userId");

-- CreateIndex
CREATE INDEX "agreement_participants_agreementId_invitation_status_idx" ON "agreement_participants"("agreementId", "invitation_status");

-- CreateIndex
CREATE INDEX "agreement_participants_agreementId_role_idx" ON "agreement_participants"("agreementId", "role");

-- CreateIndex
CREATE INDEX "agreement_participants_userId_invitation_status_idx" ON "agreement_participants"("userId", "invitation_status");

-- CreateIndex
CREATE INDEX "agreement_audits_agreementId_created_at_idx" ON "agreement_audits"("agreementId", "created_at" DESC);

-- CreateIndex
CREATE INDEX "agreement_audits_actorId_idx" ON "agreement_audits"("actorId");

-- CreateIndex
CREATE INDEX "agreement_audits_action_idx" ON "agreement_audits"("action");

-- CreateIndex
CREATE INDEX "milestones_project_id_idx" ON "milestones"("project_id");

-- CreateIndex
CREATE INDEX "milestones_agreement_participant_id_idx" ON "milestones"("agreement_participant_id");

-- CreateIndex
CREATE INDEX "milestones_status_idx" ON "milestones"("status");

-- CreateIndex
CREATE INDEX "milestones_deleted_at_idx" ON "milestones"("deleted_at");

-- CreateIndex
CREATE UNIQUE INDEX "milestones_agreement_participant_id_order_key" ON "milestones"("agreement_participant_id", "order");

-- CreateIndex
CREATE INDEX "milestone_extensions_milestone_id_idx" ON "milestone_extensions"("milestone_id");

-- CreateIndex
CREATE INDEX "execution_audits_project_id_idx" ON "execution_audits"("project_id");

-- CreateIndex
CREATE INDEX "execution_audits_milestone_id_idx" ON "execution_audits"("milestone_id");

-- CreateIndex
CREATE INDEX "execution_audits_actor_id_idx" ON "execution_audits"("actor_id");

-- CreateIndex
CREATE INDEX "execution_audits_action_idx" ON "execution_audits"("action");

-- CreateIndex
CREATE INDEX "execution_audits_created_at_idx" ON "execution_audits"("created_at");

-- CreateIndex
CREATE INDEX "milestone_requirements_milestone_id_idx" ON "milestone_requirements"("milestone_id");

-- CreateIndex
CREATE UNIQUE INDEX "milestone_requirements_milestone_id_order_key" ON "milestone_requirements"("milestone_id", "order");

-- CreateIndex
CREATE INDEX "milestone_deliverables_milestone_id_idx" ON "milestone_deliverables"("milestone_id");

-- CreateIndex
CREATE UNIQUE INDEX "milestone_deliverables_milestone_id_order_key" ON "milestone_deliverables"("milestone_id", "order");

-- CreateIndex
CREATE INDEX "milestone_acceptance_criteria_milestone_id_idx" ON "milestone_acceptance_criteria"("milestone_id");

-- CreateIndex
CREATE UNIQUE INDEX "milestone_acceptance_criteria_milestone_id_order_key" ON "milestone_acceptance_criteria"("milestone_id", "order");

-- CreateIndex
CREATE INDEX "project_assets_project_id_idx" ON "project_assets"("project_id");

-- CreateIndex
CREATE INDEX "project_assets_deleted_at_idx" ON "project_assets"("deleted_at");

-- CreateIndex
CREATE INDEX "project_asset_files_project_asset_id_idx" ON "project_asset_files"("project_asset_id");

-- CreateIndex
CREATE INDEX "project_asset_visibility_project_id_idx" ON "project_asset_visibility"("project_id");

-- CreateIndex
CREATE INDEX "project_asset_visibility_agreement_participant_id_idx" ON "project_asset_visibility"("agreement_participant_id");

-- CreateIndex
CREATE UNIQUE INDEX "project_asset_visibility_project_asset_id_agreement_partici_key" ON "project_asset_visibility"("project_asset_id", "agreement_participant_id");

-- CreateIndex
CREATE INDEX "milestone_submissions_reviewed_by_id_idx" ON "milestone_submissions"("reviewed_by_id");

-- CreateIndex
CREATE INDEX "milestone_submissions_milestone_id_idx" ON "milestone_submissions"("milestone_id");

-- CreateIndex
CREATE INDEX "milestone_submissions_submitted_by_id_idx" ON "milestone_submissions"("submitted_by_id");

-- CreateIndex
CREATE INDEX "milestone_submissions_status_idx" ON "milestone_submissions"("status");

-- CreateIndex
CREATE INDEX "milestone_submissions_deleted_at_idx" ON "milestone_submissions"("deleted_at");

-- CreateIndex
CREATE UNIQUE INDEX "milestone_submissions_milestone_id_submission_number_key" ON "milestone_submissions"("milestone_id", "submission_number");

-- CreateIndex
CREATE INDEX "submission_attachments_submission_id_idx" ON "submission_attachments"("submission_id");

-- CreateIndex
CREATE INDEX "submission_attachments_attachment_type_idx" ON "submission_attachments"("attachment_type");

-- CreateIndex
CREATE INDEX "RevisionRequest_milestoneId_revisionNumber_idx" ON "RevisionRequest"("milestoneId", "revisionNumber");

-- CreateIndex
CREATE INDEX "RevisionRequest_milestoneId_idx" ON "RevisionRequest"("milestoneId");

-- CreateIndex
CREATE INDEX "RevisionRequest_requestedById_idx" ON "RevisionRequest"("requestedById");

-- CreateIndex
CREATE UNIQUE INDEX "RevisionRequest_submissionId_key" ON "RevisionRequest"("submissionId");

-- CreateIndex
CREATE UNIQUE INDEX "Conversation_workspaceId_key" ON "Conversation"("workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "Conversation_projectId_key" ON "Conversation"("projectId");

-- CreateIndex
CREATE INDEX "Conversation_type_idx" ON "Conversation"("type");

-- CreateIndex
CREATE INDEX "Conversation_status_idx" ON "Conversation"("status");

-- CreateIndex
CREATE INDEX "conversation_participants_conversationId_idx" ON "conversation_participants"("conversationId");

-- CreateIndex
CREATE INDEX "conversation_participants_userId_idx" ON "conversation_participants"("userId");

-- CreateIndex
CREATE INDEX "conversation_participants_conversationId_lastReadSequence_idx" ON "conversation_participants"("conversationId", "lastReadSequence");

-- CreateIndex
CREATE UNIQUE INDEX "conversation_participants_conversationId_userId_key" ON "conversation_participants"("conversationId", "userId");

-- CreateIndex
CREATE INDEX "messages_conversation_id_sequence_idx" ON "messages"("conversation_id", "sequence" DESC);

-- CreateIndex
CREATE INDEX "messages_conversation_id_idx" ON "messages"("conversation_id");

-- CreateIndex
CREATE INDEX "messages_sender_id_idx" ON "messages"("sender_id");

-- CreateIndex
CREATE INDEX "messages_reply_to_id_idx" ON "messages"("reply_to_id");

-- CreateIndex
CREATE INDEX "messages_status_idx" ON "messages"("status");

-- CreateIndex
CREATE INDEX "messages_deleted_at_idx" ON "messages"("deleted_at");

-- CreateIndex
CREATE UNIQUE INDEX "messages_conversation_id_sequence_key" ON "messages"("conversation_id", "sequence");

-- CreateIndex
CREATE INDEX "message_attachments_message_id_idx" ON "message_attachments"("message_id");

-- CreateIndex
CREATE INDEX "message_attachments_attachment_type_idx" ON "message_attachments"("attachment_type");

-- CreateIndex
CREATE INDEX "message_edit_history_message_id_idx" ON "message_edit_history"("message_id");

-- CreateIndex
CREATE INDEX "message_edit_history_edited_by_id_idx" ON "message_edit_history"("edited_by_id");

-- CreateIndex
CREATE INDEX "events_type_idx" ON "events"("type");

-- CreateIndex
CREATE INDEX "events_created_by_id_idx" ON "events"("created_by_id");

-- CreateIndex
CREATE INDEX "events_type_resource_type_resource_id_idx" ON "events"("type", "resource_type", "resource_id");

-- CreateIndex
CREATE INDEX "events_audience_created_at_idx" ON "events"("audience", "created_at" DESC);

-- CreateIndex
CREATE INDEX "events_created_at_idx" ON "events"("created_at" DESC);

-- CreateIndex
CREATE INDEX "event_recipients_user_id_read_at_created_at_idx" ON "event_recipients"("user_id", "read_at", "created_at" DESC);

-- CreateIndex
CREATE INDEX "event_recipients_event_id_idx" ON "event_recipients"("event_id");

-- CreateIndex
CREATE INDEX "event_recipients_user_id_event_id_idx" ON "event_recipients"("user_id", "event_id");

-- CreateIndex
CREATE UNIQUE INDEX "Dispute_milestoneId_key" ON "Dispute"("milestoneId");

-- CreateIndex
CREATE INDEX "negotiations_projectId_idx" ON "negotiations"("projectId");

-- CreateIndex
CREATE INDEX "negotiations_milestoneId_idx" ON "negotiations"("milestoneId");

-- CreateIndex
CREATE INDEX "negotiations_status_idx" ON "negotiations"("status");

-- CreateIndex
CREATE INDEX "negotiations_responseDeadline_idx" ON "negotiations"("responseDeadline");

-- CreateIndex
CREATE UNIQUE INDEX "negotiations_milestoneId_negotiationNumber_key" ON "negotiations"("milestoneId", "negotiationNumber");

-- CreateIndex
CREATE UNIQUE INDEX "dispute_results_disputeId_key" ON "dispute_results"("disputeId");

-- CreateIndex
CREATE UNIQUE INDEX "ActionRequest_disputeResultId_key" ON "ActionRequest"("disputeResultId");

-- CreateIndex
CREATE UNIQUE INDEX "ActionRequest_negotiationId_key" ON "ActionRequest"("negotiationId");

-- CreateIndex
CREATE INDEX "ActionRequest_status_idx" ON "ActionRequest"("status");

-- CreateIndex
CREATE INDEX "ActionRequest_deadline_idx" ON "ActionRequest"("deadline");

-- CreateIndex
CREATE INDEX "ActionRequestParticipant_userId_idx" ON "ActionRequestParticipant"("userId");

-- CreateIndex
CREATE INDEX "ActionRequestParticipant_status_idx" ON "ActionRequestParticipant"("status");

-- CreateIndex
CREATE UNIQUE INDEX "ActionRequestParticipant_actionRequestId_userId_key" ON "ActionRequestParticipant"("actionRequestId", "userId");

-- AddForeignKey
ALTER TABLE "workspace_invitations" ADD CONSTRAINT "workspace_invitations_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_invitations" ADD CONSTRAINT "workspace_invitations_invited_by_user_id_fkey" FOREIGN KEY ("invited_by_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_invitations" ADD CONSTRAINT "workspace_invitations_invited_user_id_fkey" FOREIGN KEY ("invited_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_audit_logs" ADD CONSTRAINT "workspace_audit_logs_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_audit_logs" ADD CONSTRAINT "workspace_audit_logs_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "projects_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_audits" ADD CONSTRAINT "project_audits_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_audits" ADD CONSTRAINT "project_audits_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agreements" ADD CONSTRAINT "agreements_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agreements" ADD CONSTRAINT "agreements_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agreements" ADD CONSTRAINT "agreements_lastUpdatedById_fkey" FOREIGN KEY ("lastUpdatedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agreement_participants" ADD CONSTRAINT "agreement_participants_agreementId_fkey" FOREIGN KEY ("agreementId") REFERENCES "agreements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agreement_participants" ADD CONSTRAINT "agreement_participants_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agreement_audits" ADD CONSTRAINT "agreement_audits_agreementId_fkey" FOREIGN KEY ("agreementId") REFERENCES "agreements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agreement_audits" ADD CONSTRAINT "agreement_audits_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "milestones" ADD CONSTRAINT "milestones_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "milestones" ADD CONSTRAINT "milestones_agreement_participant_id_fkey" FOREIGN KEY ("agreement_participant_id") REFERENCES "agreement_participants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "milestones" ADD CONSTRAINT "milestones_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "milestones" ADD CONSTRAINT "milestones_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "milestone_extensions" ADD CONSTRAINT "milestone_extensions_milestone_id_fkey" FOREIGN KEY ("milestone_id") REFERENCES "milestones"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "milestone_extensions" ADD CONSTRAINT "milestone_extensions_approved_by_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "execution_audits" ADD CONSTRAINT "execution_audits_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "execution_audits" ADD CONSTRAINT "execution_audits_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "execution_audits" ADD CONSTRAINT "execution_audits_milestone_id_fkey" FOREIGN KEY ("milestone_id") REFERENCES "milestones"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "milestone_requirements" ADD CONSTRAINT "milestone_requirements_milestone_id_fkey" FOREIGN KEY ("milestone_id") REFERENCES "milestones"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "milestone_deliverables" ADD CONSTRAINT "milestone_deliverables_milestone_id_fkey" FOREIGN KEY ("milestone_id") REFERENCES "milestones"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "milestone_acceptance_criteria" ADD CONSTRAINT "milestone_acceptance_criteria_milestone_id_fkey" FOREIGN KEY ("milestone_id") REFERENCES "milestones"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_assets" ADD CONSTRAINT "project_assets_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_assets" ADD CONSTRAINT "project_assets_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_asset_files" ADD CONSTRAINT "project_asset_files_project_asset_id_fkey" FOREIGN KEY ("project_asset_id") REFERENCES "project_assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_asset_visibility" ADD CONSTRAINT "project_asset_visibility_project_asset_id_fkey" FOREIGN KEY ("project_asset_id") REFERENCES "project_assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_asset_visibility" ADD CONSTRAINT "project_asset_visibility_agreement_participant_id_fkey" FOREIGN KEY ("agreement_participant_id") REFERENCES "agreement_participants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_asset_visibility" ADD CONSTRAINT "project_asset_visibility_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "milestone_submissions" ADD CONSTRAINT "milestone_submissions_milestone_id_fkey" FOREIGN KEY ("milestone_id") REFERENCES "milestones"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "milestone_submissions" ADD CONSTRAINT "milestone_submissions_submitted_by_id_fkey" FOREIGN KEY ("submitted_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "milestone_submissions" ADD CONSTRAINT "milestone_submissions_reviewed_by_id_fkey" FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submission_attachments" ADD CONSTRAINT "submission_attachments_submission_id_fkey" FOREIGN KEY ("submission_id") REFERENCES "milestone_submissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RevisionRequest" ADD CONSTRAINT "RevisionRequest_milestoneId_fkey" FOREIGN KEY ("milestoneId") REFERENCES "milestones"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RevisionRequest" ADD CONSTRAINT "RevisionRequest_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "milestone_submissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RevisionRequest" ADD CONSTRAINT "RevisionRequest_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_lastMessageId_fkey" FOREIGN KEY ("lastMessageId") REFERENCES "messages"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversation_participants" ADD CONSTRAINT "conversation_participants_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversation_participants" ADD CONSTRAINT "conversation_participants_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messages" ADD CONSTRAINT "messages_reply_to_id_fkey" FOREIGN KEY ("reply_to_id") REFERENCES "messages"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messages" ADD CONSTRAINT "messages_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messages" ADD CONSTRAINT "messages_sender_id_fkey" FOREIGN KEY ("sender_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "message_attachments" ADD CONSTRAINT "message_attachments_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "message_edit_history" ADD CONSTRAINT "message_edit_history_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "message_edit_history" ADD CONSTRAINT "message_edit_history_edited_by_id_fkey" FOREIGN KEY ("edited_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "events_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_recipients" ADD CONSTRAINT "event_recipients_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_recipients" ADD CONSTRAINT "event_recipients_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dispute" ADD CONSTRAINT "Dispute_milestoneId_fkey" FOREIGN KEY ("milestoneId") REFERENCES "milestones"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dispute" ADD CONSTRAINT "Dispute_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "negotiations" ADD CONSTRAINT "negotiations_initiatedById_fkey" FOREIGN KEY ("initiatedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "negotiations" ADD CONSTRAINT "negotiations_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "negotiations" ADD CONSTRAINT "negotiations_milestoneId_fkey" FOREIGN KEY ("milestoneId") REFERENCES "milestones"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dispute_results" ADD CONSTRAINT "dispute_results_disputeId_fkey" FOREIGN KEY ("disputeId") REFERENCES "Dispute"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActionRequest" ADD CONSTRAINT "ActionRequest_disputeResultId_fkey" FOREIGN KEY ("disputeResultId") REFERENCES "dispute_results"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActionRequest" ADD CONSTRAINT "ActionRequest_negotiationId_fkey" FOREIGN KEY ("negotiationId") REFERENCES "negotiations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActionRequestParticipant" ADD CONSTRAINT "ActionRequestParticipant_actionRequestId_fkey" FOREIGN KEY ("actionRequestId") REFERENCES "ActionRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActionRequestParticipant" ADD CONSTRAINT "ActionRequestParticipant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

