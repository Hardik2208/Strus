import { AppError } from "../../../core/errors/AppError.js";
import { ErrorCode } from "../../../core/errors/ErrorCodes.js";
import {
  validateAssetAppendFiles,
} from "../utils/asset-workflow.js";

export class ProjectAssetValidator {
  private static readonly UUID_REGEX =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

  // ==================================================
  // UUID Validation
  // ==================================================

  static validateUUID(id: string, name = "ID"): void {
    if (!id || typeof id !== "string" || !this.UUID_REGEX.test(id)) {
      throw new AppError(
        `Invalid ${name}.`,
        400,
        ErrorCode.INVALID_PROJECT_ASSET
      );
    }
  }

  // ==================================================
  // Files
  // ==================================================

  static validateFiles(files: Express.Multer.File[]): void {
    const result = validateAssetAppendFiles(
      [],
      files ?? []
    );

    if (result.allowed) return;

    throw new AppError(
      result.message,
      400,
      result.code === "DUPLICATE"
        ? ErrorCode.DUPLICATE_PROJECT_ASSET_FILE
        : ErrorCode.INVALID_PROJECT_ASSET
    );
  }

  static validateExistingAndIncomingFiles(
    existingFiles: Array<{ originalName: string }>,
    files: Express.Multer.File[]
  ): void {
    const result = validateAssetAppendFiles(
      existingFiles.map((file) => file.originalName),
      files ?? []
    );

    if (result.allowed) return;

    throw new AppError(
      result.message,
      400,
      result.code === "DUPLICATE"
        ? ErrorCode.DUPLICATE_PROJECT_ASSET_FILE
        : ErrorCode.INVALID_PROJECT_ASSET
    );
  }

  // ==================================================
  // Participants
  // ==================================================

  static validateParticipants(participantIds?: string[]): void {
    const participants = participantIds ?? [];

    if (participants.length === 0) {
      throw new AppError(
        "Select at least one professional.",
        400,
        ErrorCode.INVALID_PROJECT_ASSET
      );
    }

    const uniqueIds = new Set<string>();

    for (const id of participants) {
      this.validateUUID(id, "participant ID");

      if (uniqueIds.has(id)) {
        throw new AppError(
          "Duplicate participant selected.",
          400,
          ErrorCode.DUPLICATE_PROJECT_ASSET_PARTICIPANT
        );
      }

      uniqueIds.add(id);
    }
  }
}
