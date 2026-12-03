import { getAssetDeliveryMode } from "../utils/asset-workflow.js";

type AssetFileRecord = {
  id: string;
  publicId?: string;
  originalName: string;
  mimeType: string;
  extension: string;
  size: bigint | number;
  uploadedAt: Date;
};

type VisibilityRecord = {
  id?: string;
  agreementParticipantId: string;
  participant?: {
    id?: string;
    role?: string;
    user?: {
      id?: string;
      profile?: {
        firstName?: string | null;
        lastName?: string | null;
        username?: string | null;
        avatarUrl?: string | null;
      } | null;
    } | null;
  } | null;
};

type CreatorRecord = {
  id: string;
  profile?: {
    firstName?: string | null;
    lastName?: string | null;
    username?: string | null;
    avatarUrl?: string | null;
  } | null;
};

type AssetRecord = {
  id: string;
  projectId: string;
  createdById: string;
  createdAt: Date;
  updatedAt: Date;
  deletedAt?: Date | null;
  files?: AssetFileRecord[];
  visibleToParticipants?: VisibilityRecord[];
  createdBy?: CreatorRecord | null;
};

function displayName(
  profile:
    | {
        firstName?: string | null;
        lastName?: string | null;
        username?: string | null;
      }
    | null
    | undefined
): string | null {
  if (!profile) return null;
  const fullName = [profile.firstName, profile.lastName]
    .filter(Boolean)
    .join(" ");
  return fullName || profile.username || null;
}

export class ProjectAssetMapper {
  static toResponse(asset: AssetRecord) {
    const files = asset.files ?? [];

    return {
      id: asset.id,
      projectId: asset.projectId,
      createdById: asset.createdById,
      createdAt: asset.createdAt,
      updatedAt: asset.updatedAt,
      deletedAt: asset.deletedAt ?? null,
      fileCount: files.length,
      files: files.map((file) => ({
        id: file.id,
        originalName: file.originalName,
        mimeType: file.mimeType,
        extension: file.extension,
        size: Number(file.size),
        uploadedAt: file.uploadedAt,
        deliveryMode: file.publicId
          ? getAssetDeliveryMode(file.publicId)
          : "public",
      })),
      visibleToParticipants: (
        asset.visibleToParticipants ?? []
      ).map((visibility) => ({
        id: visibility.id,
        agreementParticipantId:
          visibility.agreementParticipantId,
        participantId: visibility.participant?.id ?? null,
        participantName: displayName(
          visibility.participant?.user?.profile
        ),
      })),
      createdBy: asset.createdBy
        ? {
            id: asset.createdBy.id,
            name: displayName(
              asset.createdBy.profile
            ),
          }
        : {
            id: asset.createdById,
            name: null,
          },
    };
  }

  static toResponseList(assets: AssetRecord[]) {
    return assets.map((asset) => this.toResponse(asset));
  }
}
