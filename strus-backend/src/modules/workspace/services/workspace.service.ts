import type {
  Prisma,
  Workspace,
} from "../../../generated/prisma/client.js";
import type { UpdateMemberRoleDto } from "../dtos/update-member-role.dto.js";
import { WorkspaceRepository } from "../repositories/workspace.repository.js";
import { WorkspaceSlugUtil } from "../utils/workspace-slug.util.js";
import { WorkspaceMapper } from "../mappers/workspace.mapper.js";
import type { CreatePersonalWorkspaceInput } from "../types/create-workspace.types.js";
import crypto from "node:crypto";
import type { CreateWorkspaceDto } from "../dtos/create-workspace.dto.js";
import type { UpdateWorkspaceDto } from "../dtos/update-workspace.dto.js";
import { WorkspaceValidator } from "../validators/workspace.validator.js";
import { AppError } from "../../../core/errors/AppError.js";
import { ErrorCode } from "../../../core/errors/ErrorCodes.js";
import { isPrismaUniqueConstraintError } from "../../../core/errors/prisma-error.js";
import type { WorkspaceResponse } from "../interfaces/workspace-response.interface.js";
import type { MemberListResponse } from "../interfaces/member-list-response.interface.js";
import type { MemberSearchQueryDto } from "../dtos/member-search-query.dto.js";
import { WorkspaceInvitationStatus,WorkspaceRole,WorkspaceType } from "../../../generated/prisma/enums.js";
import type {InvitationQueryDto} from  "../dtos/invitation-query.dto.js"
import { WorkspaceInvitationMapper } from "../mappers/workspace-invitation.mapper.js";
import { WorkspaceInvitationValidator } from "../validators/workspace-invitation.validator.js";
import type { CreateWorkspaceInvitationDto } from "../dtos/create-workspace-invitation.dto.js";
import type { WorkspaceInvitationResponse } from "../interfaces/workspace-invitation-response.interface.js";
import type {InvitationListResponse} from "../interfaces/invitation-list-response.interface.js"
import type { AuditQueryDto } from "../dtos/audit-query.dto.js";
import type { WorkspaceAuditListResponse } from "../interfaces/workspace-audit-list-response.interface.js";
import {
  WorkspaceAuditMapper,
  getAuditTargetUserId,
} from "../mappers/workspace-audit.mapper.js";
import { WorkspaceAuditRepository } from "../repositories/workspace-audit.repository.js";
import { AuditAction } from "../../../generated/prisma/enums.js";
import { ConversationService } from "../../communication/services/conversation.service.js";
import { ConversationParticipantRepository } from "../../communication/repositories/conversation-participant.repository.js";
import { canListWorkspaceInvitations } from "../utils/invitation-access.js";

import { prisma } from "../../../core/database/prisma.js";
import { getIO } from "../../../core/socket/socket.js";
import { SocketEvents } from "../../../core/socket/socket-events.js";
import { leaveConversationRooms } from "../../../core/socket/leave-conversation-rooms.js";
import { WorkspacePublisher } from "../../event/publishers/workspace.publisher.js";
import { WorkspaceCache } from "../cache/workspace.cache.js";
import { WorkspaceMemberCache } from "../cache/workspace-member.cache.js";
import { WorkspaceInvitationCache } from "../cache/workspace-invitation.cache.js";
import { ProjectCache } from "../../project/cache/project.cache.js";
import { ConversationRepository } from "../../communication/repositories/conversation.repository.js";

export class WorkspaceService {

  private static readonly INVITATION_EXPIRY_DAYS = 7;

  static async createPersonalWorkspace(
    tx: Prisma.TransactionClient,
    input: CreatePersonalWorkspaceInput
  ): Promise<void> {
    const workspaceName =
      input.firstName && input.lastName
        ? `${input.firstName} ${input.lastName}'s Workspace`
        : "Personal Workspace";

    const baseSlug =
      WorkspaceSlugUtil.generate(input.username) ||
      "workspace";

    let slug = baseSlug;

    while (
      await WorkspaceRepository.slugExists(slug, tx)
    ) {
      slug = `${baseSlug}-${crypto.randomUUID().slice(0, 8)}`;
    }

    const workspace = await WorkspaceRepository.createWorkspace(tx, {
      ownerId: input.userId,
      name: workspaceName,
      slug,
      description: null,
      workspaceType: WorkspaceType.PERSONAL,
    });

    await WorkspaceRepository.createWorkspaceMember(tx, {
      workspaceId: workspace.id,
      userId: input.userId,
      role: WorkspaceRole.OWNER,
    });

    await ConversationService.initializeWorkspaceConversation(
  tx,
  workspace.id,
  [input.userId]
);
  }


  static async createTeamWorkspace(
  tx: Prisma.TransactionClient,
  ownerId: string,
  data: CreateWorkspaceDto
): Promise<Workspace> {
  WorkspaceValidator.validateName(data.name);

  WorkspaceValidator.validateDescription(
    data.description
  );

  let slug = WorkspaceSlugUtil.generate(data.name);

  const exists =
    await WorkspaceRepository.slugExists(slug);

  if (exists) {
    slug = `${slug}-${crypto.randomUUID().slice(0, 8)}`;
  }

  const workspace =
    await WorkspaceRepository.createWorkspace(tx, {
      ownerId,
      name: data.name.trim(),
      slug,
      description: data.description?.trim() ?? null,
      workspaceType: WorkspaceType.TEAM,
    });
  
  await WorkspaceAuditRepository.create(tx, {
  workspaceId: workspace.id,
  actorId: ownerId,
  action: AuditAction.WORKSPACE_CREATED,
});

  await WorkspaceRepository.createWorkspaceMember(tx, {
    workspaceId: workspace.id,
    userId: ownerId,
    role: WorkspaceRole.OWNER,
  });

  await ConversationService.initializeWorkspaceConversation(
  tx,
  workspace.id,
  [ownerId]
);

  return workspace;
}

static async getUserWorkspaces(
  userId: string
): Promise<WorkspaceResponse[]> {
  const memberships =
    await WorkspaceRepository.findUserWorkspaces(
      userId
    );

  return memberships.map((membership) =>
    WorkspaceMapper.toResponse(
      membership.workspace,
      membership.role
    )
  );
}

static async getWorkspace(
  workspaceId: string,
  userId: string
): Promise<WorkspaceResponse>  {
  const membership =
    await WorkspaceRepository.findById(
      workspaceId,
      userId
    );

  if (!membership) {
    throw new AppError(
      "Workspace not found.",
      404,
      ErrorCode.WORKSPACE_NOT_FOUND
    );
  }

  return WorkspaceMapper.toResponse(
    membership.workspace,
    membership.role
  );
}

static async getWorkspaceRole(
  workspaceId: string,
  userId: string
): Promise<WorkspaceRole> {
  const membership =
    await WorkspaceRepository.findById(
      workspaceId,
      userId
    );

  if (!membership) {
    throw new AppError(
      "Workspace not found.",
      404,
      ErrorCode.WORKSPACE_NOT_FOUND
    );
  }

  return membership.role;
}

static async updateWorkspace(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  userId: string,
  data: UpdateWorkspaceDto
): Promise<Workspace>  {
  const membership =
    await WorkspaceRepository.findById(
      workspaceId,
      userId
    );

  if (!membership) {
    throw new AppError(
      "Workspace not found.",
      404,
      ErrorCode.WORKSPACE_NOT_FOUND
    );
  }

  if (
    membership.workspace.workspaceType ===
    WorkspaceType.PERSONAL
  ) {
    throw new AppError(
      "Personal workspaces cannot be updated.",
      403,
      ErrorCode.PERSONAL_WORKSPACE_OPERATION_NOT_ALLOWED
    );
  }

  if (
    membership.role !== WorkspaceRole.OWNER
  ) {
    throw new AppError(
      "Only the workspace owner can update the workspace.",
      403,
      ErrorCode.INSUFFICIENT_PERMISSIONS
    );
  }

  const updateData: Prisma.WorkspaceUpdateInput =
    {};

  if (
    data.name &&
    data.name.trim() !==
      membership.workspace.name
  ) {
    WorkspaceValidator.validateName(
      data.name
    );

    let slug =
      WorkspaceSlugUtil.generate(
        data.name
      );

    const exists =
      await WorkspaceRepository.slugExists(
        slug
      );

    if (exists) {
      slug = `${slug}-${crypto
        .randomUUID()
        .slice(0, 8)}`;
    }

    updateData.name = data.name.trim();
    updateData.slug = slug;
  }

  if (
    data.description !== undefined
  ) {
    WorkspaceValidator.validateDescription(
      data.description
    );

    updateData.description =
      data.description?.trim() ?? null;
  }

  await WorkspaceAuditRepository.create(tx, {
  workspaceId,
  actorId: userId,
  action: AuditAction.WORKSPACE_UPDATED,
});

  return WorkspaceRepository.updateWorkspace(
    tx,
    workspaceId,
    updateData
  );
}

static async deleteWorkspace(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  userId: string
): Promise<{
  workspaceId: string;
  workspaceName: string;
  recipientIds: string[];
}> {
  const membership =
    await WorkspaceRepository.findWorkspaceForDeletion(
      workspaceId,
      userId
    );

  if (!membership) {
    throw new AppError(
      "Workspace not found.",
      404,
      ErrorCode.WORKSPACE_NOT_FOUND
    );
  }

  if (
    membership.workspace.workspaceType ===
    WorkspaceType.PERSONAL
  ) {
    throw new AppError(
      "Personal workspaces cannot be deleted.",
      403,
      ErrorCode.PERSONAL_WORKSPACE_OPERATION_NOT_ALLOWED
    );
  }

  if (
    membership.role !== WorkspaceRole.OWNER
  ) {
    throw new AppError(
      "Only the workspace owner can delete the workspace.",
      403,
      ErrorCode.INSUFFICIENT_PERMISSIONS
    );
  }

  // Projects reference workspaces with RESTRICT. Confirm the dependent rows
  // on the same transaction as the delete and surface them as a controlled
  // 409 instead of letting the database raise a raw FK error.
  const dependencies =
    await WorkspaceRepository.findDeletionDependencies(
      workspaceId,
      tx
    );

  if (dependencies.count > 0) {
    throw new AppError(
      `Workspace has ${dependencies.count} dependent project(s). Delete or move them before deleting the workspace.`,
      409,
      ErrorCode.WORKSPACE_HAS_DEPENDENCIES,
      true,
      {
        workspaceId,
        projectCount: dependencies.count,
        projects: dependencies.projects,
        truncated:
          dependencies.count >
          dependencies.projects.length,
      }
    );
  }

  const recipientIds =
    membership.workspace.members.map(
      (member) => member.userId
    );

  await WorkspaceAuditRepository.create(tx, {
    workspaceId,
    actorId: userId,
    action: AuditAction.WORKSPACE_DELETED,
  });

  await WorkspaceRepository.deleteWorkspace(
    tx,
    workspaceId
  );

  return {
    workspaceId,
    workspaceName:
      membership.workspace.name,
    recipientIds,
  };
}

static async getWorkspaceMembers(
  workspaceId: string,
  userId: string,
  query: MemberSearchQueryDto
): Promise<MemberListResponse> {
  // ------------------------------------------
  // Verify Membership
  // ------------------------------------------

  const membership =
    await WorkspaceRepository.findById(
      workspaceId,
      userId
    );

  if (!membership) {
    throw new AppError(
      "Workspace not found.",
      404,
      ErrorCode.WORKSPACE_NOT_FOUND
    );
  }

  const page = query.page ?? 1;

  const limit = query.limit ?? 20;

  const {
    members,
    total,
  } =
    await WorkspaceRepository.searchWorkspaceMembers(
      workspaceId,
      query.search,
      page,
      limit
    );

  return {
    members:
  WorkspaceMapper.toMemberResponseList(
    members
  ),

    pagination: {
      page,

      limit,

      total,

      totalPages: Math.ceil(
        total / limit
      ),

      hasNext:
        page * limit < total,
    },
  };
}

static async updateMemberRole(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  ownerId: string,
  memberId: string,
  data: UpdateMemberRoleDto
): Promise<void> {
  // ------------------------------------------
  // Verify requester
  // ------------------------------------------

  const requester =
    await WorkspaceRepository.findById(
      workspaceId,
      ownerId
    );

  if (!requester) {
    throw new AppError(
      "Workspace not found.",
      404,
      ErrorCode.WORKSPACE_NOT_FOUND
    );
  }

  // ------------------------------------------
  // Personal workspace
  // ------------------------------------------

  if (
    requester.workspace.workspaceType ===
    WorkspaceType.PERSONAL
  ) {
    throw new AppError(
      "Personal workspace members cannot be modified.",
      403,
      ErrorCode.PERSONAL_WORKSPACE_OPERATION_NOT_ALLOWED
    );
  }

  // ------------------------------------------
  // Owner check
  // ------------------------------------------

  if (
    requester.role !== WorkspaceRole.OWNER
  ) {
    throw new AppError(
      "Only the workspace owner can update member roles.",
      403,
      ErrorCode.INSUFFICIENT_PERMISSIONS
    );
  }

  // ------------------------------------------
  // Cannot modify yourself
  // ------------------------------------------

  if (ownerId === memberId) {
    throw new AppError(
      "You cannot modify your own role.",
      400,
      ErrorCode.INVALID_INVITATION
    );
  }

  // ------------------------------------------
  // Target member
  // ------------------------------------------

  const member =
    await WorkspaceRepository.findMember(
      workspaceId,
      memberId
    );

  if (!member) {
    throw new AppError(
      "Member not found.",
      404,
      ErrorCode.MEMBER_NOT_FOUND
    );
  }

  // ------------------------------------------
  // Cannot modify owner
  // ------------------------------------------

  if (
    member.role === WorkspaceRole.OWNER
  ) {
    throw new AppError(
      "Owner role cannot be modified.",
      400,
      ErrorCode.INVALID_OPERATION
    );
  }

  // ------------------------------------------
  // No change
  // ------------------------------------------

  if (member.role === data.role) {
    throw new AppError(
      "Member already has this role.",
      400,
      ErrorCode.INVALID_OPERATION
    );
  }

  // ------------------------------------------
  // Update
  // ------------------------------------------

  await WorkspaceAuditRepository.create(tx, {
  workspaceId,
  actorId: ownerId,

  action:
    data.role === WorkspaceRole.ADMIN
      ? AuditAction.MEMBER_PROMOTED
      : AuditAction.MEMBER_DEMOTED,

  entityId: memberId,
});

  await WorkspaceRepository.updateMemberRole(
    tx,
    workspaceId,
    memberId,
    data.role
  );
}

static async createInvitation(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  ownerId: string,
  dto: CreateWorkspaceInvitationDto
): Promise<WorkspaceInvitationResponse> {
  // ------------------------------------------
  // Workspace Access
  // ------------------------------------------

  const requester =
    await WorkspaceRepository.findById(
      workspaceId,
      ownerId
    );

  if (!requester) {
    throw new AppError(
      "Workspace not found.",
      404,
      ErrorCode.WORKSPACE_NOT_FOUND
    );
  }

  // ------------------------------------------
  // Personal Workspace
  // ------------------------------------------

  if (
    requester.workspace.workspaceType ===
    WorkspaceType.PERSONAL
  ) {
    throw new AppError(
      "Cannot invite members to a personal workspace.",
      403,
      ErrorCode.PERSONAL_WORKSPACE_OPERATION_NOT_ALLOWED
    );
  }

  // ------------------------------------------
  // Owner & Admin Only
  // ------------------------------------------

  if (
  requester.role !== WorkspaceRole.OWNER &&
  requester.role !== WorkspaceRole.ADMIN
) {
  throw new AppError(
    "You do not have permission to invite members.",
    403,
    ErrorCode.INSUFFICIENT_PERMISSIONS
  );
}

  // ------------------------------------------
  // Normalize Email
  // ------------------------------------------

  const identifier =
  WorkspaceInvitationValidator.validateIdentifier(
    dto.identifier
  );

const user =
  await WorkspaceRepository.findUserByIdentifier(
    identifier
  );

if (!user) {
  throw new AppError(
    "User not found.",
    404,
    ErrorCode.USER_NOT_FOUND
  );
}

  // ------------------------------------------
// Already a Member
// ------------------------------------------

const existingMember =
  await WorkspaceRepository.findMember(
    workspaceId,
    user.id,
    tx
  );

if (existingMember) {
  throw new AppError(
    "User is already a workspace member.",
    409,
    ErrorCode.MEMBER_ALREADY_EXISTS
  );
}

  // ------------------------------------------
  // Existing Invitation
  // ------------------------------------------

  const existingInvitation =
    await WorkspaceRepository.findPendingInvitation(
  workspaceId,
  user.id,
  tx
);

  if (existingInvitation) {
    throw new AppError(
      "Invitation already exists.",
      409,
      ErrorCode.INVITATION_ALREADY_EXISTS
    );
  }

  // ------------------------------------------
  // Expiry
  // ------------------------------------------

  const expiresAt = new Date();

  expiresAt.setDate(
    expiresAt.getDate() +
      this.INVITATION_EXPIRY_DAYS
  );

  // ------------------------------------------
  // Create
  // ------------------------------------------

  let invitation: Awaited<
    ReturnType<typeof WorkspaceRepository.createInvitation>
  >;

  try {
    invitation =
      await WorkspaceRepository.createInvitation(
        tx,
        {
          workspaceId,
          invitedByUserId: ownerId,
          invitedUserId: user.id,
          expiresAt,
        }
      );
  } catch (error) {
    // The duplicate pre-check is transactional; the partial unique index
    // still decides concurrent requests.
    if (isPrismaUniqueConstraintError(error)) {
      throw new AppError(
        "Invitation already exists.",
        409,
        ErrorCode.INVITATION_ALREADY_EXISTS
      );
    }

    throw error;
  }

await WorkspaceAuditRepository.create(tx, {
  workspaceId,
  actorId: ownerId,
  action: AuditAction.INVITATION_CREATED,

  entityId: invitation.id,

  // Store minimal identity alongside the ID so activity rendering never
  // needs to display a raw UUID. Historical records without these fields
  // are resolved in the audit mapper.
  metadata: {
    invitedUserId: user.id,
    invitedUsername: user.profile?.username ?? null,
    invitedFirstName: user.profile?.firstName ?? null,
    invitedLastName: user.profile?.lastName ?? null,
  },
});

  return WorkspaceInvitationMapper.toResponse(
    invitation
  );
}

static async getWorkspaceInvitations(
  workspaceId: string,
  userId: string,
  query: InvitationQueryDto
): Promise<InvitationListResponse> {
  const membership =
    await WorkspaceRepository.findById(
      workspaceId,
      userId
    );

  if (!membership) {
    throw new AppError(
      "Workspace not found.",
      404,
      ErrorCode.WORKSPACE_NOT_FOUND
    );
  }

  // Documented workspace rule: only the OWNER may list invitations.
  if (!canListWorkspaceInvitations(membership.role)) {
    throw new AppError(
      "Only the workspace owner can view invitations.",
      403,
      ErrorCode.INSUFFICIENT_PERMISSIONS
    );
  }

  const page = query.page ?? 1;

  const limit = query.limit ?? 20;

  const {
    invitations,
    total,
  } =
    await WorkspaceRepository.findWorkspaceInvitations(
      workspaceId,
      page,
      limit
    );

  return {
    invitations:
      WorkspaceInvitationMapper.toResponseList(
        invitations
      ),

    pagination: {
      page,

      limit,

      total,

      totalPages: Math.ceil(
        total / limit
      ),

      hasNext:
        page * limit < total,
    },
  };
}

static async acceptInvitation(
  tx: Prisma.TransactionClient,
  invitationId: string,
  userId: string
): Promise<{
  workspaceId: string;
  expired?: boolean;
}> {
  const invitation =
    await WorkspaceRepository.findInvitationById(
      invitationId,
      tx
    );

  if (!invitation) {
    throw new AppError(
      "Invitation not found.",
      404,
      ErrorCode.INVITATION_NOT_FOUND
    );
  }

  if (
    invitation.invitedUserId !==
    userId
  ) {
    throw new AppError(
      "You are not the recipient of this invitation.",
      403,
      ErrorCode.INSUFFICIENT_PERMISSIONS
    );
  }

  if (
    invitation.status !==
    WorkspaceInvitationStatus.PENDING
  ) {
    throw new AppError(
      "Invitation is no longer valid.",
      400,
      ErrorCode.INVALID_OPERATION
    );
  }

  if (
    invitation.expiresAt < new Date()
  ) {
    await WorkspaceRepository.updateInvitationStatus(
      tx,
      invitation.id,
      WorkspaceInvitationStatus.EXPIRED
    );

    return {
      workspaceId: invitation.workspaceId,
      expired: true,
    };
  }

  const existingMember =
    await WorkspaceRepository.findAcceptedMember(
      invitation.workspaceId,
      userId,
      tx
    );

  if (existingMember) {
    throw new AppError(
      "Already a workspace member.",
      409,
      ErrorCode.MEMBER_ALREADY_EXISTS
    );
  }

  // ------------------------------------------
  // Claim Pending Invitation
  // ------------------------------------------

  const claimed =
    await WorkspaceRepository.claimPendingInvitation(
      tx,
      invitation.id,
      WorkspaceInvitationStatus.ACCEPTED
    );

  if (claimed !== 1) {
    throw new AppError(
      "Invitation is no longer valid.",
      409,
      ErrorCode.CONFLICT
    );
  }

  // ------------------------------------------
  // Create Workspace Member
  // ------------------------------------------

  await WorkspaceRepository.createWorkspaceMember(
    tx,
    {
      workspaceId: invitation.workspaceId,
      userId,
      role: WorkspaceRole.MEMBER,
    }
  );

  // ------------------------------------------
  // Add User to Workspace Conversation
  // ------------------------------------------

  const membership =
    await WorkspaceRepository.findById(
      invitation.workspaceId,
      userId
    );

  if (invitation.workspace?.conversation?.id) {
    await ConversationParticipantRepository.createMany(
      tx,
      [
        {
          conversationId: invitation.workspace.conversation.id,
          userId,
        },
      ]
    );
  }

  // ------------------------------------------
  // Audit Logs
  // ------------------------------------------

  await WorkspaceAuditRepository.create(tx, {
    workspaceId: invitation.workspaceId,
    actorId: userId,
    action: AuditAction.INVITATION_ACCEPTED,
    entityId: invitation.id,
  });

  await WorkspaceAuditRepository.create(tx, {
    workspaceId: invitation.workspaceId,
    actorId: userId,
    action: AuditAction.MEMBER_JOINED,
    entityId: userId,
  });

  return {
    workspaceId: invitation.workspaceId,
  };
}

static async declineInvitation(
  tx: Prisma.TransactionClient,
  invitationId: string,
  userId: string
): Promise<{
  workspaceId: string;
  expired?: boolean;
}> {
  const invitation =
    await WorkspaceRepository.findInvitationById(
      invitationId,
      tx
    );

  if (!invitation) {
    throw new AppError(
      "Invitation not found.",
      404,
      ErrorCode.INVITATION_NOT_FOUND
    );
  }

  if (
    invitation.invitedUserId !==
    userId
  ) {
    throw new AppError(
      "You are not the recipient of this invitation.",
      403,
      ErrorCode.INSUFFICIENT_PERMISSIONS
    );
  }

  if (
    invitation.status !==
    WorkspaceInvitationStatus.PENDING
  ) {
    throw new AppError(
      "Invitation is no longer valid.",
      400,
      ErrorCode.INVALID_OPERATION
    );
  }

  if (
    invitation.expiresAt < new Date()
  ) {
    await WorkspaceRepository.updateInvitationStatus(
      tx,
      invitation.id,
      WorkspaceInvitationStatus.EXPIRED
    );

    return {
      workspaceId: invitation.workspaceId,
      expired: true,
    };
  }

  const claimed =
    await WorkspaceRepository.claimPendingInvitation(
      tx,
      invitation.id,
      WorkspaceInvitationStatus.DECLINED
    );

  if (claimed !== 1) {
    throw new AppError(
      "Invitation is no longer valid.",
      409,
      ErrorCode.CONFLICT
    );
  }

  await WorkspaceAuditRepository.create(tx, {
    workspaceId: invitation.workspaceId,
    actorId: userId,
    action: AuditAction.INVITATION_DECLINED,
    entityId: invitation.id,
  });

  return {
    workspaceId:
      invitation.workspaceId,
  };
}

static async cancelInvitation(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  ownerId: string,
  invitationId: string
): Promise<{
  invitedUserId: string;
}> {
  const requester =
    await WorkspaceRepository.findById(
      workspaceId,
      ownerId
    );

  if (!requester) {
    throw new AppError(
      "Workspace not found.",
      404,
      ErrorCode.WORKSPACE_NOT_FOUND
    );
  }

  if (
    requester.workspace.workspaceType ===
    WorkspaceType.PERSONAL
  ) {
    throw new AppError(
      "Personal workspaces do not support invitations.",
      403,
      ErrorCode.PERSONAL_WORKSPACE_OPERATION_NOT_ALLOWED
    );
  }

  if (
    requester.role !== WorkspaceRole.OWNER
  ) {
    throw new AppError(
      "Only the workspace owner can cancel invitations.",
      403,
      ErrorCode.INSUFFICIENT_PERMISSIONS
    );
  }

  const invitation =
    await WorkspaceRepository.findInvitationById(
      invitationId,
      tx
    );

  if (!invitation) {
    throw new AppError(
      "Invitation not found.",
      404,
      ErrorCode.INVITATION_NOT_FOUND
    );
  }

  if (
    invitation.workspaceId !==
    workspaceId
  ) {
    throw new AppError(
      "Invitation does not belong to this workspace.",
      404,
      ErrorCode.INVITATION_NOT_FOUND
    );
  }

  await WorkspaceAuditRepository.create(tx, {
    workspaceId,
    actorId: ownerId,
    action: AuditAction.INVITATION_CANCELLED,
    entityId: invitation.id,
  });

  await WorkspaceRepository.deleteInvitation(
    tx,
    invitationId
  );

  return {
    invitedUserId:
      invitation.invitedUserId,
  };
}

static async removeMember(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  ownerId: string,
  memberId: string
): Promise<void> {
  const requester =
    await WorkspaceRepository.findById(
      workspaceId,
      ownerId
    );

  if (!requester) {
    throw new AppError(
      "Workspace not found.",
      404,
      ErrorCode.WORKSPACE_NOT_FOUND
    );
  }

  if (
    requester.workspace.workspaceType ===
    WorkspaceType.PERSONAL
  ) {
    throw new AppError(
      "Members cannot be removed from a personal workspace.",
      403,
      ErrorCode.PERSONAL_WORKSPACE_OPERATION_NOT_ALLOWED
    );
  }

  if (
    requester.role !== WorkspaceRole.OWNER
  ) {
    throw new AppError(
      "Only the workspace owner can remove members.",
      403,
      ErrorCode.INSUFFICIENT_PERMISSIONS
    );
  }

  if (ownerId === memberId) {
    throw new AppError(
      "Owner cannot remove themselves.",
      400,
      ErrorCode.INVALID_OPERATION
    );
  }

  const member =
    await WorkspaceRepository.findMember(
      workspaceId,
      memberId
    );

  if (!member) {
    throw new AppError(
      "Member not found.",
      404,
      ErrorCode.MEMBER_NOT_FOUND
    );
  }

  if (
    member.role === WorkspaceRole.OWNER
  ) {
    throw new AppError(
      "Workspace owner cannot be removed.",
      400,
      ErrorCode.INVALID_OPERATION
    );
  }

  await WorkspaceAuditRepository.create(tx, {
  workspaceId,
  actorId: ownerId,
  action: AuditAction.MEMBER_REMOVED,

  entityId: memberId,
});

  await WorkspaceRepository.removeMember(
    tx,
    workspaceId,
    memberId
  );

  if (requester.workspace.conversation) {
  await ConversationParticipantRepository.deleteMany(
    tx,
    requester.workspace.conversation.id,
    [memberId]
  );
}
}

static async leaveWorkspace(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  userId: string
): Promise<void> {
  const membership =
    await WorkspaceRepository.findById(
      workspaceId,
      userId
    );

  if (!membership) {
    throw new AppError(
      "Workspace not found.",
      404,
      ErrorCode.WORKSPACE_NOT_FOUND
    );
  }

  if (
    membership.workspace.workspaceType ===
    WorkspaceType.PERSONAL
  ) {
    throw new AppError(
      "Personal workspace cannot be left.",
      403,
      ErrorCode.PERSONAL_WORKSPACE_OPERATION_NOT_ALLOWED
    );
  }

  if (
    membership.role === WorkspaceRole.OWNER
  ) {
    throw new AppError(
      "Transfer ownership before leaving the workspace.",
      400,
      ErrorCode.INVALID_OPERATION
    );
  }

  await WorkspaceAuditRepository.create(tx, {
  workspaceId,
  actorId: userId,
  action: AuditAction.MEMBER_REMOVED,

  entityId: userId,
});

  await WorkspaceRepository.leaveWorkspace(
    tx,
    workspaceId,
    userId
  );
if (membership.workspace.conversation) {
  await ConversationParticipantRepository.deleteMany(
    tx,
    membership.workspace.conversation.id,
    [userId]
  );
}
}

static async transferOwnership(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  ownerId: string,
  newOwnerId: string
): Promise<void> {
  const requester =
    await WorkspaceRepository.findById(
      workspaceId,
      ownerId
    );

  if (!requester) {
    throw new AppError(
      "Workspace not found.",
      404,
      ErrorCode.WORKSPACE_NOT_FOUND
    );
  }

  if (
    requester.workspace.workspaceType ===
    WorkspaceType.PERSONAL
  ) {
    throw new AppError(
      "Personal workspace ownership cannot be transferred.",
      403,
      ErrorCode.PERSONAL_WORKSPACE_OPERATION_NOT_ALLOWED
    );
  }

  if (
    requester.role !== WorkspaceRole.OWNER
  ) {
    throw new AppError(
      "Only the owner can transfer ownership.",
      403,
      ErrorCode.INSUFFICIENT_PERMISSIONS
    );
  }

  if (ownerId === newOwnerId) {
    throw new AppError(
      "User is already the owner.",
      400,
      ErrorCode.INVALID_OPERATION
    );
  }

  const newOwner =
    await WorkspaceRepository.findMember(
      workspaceId,
      newOwnerId
    );

  if (!newOwner) {
    throw new AppError(
      "Target user is not a workspace member.",
      404,
      ErrorCode.MEMBER_NOT_FOUND
    );
  }

  await WorkspaceRepository.updateMemberRole(
    tx,
    workspaceId,
    ownerId,
    WorkspaceRole.ADMIN
  );

  await WorkspaceRepository.updateMemberRole(
    tx,
    workspaceId,
    newOwnerId,
    WorkspaceRole.OWNER
  );

  // Resolve the new owner's identity once so the audit event carries a
  // human-readable label instead of a raw UUID.
  const [newOwnerIdentity] =
    await WorkspaceRepository.findUsersByIds([newOwnerId]);

  await WorkspaceAuditRepository.create(tx, {
  workspaceId,
  actorId: ownerId,
  action: AuditAction.OWNERSHIP_TRANSFERRED,

  entityId: newOwnerId,

  metadata: {
    previousOwnerId: ownerId,
    newOwnerId,
    newOwnerUsername:
      newOwnerIdentity?.profile?.username ?? null,
    newOwnerFirstName:
      newOwnerIdentity?.profile?.firstName ?? null,
    newOwnerLastName:
      newOwnerIdentity?.profile?.lastName ?? null,
  },
});

  await WorkspaceRepository.updateWorkspaceOwner(
    tx,
    workspaceId,
    newOwnerId
  );
}

static async getAuditLogs(
  workspaceId: string,
  userId: string,
  query: AuditQueryDto
): Promise<WorkspaceAuditListResponse> {
  const membership =
    await WorkspaceRepository.findById(
      workspaceId,
      userId
    );

  if (!membership) {
    throw new AppError(
      "Workspace not found.",
      404,
      ErrorCode.WORKSPACE_NOT_FOUND
    );
  }

  const page = query.page;

  const limit = query.limit;

  const {
    logs,
    total,
  } =
    await WorkspaceAuditRepository.findByWorkspace(
      workspaceId,
      page,
      limit
    );

  // Resolve target identities for historical records that stored only an ID.
  // New records carry identity in metadata and are skipped here. One batch
  // query per page, never per activity item.
  const unresolvedTargetIds = new Set<string>();

  for (const log of logs) {
    const targetId =
      getAuditTargetUserId(log);

    if (!targetId) {
      continue;
    }

    const metadata =
      log.metadata &&
      typeof log.metadata === "object" &&
      !Array.isArray(log.metadata)
        ? (log.metadata as Record<string, unknown>)
        : {};

    const hasStoredIdentity =
      log.action === "INVITATION_CREATED"
        ? Boolean(
            metadata.invitedUsername ||
              metadata.invitedFirstName ||
              metadata.invitedLastName
          )
        : Boolean(
            metadata.newOwnerUsername ||
              metadata.newOwnerFirstName ||
              metadata.newOwnerLastName
          );

    if (!hasStoredIdentity) {
      unresolvedTargetIds.add(targetId);
    }
  }

  const resolvedUsers =
    new Map<
      string,
      {
        id: string;
        username: string | null;
        firstName: string | null;
        lastName: string | null;
      }
    >();

  if (unresolvedTargetIds.size > 0) {
    const users =
      await WorkspaceRepository.findUsersByIds(
        Array.from(unresolvedTargetIds)
      );

    for (const user of users) {
      resolvedUsers.set(user.id, {
        id: user.id,
        username: user.profile?.username ?? null,
        firstName: user.profile?.firstName ?? null,
        lastName: user.profile?.lastName ?? null,
      });
    }
  }

  return {
    logs:
      WorkspaceAuditMapper.toResponseList(
        logs,
        resolvedUsers
      ),

    pagination: {
      page,

      limit,

      total,

      totalPages: Math.ceil(
        total / limit
      ),

      hasNext:
        page * limit < total,
    },
  };
}


static async getPendingInvitationsForUser(
  userId: string
) {
  const invitations =
    await WorkspaceRepository.findPendingInvitationsForUser(
      userId
    );

  return invitations.map((invitation) => ({
    id: invitation.id,

    status: invitation.status,

    expiresAt: invitation.expiresAt,

    createdAt: invitation.createdAt,

    workspace: {
      id: invitation.workspace.id,
      name: invitation.workspace.name,
      slug: invitation.workspace.slug,
      description: invitation.workspace.description,
      workspaceType:
        invitation.workspace.workspaceType,

      owner: {
        id: invitation.workspace.owner.id,
        username:
          invitation.workspace.owner.profile?.username ?? "",
        firstName:
          invitation.workspace.owner.profile?.firstName ?? "",
        lastName:
          invitation.workspace.owner.profile?.lastName ?? "",
        // Never expose the permanent Cloudinary URL.
        avatarUrl: null,
      },
    },

    invitedBy: {
      id: invitation.invitedBy.id,
      username:
        invitation.invitedBy.profile?.username ?? "",
      firstName:
        invitation.invitedBy.profile?.firstName ?? "",
      lastName:
        invitation.invitedBy.profile?.lastName ?? "",
      // Never expose the permanent Cloudinary URL.
      avatarUrl: null,
    },
  }));
}

  // ==================================================
  // Transactional Flows (controller orchestration moved here)
  // ==================================================

  static async createWorkspaceFlow(
    userId: string,
    dto: CreateWorkspaceDto
  ) {
    const workspace = await prisma.$transaction(
      async (tx) =>
        this.createTeamWorkspace(tx, userId, dto)
    );

    await WorkspacePublisher.publishWorkspaceCreated({
      workspaceId: workspace.id,
      workspaceName: workspace.name,
      workspaceType: workspace.workspaceType,
      ownerId: workspace.ownerId,
      createdById: userId,
      recipientIds: [workspace.ownerId],
    });

    await WorkspaceCache.invalidate(userId);
    await WorkspaceCache.invalidateDashboard(userId);

    return workspace;
  }

  static async updateWorkspaceFlow(
    workspaceId: string,
    userId: string,
    dto: UpdateWorkspaceDto
  ) {
    const workspace = await prisma.$transaction(
      async (tx) =>
        this.updateWorkspace(tx, workspaceId, userId, dto)
    );

    await Promise.all([
      WorkspaceCache.invalidate(userId),
      WorkspaceCache.invalidateWorkspace(workspaceId),
    ]);

    getIO()
      .to(`workspace:${workspaceId}`)
      .emit(SocketEvents.WORKSPACE_UPDATED, {
        workspaceId,
      });

    return workspace;
  }

  static async deleteWorkspaceFlow(
    workspaceId: string,
    userId: string
  ) {
    const deletedWorkspace = await prisma.$transaction(
      async (tx) =>
        this.deleteWorkspace(tx, workspaceId, userId)
    );

    getIO()
      .to(`workspace:${workspaceId}`)
      .emit(SocketEvents.WORKSPACE_DELETED, {
        workspaceId,
      });

    const workspaceSockets = await getIO()
      .in(`workspace:${workspaceId}`)
      .fetchSockets();

    for (const socket of workspaceSockets) {
      socket.leave(`workspace:${workspaceId}`);
    }

    await WorkspacePublisher.publishWorkspaceDeleted({
      workspaceId: deletedWorkspace.workspaceId,
      workspaceName: deletedWorkspace.workspaceName,
      createdById: userId,
      recipientIds: deletedWorkspace.recipientIds,
    });

    const cacheUserIds = new Set([
      userId,
      ...deletedWorkspace.recipientIds,
    ]);

    await Promise.all([
      ...Array.from(cacheUserIds).map((id) =>
        WorkspaceCache.invalidate(id)
      ),
      WorkspaceCache.invalidateWorkspace(workspaceId),
    ]);

    return deletedWorkspace;
  }

  static async updateMemberRoleFlow(
    workspaceId: string,
    ownerId: string,
    memberId: string,
    dto: UpdateMemberRoleDto
  ) {
    await prisma.$transaction(
      async (tx) =>
        this.updateMemberRole(
          tx,
          workspaceId,
          ownerId,
          memberId,
          dto
        )
    );

    getIO()
      .to(`workspace:${workspaceId}`)
      .emit(SocketEvents.MEMBER_ROLE_UPDATED, {
        workspaceId,
        memberId,
        role: dto.role,
      });

    await Promise.all([
      WorkspaceMemberCache.invalidateWorkspace(workspaceId),
      ProjectCache.invalidateWorkspace(workspaceId),
    ]);
  }

  static async createInvitationFlow(
    workspaceId: string,
    ownerId: string,
    dto: CreateWorkspaceInvitationDto
  ) {
    const invitation = await prisma.$transaction(
      async (tx) =>
        this.createInvitation(tx, workspaceId, ownerId, dto)
    );

    await WorkspaceInvitationCache.invalidateWorkspace(
      workspaceId
    );

    getIO()
      .to(`user:${invitation.invitedUserId}`)
      .emit(SocketEvents.INVITATION_CREATED, invitation);

    getIO()
      .to(`workspace:${workspaceId}`)
      .emit(SocketEvents.INVITATION_CREATED, {
        workspaceId,
        invitationId: invitation.id,
      });

    return invitation;
  }

  static async acceptInvitationFlow(
    invitationId: string,
    userId: string
  ) {
    const result = await prisma.$transaction(
      async (tx) =>
        this.acceptInvitation(tx, invitationId, userId)
    );

    if (result.expired) {
      return result;
    }

    await WorkspacePublisher.publishWorkspaceMemberJoined({
      createdById: userId,
      workspaceId: result.workspaceId,
      joinedUserId: userId,
    });

    const sockets = await getIO()
      .in(`user:${userId}`)
      .fetchSockets();

    for (const socket of sockets) {
      socket.join(`workspace:${result.workspaceId}`);
    }

    getIO()
      .to(`workspace:${result.workspaceId}`)
      .emit(SocketEvents.MEMBER_JOINED, {
        workspaceId: result.workspaceId,
        userId,
      });

    await Promise.all([
      WorkspaceCache.invalidate(userId),
      WorkspaceMemberCache.invalidateWorkspace(
        result.workspaceId
      ),
      WorkspaceInvitationCache.invalidateWorkspace(
        result.workspaceId
      ),
    ]);

    return result;
  }

  static async declineInvitationFlow(
    invitationId: string,
    userId: string
  ) {
    const result = await prisma.$transaction(
      async (tx) =>
        this.declineInvitation(tx, invitationId, userId)
    );

    if (result.expired) {
      return result;
    }

    getIO()
      .to(`workspace:${result.workspaceId}`)
      .emit(SocketEvents.INVITATION_DECLINED, {
        workspaceId: result.workspaceId,
        invitationId,
      });

    await WorkspaceInvitationCache.invalidateWorkspace(
      result.workspaceId
    );

    return result;
  }

  static async cancelInvitationFlow(
    workspaceId: string,
    ownerId: string,
    invitationId: string
  ) {
    const result = await prisma.$transaction(
      async (tx) =>
        this.cancelInvitation(
          tx,
          workspaceId,
          ownerId,
          invitationId
        )
    );

    await WorkspaceInvitationCache.invalidateWorkspace(
      workspaceId
    );

    getIO()
      .to(`user:${result.invitedUserId}`)
      .emit(SocketEvents.INVITATION_CANCELLED, {
        invitationId,
      });

    getIO()
      .to(`workspace:${workspaceId}`)
      .emit(SocketEvents.INVITATION_CANCELLED, {
        workspaceId,
        invitationId,
      });

    return result;
  }

  static async removeMemberFlow(
    workspaceId: string,
    ownerId: string,
    memberId: string
  ) {
    const conversation =
      await ConversationRepository.findByWorkspaceId(
        workspaceId,
        memberId
      );

    await prisma.$transaction(
      async (tx) =>
        this.removeMember(
          tx,
          workspaceId,
          ownerId,
          memberId
        )
    );

    await WorkspacePublisher.publishWorkspaceMemberRemoved({
      createdById: ownerId,
      workspaceId,
      removedUserId: memberId,
    });

    getIO()
      .to(`workspace:${workspaceId}`)
      .emit(SocketEvents.MEMBER_REMOVED, {
        workspaceId,
        memberId,
      });

    const sockets = await getIO()
      .in(`user:${memberId}`)
      .fetchSockets();

    for (const socket of sockets) {
      socket.leave(`workspace:${workspaceId}`);
    }

    await leaveConversationRooms(
      memberId,
      conversation?.id
    );

    await Promise.all([
      WorkspaceCache.invalidate(memberId),
      WorkspaceMemberCache.invalidateWorkspace(workspaceId),
      ProjectCache.invalidateWorkspace(workspaceId),
    ]);
  }

  static async leaveWorkspaceFlow(
    workspaceId: string,
    userId: string
  ) {
    const conversation =
      await ConversationRepository.findByWorkspaceId(
        workspaceId,
        userId
      );

    await prisma.$transaction(
      async (tx) =>
        this.leaveWorkspace(tx, workspaceId, userId)
    );

    await WorkspacePublisher.publishWorkspaceMemberLeft({
      createdById: userId,
      workspaceId,
      leftUserId: userId,
    });

    getIO()
      .to(`workspace:${workspaceId}`)
      .emit(SocketEvents.MEMBER_LEFT, {
        workspaceId,
        userId,
      });

    const sockets = await getIO()
      .in(`user:${userId}`)
      .fetchSockets();

    for (const socket of sockets) {
      socket.leave(`workspace:${workspaceId}`);
    }

    await leaveConversationRooms(
      userId,
      conversation?.id
    );

    await Promise.all([
      WorkspaceCache.invalidate(userId),
      WorkspaceMemberCache.invalidateWorkspace(workspaceId),
      ProjectCache.invalidateWorkspace(workspaceId),
    ]);
  }

  static async transferOwnershipFlow(
    workspaceId: string,
    ownerId: string,
    newOwnerId: string
  ) {
    await prisma.$transaction(
      async (tx) =>
        this.transferOwnership(
          tx,
          workspaceId,
          ownerId,
          newOwnerId
        )
    );

    await WorkspacePublisher.publishWorkspaceOwnershipTransferred({
      workspaceId,
      previousOwnerId: ownerId,
      newOwnerId,
      createdById: ownerId,
    });

    getIO()
      .to(`workspace:${workspaceId}`)
      .emit(SocketEvents.OWNERSHIP_TRANSFERRED, {
        workspaceId,
        previousOwnerId: ownerId,
        newOwnerId,
      });

    await Promise.all([
      WorkspaceCache.invalidate(ownerId),
      WorkspaceCache.invalidate(newOwnerId),
      WorkspaceMemberCache.invalidateWorkspace(workspaceId),
    ]);
  }
}