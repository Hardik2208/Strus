import { randomUUID } from "node:crypto";

import { prisma } from "../../../core/database/prisma.js";
import { ExecutionAuditAction } from "../../../generated/prisma/enums.js";

import { AppError } from "../../../core/errors/AppError.js";
import { ErrorCode } from "../../../core/errors/ErrorCodes.js";

import { CloudinaryService } from "../../../core/storage/cloudinary.service.js";
import { ProjectPermissionService } from "../../project/services/project-permission.service.js";
import type { CreateProjectAssetDto } from "../dtos/create-project-asset.dto.js";

import { ExecutionPermissionService } from "./execution-permission.service.js";
import { ExecutionRepository } from "../repositories/execution.repository.js";
import { ProjectAssetRepository } from "../repositories/project-asset.repository.js";
import { ExecutionAuditRepository } from "../repositories/execution-audit.repository.js";
import { ProjectAssetValidator } from "../validators/project-asset.validator.js";
import { ProjectAssetCache } from "../cache/project-asset.cache.js";
import { ProjectAssetMapper } from "../mappers/project-asset.mapper.js";
import {
  DEFAULT_UPLOAD_CONCURRENCY,
  withConcurrency,
} from "../../../core/utils/concurrency.js";
import {
  buildAssetFilePersistenceData,
  canViewAsset,
  getAssetDeliveryMode,
  PROJECT_ASSET_AUTHENTICATED_FOLDER,
  PROJECT_ASSET_SIGNED_URL_TTL_SECONDS,
} from "../utils/asset-workflow.js";

type UploadedAssetFile = {
  upload: Awaited<ReturnType<typeof CloudinaryService.upload>>;
  file: Express.Multer.File;
};

export class ProjectAssetService {
  // ==================================================
  // Create Asset
  // ==================================================

  static async create(
    projectId: string,
    userId: string,
    dto: CreateProjectAssetDto,
    files: Express.Multer.File[]
  ) {
    ProjectAssetValidator.validateUUID(projectId, "project ID");

    await ExecutionPermissionService.ensureProjectAssetManagement(
      projectId,
      userId
    );

    ProjectAssetValidator.validateFiles(files);

    const participantIds = Array.isArray(
      dto.visibleToParticipants
    )
      ? dto.visibleToParticipants
      : [dto.visibleToParticipants];

    ProjectAssetValidator.validateParticipants(participantIds);

    const uploadedFiles = await this.uploadFiles(files);

    let asset;

    try {
      asset = await prisma.$transaction(async (tx) => {
        const participants =
          await ExecutionRepository.findAgreementParticipantsByIds(
            tx,
            projectId,
            participantIds
          );

        if (participants.length !== participantIds.length) {
          throw new AppError(
            "One or more professionals are invalid.",
            400,
            ErrorCode.INVALID_PROJECT_ASSET
          );
        }

        const newAsset =
          await ProjectAssetRepository.create(tx, {
            project: {
              connect: {
                id: projectId,
              },
            },
            createdBy: {
              connect: {
                id: userId,
              },
            },
          });

        await ProjectAssetRepository.createFiles(
          tx,
          uploadedFiles.map(({ upload, file }) => ({
            ...buildAssetFilePersistenceData(upload, file),
            projectAssetId: newAsset.id,
          }))
        );

        await ProjectAssetRepository.createVisibility(
          tx,
          participants.map((participant) => ({
            projectId,
            projectAssetId: newAsset.id,
            agreementParticipantId: participant.id,
          }))
        );

        await ExecutionAuditRepository.create(tx, {
          project: {
            connect: {
              id: projectId,
            },
          },
          actor: {
            connect: {
              id: userId,
            },
          },
          action: ExecutionAuditAction.PROJECT_ASSET_CREATED,
          metadata: {
            assetId: newAsset.id,
            files: uploadedFiles.length,
            visibleTo: participantIds,
          },
        });

        return newAsset;
      });
    } catch (error) {
      await this.cleanupUploads(uploadedFiles);
      throw error;
    }

    // Safe cache invalidation after transaction commit
    await ProjectAssetCache.invalidate(projectId);

    const createdAsset =
      await ProjectAssetRepository.findProjectAsset(
        projectId,
        asset.id
      );

    return ProjectAssetMapper.toResponse(
      createdAsset || asset
    );
  }

  // ==================================================
  // Upload Files
  // ==================================================

  private static async uploadFiles(
    files: Express.Multer.File[]
  ): Promise<UploadedAssetFile[]> {
    const uploaded: UploadedAssetFile[] = [];

    try {
      const results = await withConcurrency(
        files,
        async (file) => {
          const resourceType =
            this.determineResourceType(file.mimetype);

          const upload =
            await CloudinaryService.upload(file.buffer, {
              folder: PROJECT_ASSET_AUTHENTICATED_FOLDER,
              resourceType,
              // Server-generated public ID; never trust a client filename.
              publicId: randomUUID(),
              // Authenticated resources cannot be fetched by permanent URL.
              type: "authenticated",
            });

          return { upload, file };
        },
        DEFAULT_UPLOAD_CONCURRENCY
      );

      // Collect successful uploads in input order for cleanup on failure.
      for (const result of results) {
        if (result.error === null && result.value) {
          uploaded.push(result.value);
        }
      }

      const firstError = results.find((r) => r.error !== null);

      if (firstError) {
        await this.cleanupUploads(uploaded);
        throw firstError.error;
      }

      return uploaded;
    } catch (error) {
      await this.cleanupUploads(uploaded);
      throw error;
    }
  }

  private static async cleanupUploads(
    uploaded: UploadedAssetFile[]
  ): Promise<void> {
    await Promise.all(
      uploaded.map(({ upload }) =>
        CloudinaryService.delete(
          upload.publicId,
          upload.resourceType as
            | "image"
            | "video"
            | "raw",
          "authenticated"
        )
      )
    );
  }

  // ==================================================
  // Resource Type
  // ==================================================

  private static determineResourceType(
    mimeType: string
  ): "image" | "video" | "raw" {
    if (mimeType.startsWith("image/")) {
      return "image";
    }

    if (mimeType.startsWith("video/")) {
      return "video";
    }

    return "raw";
  }

  // ==================================================
  // Authorized Asset Loader
  // ==================================================

  private static async getAuthorizedAsset(
    projectId: string,
    assetId: string,
    userId: string
  ) {
    ProjectAssetValidator.validateUUID(projectId, "project ID");
    ProjectAssetValidator.validateUUID(assetId, "asset ID");

    await ExecutionPermissionService.ensureExecutionAccess(
      projectId,
      userId
    );

    const project =
      await ProjectPermissionService.ensureProjectExists(
        projectId
      );

    const asset =
      await ProjectAssetRepository.findProjectAsset(
        projectId,
        assetId
      );

    if (!asset || asset.deletedAt !== null) {
      throw new AppError(
        "Project asset not found.",
        404,
        ErrorCode.PROJECT_ASSET_NOT_FOUND
      );
    }

    if (project.createdById === userId) {
      return asset;
    }

    const participant = await prisma.$transaction((tx) =>
      ExecutionRepository.findAgreementParticipantByUser(
        tx,
        projectId,
        userId
      )
    );

    if (!participant) {
      throw new AppError(
        "Access denied.",
        403,
        ErrorCode.INSUFFICIENT_PERMISSIONS
      );
    }

    const visibleParticipantIds =
      asset.visibleToParticipants.map(
        (visibility) =>
          visibility.agreementParticipantId
      );

    if (
      !canViewAsset(
        visibleParticipantIds,
        participant.id
      )
    ) {
      throw new AppError(
        "Access denied.",
        403,
        ErrorCode.INSUFFICIENT_PERMISSIONS
      );
    }

    return asset;
  }

  // ==================================================
  // Get Project Assets (List)
  // ==================================================

  static async getProjectAssets(
    projectId: string,
    userId: string
  ) {
    ProjectAssetValidator.validateUUID(projectId, "project ID");

    await ExecutionPermissionService.ensureExecutionAccess(
      projectId,
      userId
    );

    const project =
      await ProjectPermissionService.ensureProjectExists(projectId);

    const isCreator = project.createdById === userId;

    if (isCreator) {
      const cacheKey = ProjectAssetCache.key(projectId);
      const cached = await ProjectAssetCache.get<any[]>(cacheKey);
      if (cached) {
        return cached;
      }

      const assets =
        await ProjectAssetRepository.findProjectAssets(projectId);
      const response =
        ProjectAssetMapper.toResponseList(assets);

      await ProjectAssetCache.set(cacheKey, response);
      return response;
    }

    const participant = await prisma.$transaction((tx) =>
      ExecutionRepository.findAgreementParticipantByUser(
        tx,
        projectId,
        userId
      )
    );

    if (!participant) {
      throw new AppError(
        "Access denied.",
        403,
        ErrorCode.INSUFFICIENT_PERMISSIONS
      );
    }

    const cacheKey = ProjectAssetCache.key(
      projectId,
      participant.id
    );
    const cached = await ProjectAssetCache.get<any[]>(cacheKey);
    if (cached) {
      return cached;
    }

    const assets =
      await ProjectAssetRepository.findVisibleAssets(
        projectId,
        participant.id
      );
    const response =
      ProjectAssetMapper.toResponseList(assets);

    await ProjectAssetCache.set(cacheKey, response);
    return response;
  }

  // ==================================================
  // Get Asset (Single)
  // ==================================================

  static async getAsset(
    projectId: string,
    assetId: string,
    userId: string
  ) {
    const asset = await this.getAuthorizedAsset(
      projectId,
      assetId,
      userId
    );

    return ProjectAssetMapper.toResponse(asset);
  }

  // ==================================================
  // Authorized File Access URL
  // ==================================================

  static async getFileAccessUrl(
    projectId: string,
    assetId: string,
    fileId: string,
    userId: string
  ) {
    ProjectAssetValidator.validateUUID(fileId, "asset file ID");

    const asset = await this.getAuthorizedAsset(
      projectId,
      assetId,
      userId
    );

    const file = asset.files.find(
      (item) => item.id === fileId
    );

    if (!file) {
      throw new AppError(
        "Project asset file not found.",
        404,
        ErrorCode.PROJECT_ASSET_NOT_FOUND
      );
    }

    return {
      url: CloudinaryService.createSignedAccessUrl(
        file.publicId,
        file.extension,
        file.mimeType,
        getAssetDeliveryMode(file.publicId) === "authenticated"
          ? "authenticated"
          : "upload"
      ),
      expiresInSeconds:
        PROJECT_ASSET_SIGNED_URL_TTL_SECONDS,
    };
  }

  // ==================================================
  // Add Files
  // ==================================================

  static async addFiles(
    projectId: string,
    assetId: string,
    userId: string,
    files: Express.Multer.File[]
  ) {
    ProjectAssetValidator.validateUUID(projectId, "project ID");
    ProjectAssetValidator.validateUUID(assetId, "asset ID");

    await ExecutionPermissionService.ensureProjectAssetManagement(
      projectId,
      userId
    );

    ProjectAssetValidator.validateFiles(files);

    const asset =
      await ProjectAssetRepository.findProjectAsset(
        projectId,
        assetId
      );

    if (!asset || asset.deletedAt !== null) {
      throw new AppError(
        "Project asset not found.",
        404,
        ErrorCode.PROJECT_ASSET_NOT_FOUND
      );
    }

    ProjectAssetValidator.validateExistingAndIncomingFiles(
      asset.files,
      files
    );

    const uploadedFiles = await this.uploadFiles(files);

    try {
      await prisma.$transaction(async (tx) => {
        await ProjectAssetRepository.addFiles(
          tx,
          uploadedFiles.map(({ upload, file }) => ({
            ...buildAssetFilePersistenceData(upload, file),
            projectAssetId: asset.id,
          }))
        );

        await ExecutionAuditRepository.create(tx, {
          project: {
            connect: {
              id: projectId,
            },
          },
          actor: {
            connect: {
              id: userId,
            },
          },
          action: ExecutionAuditAction.PROJECT_ASSET_UPDATED,
          metadata: {
            assetId: asset.id,
            addedFiles: uploadedFiles.length,
            operation: "FILES_ADDED",
          },
        });
      });
    } catch (error) {
      await this.cleanupUploads(uploadedFiles);
      throw error;
    }

    // Safe cache invalidation after transaction commit
    await ProjectAssetCache.invalidate(projectId);

    const updatedAsset =
      await ProjectAssetRepository.findProjectAsset(
        projectId,
        asset.id
      );

    return ProjectAssetMapper.toResponse(updatedAsset || asset);
  }

  // ==================================================
  // Delete Asset
  // ==================================================

  static async delete(
    projectId: string,
    assetId: string,
    userId: string
  ): Promise<void> {
    ProjectAssetValidator.validateUUID(projectId, "project ID");
    ProjectAssetValidator.validateUUID(assetId, "asset ID");

    await ExecutionPermissionService.ensureProjectAssetManagement(
      projectId,
      userId
    );

    const asset =
      await ProjectAssetRepository.findProjectAsset(
        projectId,
        assetId
      );

    if (!asset || asset.deletedAt !== null) {
      throw new AppError(
        "Project asset not found.",
        404,
        ErrorCode.PROJECT_ASSET_NOT_FOUND
      );
    }

    await prisma.$transaction(async (tx) => {
      await ProjectAssetRepository.softDelete(tx, asset.id);

      await ExecutionAuditRepository.create(tx, {
        project: {
          connect: {
            id: projectId,
          },
        },
        actor: {
          connect: {
            id: userId,
          },
        },
        action: ExecutionAuditAction.PROJECT_ASSET_DELETED,
        metadata: {
          assetId: asset.id,
        },
      });
    });

    // Invalidate Redis after successful commit
    await ProjectAssetCache.invalidate(projectId);
  }
}
