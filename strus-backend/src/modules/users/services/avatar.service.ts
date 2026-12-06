import { prisma } from "../../../core/database/prisma.js";

import { AppError } from "../../../core/errors/AppError.js";
import { ErrorCode } from "../../../core/errors/ErrorCodes.js";

import { CloudinaryService } from "../../../core/storage/cloudinary.service.js";

import { ProfileCache } from "../cache/profile.cache.js";

import { profileRepository } from "../repositories/profile.repository.js";
import { logger } from "../../../core/logger/index.js";

import { ProfileMapper } from "../mappers/profile.mapper.js";

import type { AvatarResponse } from "../interfaces/avatar-response.interface.js";

export class AvatarService {
  // ==================================================
  // Upload Avatar
  // ==================================================

  static async upload(
    userId: string,
    file?: Express.Multer.File
  ): Promise<AvatarResponse> {
    if (!file) {
      throw new AppError(
        "Avatar is required.",
        400,
        ErrorCode.AVATAR_NOT_FOUND
      );
    }

    const profile =
      await profileRepository.findByUserId(
        userId
      );

    if (!profile) {
      throw new AppError(
        "Profile not found.",
        404,
        ErrorCode.PROFILE_NOT_FOUND
      );
    }

    // ------------------------------------------
    // Upload New Avatar First
    // ------------------------------------------

    const uploaded =
      await CloudinaryService.upload(
        file.buffer,
        {
          folder:
            "strus/users/avatars",

          publicId: userId,

          // Authenticated resources cannot be fetched with their permanent
          // URL. They require a short-lived signed URL generated after
          // authorization through the avatar access-url endpoint.
          type: "authenticated",
        }
      );

    // ------------------------------------------
    // Save
    // ------------------------------------------

    let updated;

    try {
      updated = await prisma.$transaction(
        async (tx) => {
          return profileRepository.updateAvatar(
            tx,
            userId,
            null, // avatarUrl is intentionally null: permanent public URLs are not stored
            uploaded.publicId,
          );
        }
      );
    } catch (error) {
      // The old avatar is still intact. Remove the orphaned upload without
      // masking the original database failure.
      await CloudinaryService.delete(
        uploaded.publicId,
        "image",
        "authenticated",
      ).catch((cleanupError) => {
        logger.error(
          {
            err: cleanupError,
            userId,
            publicId: uploaded.publicId,
          },
          "Failed to clean up an uncommitted avatar upload."
        );
      });

      throw error;
    }

    // ------------------------------------------
    // Cache
    // ------------------------------------------

    await ProfileCache.invalidate(
      userId
    );

    // ------------------------------------------
    // Best-Effort Post-Commit Cleanup
    // ------------------------------------------

    const previousPublicId =
      profile.avatarPublicId;

    if (
      previousPublicId &&
      previousPublicId !== uploaded.publicId
    ) {
      // Try deleting as authenticated first, then fall back to upload type
      // for legacy avatars that were uploaded before this change.
      await CloudinaryService.delete(
        previousPublicId,
        "image",
        "authenticated",
      ).catch((authError) => {
        return CloudinaryService.delete(
          previousPublicId,
          "image",
          "upload",
        ).catch((uploadError) => {
          logger.error(
            {
              err: uploadError,
              userId,
              publicId: previousPublicId,
            },
            "Avatar was replaced in the database but its previous asset could not be deleted."
          );
        });
      });
    }

    return ProfileMapper.toAvatarResponse(
      updated
    );
  }

  // ==================================================
  // Delete Avatar
  // ==================================================

  static async remove(
    userId: string
  ): Promise<void> {
    const profile =
      await profileRepository.findByUserId(
        userId
      );

    if (!profile) {
      throw new AppError(
        "Profile not found.",
        404,
        ErrorCode.PROFILE_NOT_FOUND
      );
    }

    if (!profile.avatarPublicId) {
      throw new AppError(
        "Avatar not found.",
        404,
        ErrorCode.AVATAR_NOT_FOUND
      );
    }

    const publicId = profile.avatarPublicId;

    // ------------------------------------------
    // Delete Cloudinary
    // ------------------------------------------

    // Try authenticated type first, then fall back to upload type for
    // legacy avatars uploaded before authenticated delivery was introduced.
    await CloudinaryService.delete(
      publicId,
      "image",
      "authenticated",
    ).catch((authError) => {
      return CloudinaryService.delete(
        publicId,
        "image",
        "upload",
      ).catch((uploadError) => {
        logger.error(
          {
            err: uploadError,
            userId,
            publicId,
          },
          "Failed to delete avatar asset from Cloudinary."
        );
      });
    });

    // ------------------------------------------
    // Remove Database
    // ------------------------------------------

    await prisma.$transaction(
      async (tx) => {
        await profileRepository.removeAvatar(
          tx,
          userId
        );
      }
    );

    // ------------------------------------------
    // Cache
    // ------------------------------------------

    await ProfileCache.invalidate(
      userId
    );
  }

  // ==================================================
  // Get Avatar Access URL (signed, short-lived)
  // ==================================================

  static async getAccessUrl(
    userId: string
  ): Promise<{ avatarUrl: string | null }> {
    const profile =
      await profileRepository.findByUserId(
        userId
      );

    if (!profile) {
      throw new AppError(
        "Profile not found.",
        404,
        ErrorCode.PROFILE_NOT_FOUND
      );
    }

    if (!profile.avatarPublicId) {
      return { avatarUrl: null };
    }

    const publicId = profile.avatarPublicId;

    // Determine the delivery type from the stored avatarUrl. Legacy avatars
    // uploaded before authenticated delivery may still use "upload" type.
    const deliveryType: "upload" | "authenticated" =
      profile.avatarUrl
        ? "upload"
        : "authenticated";

    const signedUrl =
      CloudinaryService.createSignedAccessUrl(
        publicId,
        undefined, // extension — let Cloudinary use the original format
        "image/jpeg",
        deliveryType,
      );

    return { avatarUrl: signedUrl };
  }

  // ==================================================
  // Get Avatar Access URL for another user
  // ==================================================

  /**
   * Returns a short-lived signed URL for another user's avatar.
   * Authorization: the requesting user must be authenticated, and the target
   * user must have a completed profile (profile visibility policy).
   */
  static async getAccessUrlForUser(
    requestingUserId: string,
    targetUserId: string
  ): Promise<{ avatarUrl: string | null }> {
    // Users cannot fetch their own avatar through this endpoint; use /me
    if (targetUserId === requestingUserId) {
      return { avatarUrl: null };
    }

    // Validate that the target user exists and has a completed profile.
    // Profile visibility policy: only users with profileCompleted = true
    // expose their avatar to other users.
    const targetUser =
      await prisma.user.findUnique({
        where: { id: targetUserId },
        select: {
          id: true,
          profileCompleted: true,
          profile: {
            select: {
              avatarPublicId: true,
              avatarUrl: true,
            },
          },
        },
      });

    if (!targetUser) {
      throw new AppError(
        "User not found.",
        404,
        ErrorCode.USER_NOT_FOUND
      );
    }

    if (!targetUser.profileCompleted) {
      throw new AppError(
        "This user's profile is not publicly visible.",
        403,
        ErrorCode.FORBIDDEN
      );
    }

    const profile = targetUser.profile;

    if (!profile || !profile.avatarPublicId) {
      return { avatarUrl: null };
    }

    const publicId = profile.avatarPublicId;

    // Determine the delivery type from the stored avatarUrl. Legacy avatars
    // uploaded before authenticated delivery may still use "upload" type.
    const deliveryType: "upload" | "authenticated" =
      profile.avatarUrl
        ? "upload"
        : "authenticated";

    const signedUrl =
      CloudinaryService.createSignedAccessUrl(
        publicId,
        undefined, // extension — let Cloudinary use the original format
        "image/jpeg",
        deliveryType,
      );

    return { avatarUrl: signedUrl };
  }
}