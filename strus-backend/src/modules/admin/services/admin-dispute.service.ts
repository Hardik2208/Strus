import { prisma } from "../../../core/database/prisma.js";

import { invalidateAfterCommit } from "../../../core/cache/invalidate-after-commit.js";

import { AppError } from "../../../core/errors/AppError.js";
import { ErrorCode } from "../../../core/errors/ErrorCodes.js";

import { CloudinaryService } from "../../../core/storage/cloudinary.service.js";

import {
  DisputeStatus,
  ExecutionAuditAction,
} from "../../../generated/prisma/enums.js";

import { DisputeCache } from "../../dispute/cache/dispute.cache.js";

import { ExecutionAuditRepository } from "../../execution/repositories/execution-audit.repository.js";

import {
  getSubmissionAttachmentDeliveryMode,
  normalizeUploadExtension,
} from "../../execution/utils/submission-workflow.js";

import type {
  ListAdminDisputesQueryDto,
} from "../dtos/admin-dispute.dto.js";

import { encodeAdminCursor } from "../dtos/admin-cursor.dto.js";

import { AdminDisputeMapper } from "../mappers/admin-dispute.mapper.js";

import { AdminDisputeRepository } from "../repositories/admin-dispute.repository.js";

import type { PlatformAdminContext } from "../types/platform-admin-context.js";

export interface AdminDisputeMutationContext {
  requestId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export class AdminDisputeService {
  // ==================================================
  // Queue
  // ==================================================

  static async list(
    _actor: PlatformAdminContext,
    query: ListAdminDisputesQueryDto
  ) {
    const [result, counts] = await Promise.all([
      AdminDisputeRepository.list({
        status: query.status,
        origin: query.origin,
        q: query.q,
        cursor: query.cursor,
        limit: query.limit,
      }),
      AdminDisputeRepository.counts(),
    ]);

    return {
      items: result.items.map((item) =>
        AdminDisputeMapper.toListItem(item)
      ),
      counts,
      nextCursor: result.nextCursor
        ? encodeAdminCursor(result.nextCursor)
        : null,
      hasMore: result.hasMore,
    };
  }

  // ==================================================
  // Detail
  // ==================================================

  static async get(
    _actor: PlatformAdminContext,
    disputeId: string
  ) {
    const dispute =
      await AdminDisputeRepository.findDetail(disputeId);

    if (!dispute) {
      throw new AppError(
        "Dispute not found.",
        404,
        ErrorCode.NOT_FOUND
      );
    }

    return AdminDisputeMapper.toDetail(dispute);
  }

  // ==================================================
  // Begin Review
  // ==================================================

  static async beginReview(
    actor: PlatformAdminContext,
    disputeId: string,
    reason: string,
    context: AdminDisputeMutationContext
  ) {
    await prisma.$transaction(async (tx) => {
      const locked =
        await AdminDisputeRepository.lockForUpdate(
          tx,
          disputeId
        );

      if (!locked) {
        throw new AppError(
          "Dispute not found.",
          404,
          ErrorCode.NOT_FOUND
        );
      }

      if (locked.status !== DisputeStatus.OPEN) {
        throw new AppError(
          "Only disputes in OPEN status can begin review.",
          409,
          ErrorCode.PLATFORM_INVALID_TRANSITION
        );
      }

      await AdminDisputeRepository.updateStatus(
        tx,
        disputeId,
        DisputeStatus.UNDER_REVIEW
      );

      // Dispute lifecycle belongs to the execution domain, so the state
      // change is recorded in the execution audit trail with the acting
      // platform administrator's account id.
      await ExecutionAuditRepository.create(tx, {
        project: {
          connect: {
            id: locked.projectId,
          },
        },
        milestone: {
          connect: {
            id: locked.milestoneId,
          },
        },
        actor: {
          connect: {
            id: actor.userId,
          },
        },
        action: ExecutionAuditAction.DISPUTE_UNDER_REVIEW,
        metadata: {
          disputeId,
          actorAdminId: actor.id,
          reason,
          fromStatus: locked.status,
          toStatus: DisputeStatus.UNDER_REVIEW,
        },
        ipAddress: context.ipAddress
          ? context.ipAddress.slice(0, 45)
          : null,
        userAgent: context.userAgent
          ? context.userAgent.slice(0, 512)
          : null,
      });
    });

    await invalidateAfterCommit("Dispute review start", [
      () => DisputeCache.invalidateDispute(disputeId),
    ]);

    return AdminDisputeService.get(actor, disputeId);
  }

  // ==================================================
  // Evidence Access
  // ==================================================

  static async getEvidenceUrl(
    _actor: PlatformAdminContext,
    disputeId: string,
    submissionId: string,
    attachmentId: string
  ) {
    const attachment =
      await AdminDisputeRepository.findAttachmentForDispute(
        disputeId,
        submissionId,
        attachmentId
      );

    if (!attachment) {
      throw new AppError(
        "Evidence attachment not found for this dispute.",
        404,
        ErrorCode.NOT_FOUND
      );
    }

    return {
      url: CloudinaryService.createSignedAccessUrl(
        attachment.publicId,
        normalizeUploadExtension(attachment.extension),
        attachment.mimeType,
        getSubmissionAttachmentDeliveryMode(
          attachment.publicId
        )
      ),
      originalName: attachment.originalName,
      mimeType: attachment.mimeType,
    };
  }
}
