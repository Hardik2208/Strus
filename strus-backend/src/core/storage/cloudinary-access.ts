/**
 * Shared Cloudinary signed-delivery options.
 *
 * The Cloudinary Node SDK does not turn `expires_at` into an expiring URL.
 * Expiring delivery requires an auth token, so this module owns the TTL and
 * option construction used by every backend-mediated signed URL.
 */

export const PROJECT_ASSET_SIGNED_URL_TTL_SECONDS = 300;

export type CloudinaryResourceType =
  | "image"
  | "video"
  | "raw";

export type CloudinaryDeliveryType =
  | "upload"
  | "authenticated";

export interface CloudinarySignedAccessUrlOptions {
  secure: true;
  sign_url: true;
  auth_token: {
    key: string;
    duration: number;
  };
  resource_type: CloudinaryResourceType;
  type: CloudinaryDeliveryType;
  format?: string;
}

export interface BuildSignedAccessUrlOptionsInput {
  authTokenKey: string;
  ttlSeconds?: number;
  resourceType: CloudinaryResourceType;
  type: CloudinaryDeliveryType;
  format?: string;
}

export function buildCloudinarySignedAccessUrlOptions(
  input: BuildSignedAccessUrlOptionsInput
): CloudinarySignedAccessUrlOptions {
  return {
    secure: true,
    sign_url: true,
    auth_token: {
      key: input.authTokenKey,
      duration:
        input.ttlSeconds ??
        PROJECT_ASSET_SIGNED_URL_TTL_SECONDS,
    },
    resource_type: input.resourceType,
    type: input.type,
    ...(input.format
      ? { format: input.format }
      : {}),
  };
}
