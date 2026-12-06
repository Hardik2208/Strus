import type {
  NextFunction,
  Response,
} from "express";

import type { WorkspaceInvitationParamDto } from "../dtos/workspace-invitation-param.dto.js";
import { AppError } from "../../../core/errors/AppError.js";
import { ErrorCode } from "../../../core/errors/ErrorCodes.js";
import type { UpdateWorkspaceDto } from "../dtos/update-workspace.dto.js";
import { WorkspaceRole } from "../../../generated/prisma/enums.js";
import type { WorkspaceIdParamDto } from "../dtos/workspace-id-param.dto.js";
import type { AuthenticatedRequest } from "../../auth/interfaces/auth.interface.js";
import type { WorkspaceMemberParamDto } from "../dtos/workspace-member-param.dto.js";
import type { UpdateMemberRoleDto } from "../dtos/update-member-role.dto.js";
import {
  createWorkspaceSchema,
  type CreateWorkspaceDto,
} from "../dtos/create-workspace.dto.js";
import type { CreateWorkspaceInvitationDto } from "../dtos/create-workspace-invitation.dto.js";
import type { WorkspaceInvitationDeleteParamDto } from "../dtos/workspace-invitation-delete-param.dto.js";
import type { TransferWorkspaceOwnershipDto } from "../dtos/transfer-workspace-ownership.dto.js";
import { WorkspaceCache } from "../cache/workspace.cache.js";
import { WorkspaceMapper } from "../mappers/workspace.mapper.js";
import { WorkspaceService } from "../services/workspace.service.js";
import { memberSearchQuerySchema } from "../dtos/member-search-query.dto.js";
import { invitationQuerySchema } from "../dtos/invitation-query.dto.js";
import { auditQuerySchema } from "../dtos/audit-query.dto.js";
import type { RemoveMemberParamDto } from "../dtos/remove-member-param.dto.js";

export class WorkspaceController {
  // ==================================================
  // Create Workspace
  // ==================================================

  static async create(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userId = req.user.id;
      const dto: CreateWorkspaceDto =
        createWorkspaceSchema.parse(req.body);

      const workspace =
        await WorkspaceService.createWorkspaceFlow(
          userId,
          dto
        );

      res.status(201).json({
        success: true,
        message: "Workspace created successfully.",
        data: WorkspaceMapper.toResponse(
          workspace,
          WorkspaceRole.OWNER
        ),
      });
    } catch (error) {
      next(error);
    }
  }

  // ==================================================
  // Get My Workspaces
  // ==================================================

  static async getAll(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userId = req.user.id;

      const cached = await WorkspaceCache.get(userId);

      if (cached) {
        res.status(200).json({
          success: true,
          data: cached,
        });

        return;
      }

      const workspaces =
        await WorkspaceService.getUserWorkspaces(userId);

      await WorkspaceCache.set(userId, workspaces);

      res.status(200).json({
        success: true,
        data: workspaces,
      });
    } catch (error) {
      next(error);
    }
  }

  // ==================================================
  // Get Workspace By ID
  // ==================================================

  static async getById(
    req: AuthenticatedRequest<WorkspaceIdParamDto>,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userId = req.user.id;
      const { workspaceId } = req.params;

      // Authorization must precede the cache hit. The role is
      // request-specific, so it is always resolved freshly and
      // applied to cached responses instead of trusting the
      // role of the user who originally populated the entry.
      const role =
        await WorkspaceService.getWorkspaceRole(
          workspaceId,
          userId
        );

      const cached =
        await WorkspaceCache.getWorkspace(workspaceId);

      if (cached) {
        res.status(200).json({
          success: true,
          data: {
            ...cached,
            myRole: role,
          },
        });

        return;
      }

      const workspace =
        await WorkspaceService.getWorkspace(
          workspaceId,
          userId
        );

      await WorkspaceCache.setWorkspace(
        workspaceId,
        workspace
      );

      res.status(200).json({
        success: true,
        data: workspace,
      });
    } catch (error) {
      next(error);
    }
  }

  // ==================================================
  // Update Workspace
  // ==================================================

  static async update(
    req: AuthenticatedRequest<WorkspaceIdParamDto>,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userId = req.user.id;
      const { workspaceId } = req.params;
      const dto = req.body as UpdateWorkspaceDto;

      const workspace =
        await WorkspaceService.updateWorkspaceFlow(
          workspaceId,
          userId,
          dto
        );

      res.status(200).json({
        success: true,
        message: "Workspace updated successfully.",
        data: WorkspaceMapper.toResponse(
          workspace,
          WorkspaceRole.OWNER
        ),
      });
    } catch (error) {
      next(error);
    }
  }

  // ==================================================
  // Delete Workspace
  // ==================================================

  static async delete(
    req: AuthenticatedRequest<WorkspaceIdParamDto>,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userId = req.user.id;
      const { workspaceId } = req.params;

      await WorkspaceService.deleteWorkspaceFlow(
        workspaceId,
        userId
      );

      res.status(200).json({
        success: true,
        message: "Workspace deleted successfully.",
      });
    } catch (error) {
      next(error);
    }
  }

  // ==================================================
  // Get Workspace Members
  // ==================================================

  static async getMembers(
    req: AuthenticatedRequest<WorkspaceIdParamDto>,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userId = req.user.id;
      const { workspaceId } = req.params;

      const query = memberSearchQuerySchema.parse(req.query);

      const members =
        await WorkspaceService.getWorkspaceMembers(
          workspaceId,
          userId,
          query
        );

      res.status(200).json({
        success: true,
        data: members,
      });
    } catch (error) {
      next(error);
    }
  }

  // ==================================================
  // Update Member Role
  // ==================================================

  static async updateMemberRole(
    req: AuthenticatedRequest<
      WorkspaceMemberParamDto,
      unknown,
      UpdateMemberRoleDto
    >,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const ownerId = req.user.id;

      const {
        workspaceId,
        memberId,
      } = req.params;

      const dto = req.body;

      await WorkspaceService.updateMemberRoleFlow(
        workspaceId,
        ownerId,
        memberId,
        dto
      );

      res.status(200).json({
        success: true,
        message: "Member role updated successfully.",
      });
    } catch (error) {
      next(error);
    }
  }

  // ==================================================
  // Create Workspace Invitation
  // ==================================================

  static async createInvitation(
    req: AuthenticatedRequest<
      WorkspaceIdParamDto,
      unknown,
      CreateWorkspaceInvitationDto
    >,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const ownerId = req.user.id;
      const { workspaceId } = req.params;
      const dto = req.body;

      const invitation =
        await WorkspaceService.createInvitationFlow(
          workspaceId,
          ownerId,
          dto
        );

      res.status(201).json({
        success: true,
        message: "Invitation created successfully.",
        data: invitation,
      });
    } catch (error) {
      next(error);
    }
  }

  // ==================================================
  // Get Workspace Invitations
  // ==================================================

  static async getInvitations(
    req: AuthenticatedRequest<WorkspaceIdParamDto>,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userId = req.user.id;
      const { workspaceId } = req.params;

      const query = invitationQuerySchema.parse(req.query);

      const invitations =
        await WorkspaceService.getWorkspaceInvitations(
          workspaceId,
          userId,
          query
        );

      res.status(200).json({
        success: true,
        data: invitations,
      });
    } catch (error) {
      next(error);
    }
  }

  // ==================================================
  // Accept Invitation
  // ==================================================

  static async acceptInvitation(
    req: AuthenticatedRequest<WorkspaceInvitationParamDto>,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userId = req.user.id;
      const { invitationId } = req.params;

      const result =
        await WorkspaceService.acceptInvitationFlow(
          invitationId,
          userId
        );

      if (result.expired) {
        next(
          new AppError(
            "Invitation has expired.",
            400,
            ErrorCode.INVITATION_EXPIRED
          )
        );
        return;
      }

      res.status(200).json({
        success: true,
        message: "Invitation accepted successfully.",
      });
    } catch (error) {
      next(error);
    }
  }

  // ==================================================
  // Decline Invitation
  // ==================================================

  static async declineInvitation(
    req: AuthenticatedRequest<WorkspaceInvitationParamDto>,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userId = req.user.id;
      const { invitationId } = req.params;

      const result =
        await WorkspaceService.declineInvitationFlow(
          invitationId,
          userId
        );

      if (result.expired) {
        next(
          new AppError(
            "Invitation has expired.",
            400,
            ErrorCode.INVITATION_EXPIRED
          )
        );
        return;
      }

      res.status(200).json({
        success: true,
        message: "Invitation declined successfully.",
      });
    } catch (error) {
      next(error);
    }
  }

  // ==================================================
  // Cancel Invitation
  // ==================================================

  static async cancelInvitation(
    req: AuthenticatedRequest<WorkspaceInvitationDeleteParamDto>,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const ownerId = req.user.id;

      const {
        workspaceId,
        invitationId,
      } = req.params;

      await WorkspaceService.cancelInvitationFlow(
        workspaceId,
        ownerId,
        invitationId
      );

      res.status(200).json({
        success: true,
        message: "Invitation cancelled successfully.",
      });
    } catch (error) {
      next(error);
    }
  }

  // ==================================================
  // Remove Workspace Member
  // ==================================================

  static async removeMember(
    req: AuthenticatedRequest<RemoveMemberParamDto>,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const ownerId = req.user.id;

      const {
        workspaceId,
        memberId,
      } = req.params;

      await WorkspaceService.removeMemberFlow(
        workspaceId,
        ownerId,
        memberId
      );

      res.status(200).json({
        success: true,
        message: "Member removed successfully.",
      });
    } catch (error) {
      next(error);
    }
  }

  // ==================================================
  // Leave Workspace
  // ==================================================

  static async leaveWorkspace(
    req: AuthenticatedRequest<WorkspaceIdParamDto>,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userId = req.user.id;
      const { workspaceId } = req.params;

      await WorkspaceService.leaveWorkspaceFlow(
        workspaceId,
        userId
      );

      res.status(200).json({
        success: true,
        message: "Left workspace successfully.",
      });
    } catch (error) {
      next(error);
    }
  }

  // ==================================================
  // Transfer Workspace Ownership
  // ==================================================

  static async transferOwnership(
    req: AuthenticatedRequest<
      WorkspaceIdParamDto,
      unknown,
      TransferWorkspaceOwnershipDto
    >,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const ownerId = req.user.id;
      const { workspaceId } = req.params;
      const dto = req.body;

      await WorkspaceService.transferOwnershipFlow(
        workspaceId,
        ownerId,
        dto.newOwnerId
      );

      res.status(200).json({
        success: true,
        message: "Workspace ownership transferred successfully.",
      });
    } catch (error) {
      next(error);
    }
  }

  // ==================================================
  // Get Workspace Audit Logs
  // ==================================================

  static async getAuditLogs(
    req: AuthenticatedRequest<WorkspaceIdParamDto>,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userId = req.user.id;
      const { workspaceId } = req.params;

      const query = auditQuerySchema.parse(req.query);

      const logs =
        await WorkspaceService.getAuditLogs(
          workspaceId,
          userId,
          query
        );

      res.status(200).json({
        success: true,
        data: logs,
      });
    } catch (error) {
      next(error);
    }
  }

  // ==================================================
  // Get Pending Invitations
  // ==================================================

  static async getPendingInvitations(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userId = req.user.id;

      const invitations =
        await WorkspaceService.getPendingInvitationsForUser(
          userId
        );

      res.status(200).json({
        success: true,
        data: {
          invitations,
          count: invitations.length,
        },
      });
    } catch (error) {
      next(error);
    }
  }
}
