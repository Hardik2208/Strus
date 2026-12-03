/**
 * Pure helpers for project assets. These mirror the multipart limits and the
 * persisted visibility rules; the backend remains the authority at runtime.
 */

export const PROJECT_ASSET_MAX_FILES = 20;
export const PROJECT_ASSET_MAX_FILE_BYTES =
  100 * 1024 * 1024;
export const PROJECT_ASSET_MAX_FILENAME_LENGTH = 255;
export const PROJECT_ASSET_CACHE_PREFIX =
  "execution:assets:";
export const PROJECT_ASSET_AUTHENTICATED_FOLDER =
  "strus/projects/assets/authenticated";
export {
  PROJECT_ASSET_SIGNED_URL_TTL_SECONDS,
} from "../../../core/storage/cloudinary-access.js";

export type AssetDeliveryMode = "authenticated" | "public";

export const PROJECT_ASSET_ALLOWED_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/svg+xml",
  "video/mp4",
  "video/quicktime",
  "video/webm",
  "video/x-msvideo",
  "video/x-matroska",
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "text/plain",
  "text/csv",
  "application/json",
  "text/markdown",
  "application/zip",
  "application/x-zip-compressed",
  "application/x-rar-compressed",
  "application/vnd.rar",
  "application/x-7z-compressed",
  "application/octet-stream",
] as const;

const ALLOWED_MIME_SET = new Set<string>(
  PROJECT_ASSET_ALLOWED_MIME_TYPES
);

export function isAllowedAssetMimeType(
  mimeType: string
): boolean {
  return ALLOWED_MIME_SET.has(mimeType);
}

export function sanitizeAssetFileName(
  originalName: string
): string {
  const sanitized = String(originalName ?? "")
    .split("")
    .filter((character) => {
      const code = character.charCodeAt(0);
      return (
        character !== "\\" &&
        character !== "/" &&
        code > 31 &&
        code !== 127
      );
    })
    .join("")
    .replace(/\s+/g, " ")
    .trim();

  if (!sanitized) return "asset-file";

  return sanitized.slice(
    0,
    PROJECT_ASSET_MAX_FILENAME_LENGTH
  );
}

export function canViewAsset(
  visibleParticipantIds: string[],
  participantId: string | null | undefined
): boolean {
  if (!participantId) return false;
  return visibleParticipantIds.includes(participantId);
}

export type AssetAppendValidationResult =
  | { allowed: true }
  | {
      allowed: false;
      code:
        | "EMPTY"
        | "MIME"
        | "SIZE"
        | "DUPLICATE"
        | "COUNT";
      message: string;
    };

export function validateAssetAppendFiles(
  existingNames: string[],
  incoming: Array<{
    originalname: string;
    mimetype: string;
    size: number;
  }>,
  maxFiles = PROJECT_ASSET_MAX_FILES
): AssetAppendValidationResult {
  if (incoming.length === 0) {
    return {
      allowed: false,
      code: "EMPTY",
      message: "At least one file is required.",
    };
  }

  if (existingNames.length + incoming.length > maxFiles) {
    return {
      allowed: false,
      code: "COUNT",
      message: `Maximum ${maxFiles} files are allowed per project asset.`,
    };
  }

  const seen = new Set(
    existingNames.map(sanitizeAssetFileName)
  );

  for (const file of incoming) {
    if (!isAllowedAssetMimeType(file.mimetype)) {
      return {
        allowed: false,
        code: "MIME",
        message: `Unsupported file type: ${file.mimetype}`,
      };
    }

    if (file.size > PROJECT_ASSET_MAX_FILE_BYTES) {
      return {
        allowed: false,
        code: "SIZE",
        message: "File size must not exceed 100 MB.",
      };
    }

    const name = sanitizeAssetFileName(
      file.originalname
    );
    if (seen.has(name)) {
      return {
        allowed: false,
        code: "DUPLICATE",
        message: `Duplicate file "${name}" is not allowed.`,
      };
    }
    seen.add(name);
  }

  return { allowed: true };
}

export function buildAssetFilePersistenceData(
  upload: {
    publicId: string;
    url: string;
    bytes: number;
    format: string;
    resourceType: string;
  },
  file: {
    originalname: string;
    mimetype: string;
  }
) {
  const originalName = sanitizeAssetFileName(
    file.originalname
  );
  const extension =
    upload.format || originalName.split(".").pop() || "";

  return {
    publicId: upload.publicId,
    url: upload.url,
    originalName,
    mimeType: file.mimetype,
    extension: extension.slice(0, 20),
    size: BigInt(upload.bytes),
  };
}

/**
 * Legacy assets were uploaded under `strus/projects/assets` with public
 * Cloudinary delivery. New assets use a dedicated authenticated folder. The
 * public ID prefix is the only delivery-mode marker available without a
 * schema migration; do not change it without a migration plan.
 */
export function getAssetDeliveryMode(
  publicId: string
): AssetDeliveryMode {
  return publicId.startsWith(
    `${PROJECT_ASSET_AUTHENTICATED_FOLDER}/`
  )
    ? "authenticated"
    : "public";
}

export function assetCacheKey(
  projectId: string,
  participantId?: string
): string {
  return participantId
    ? `${PROJECT_ASSET_CACHE_PREFIX}${projectId}:${participantId}`
    : `${PROJECT_ASSET_CACHE_PREFIX}${projectId}`;
}
