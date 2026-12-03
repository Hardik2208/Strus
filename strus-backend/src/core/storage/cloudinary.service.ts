import { Readable } from "node:stream";

import { env } from "../config/env.js";
import { AppError } from "../errors/AppError.js";
import { ErrorCode } from "../errors/ErrorCodes.js";
import { cloudinary } from "./cloudinary.js";
import {
  buildCloudinarySignedAccessUrlOptions,
  PROJECT_ASSET_SIGNED_URL_TTL_SECONDS,
  type CloudinaryResourceType,
} from "./cloudinary-access.js";

export interface UploadFileOptions {
  folder: string;

  publicId?: string;

  resourceType?:
    | "image"
    | "video"
    | "raw";

  /**
   * `authenticated` resources cannot be fetched with their permanent URL.
   * They require a short-lived signed URL generated after authorization.
   */
  type?: "upload" | "authenticated";
}

export interface UploadFileResponse {
  url: string;

  publicId: string;

  bytes: number;

  format: string;

  resourceType: string;
}

export class CloudinaryService {
  static async upload(
    buffer: Buffer,
    options: UploadFileOptions
  ): Promise<UploadFileResponse> {
    return new Promise(
      (resolve, reject) => {
        const stream =
          cloudinary.uploader.upload_stream(
            {
              folder: options.folder,

              public_id: options.publicId,

              overwrite: false,

              resource_type:
                options.resourceType ??
                "image",

              type: options.type ?? "upload",
            },

            (error, result) => {
              if (error || !result) {
                return reject(
                  error ??
                    new Error(
                      "Cloudinary upload returned no result."
                    )
                );
              }

              resolve({
                url: result.secure_url,

  publicId: result.public_id,

  bytes: result.bytes,

  format: result.format,

  resourceType: result.resource_type,
              });
            }
          );

        Readable.from(buffer).pipe(stream);
      }
    );
  }

  static async delete(
    publicId: string,
    resourceType: "image" | "video" | "raw" = "image",
    type: "upload" | "authenticated" = "upload"
  ): Promise<void> {
    await cloudinary.uploader.destroy(
      publicId,
      {
        resource_type: resourceType,
        type,
      }
    );
  }

  /**
   * Short-lived signed delivery URL. Metadata responses must not expose the
   * permanent Cloudinary URL; callers authorize access first and then request
   * this URL through the execution attachment endpoint.
   */
  static createSignedAccessUrl(
    publicId: string,
    extension: string | undefined,
    mimeType: string,
    type: "upload" | "authenticated" = "upload"
  ): string {
    const authTokenKey =
      env.CLOUDINARY_AUTH_TOKEN_KEY;

    if (!authTokenKey) {
      throw new AppError(
        "Cloudinary signed delivery is not configured.",
        500,
        ErrorCode.INTERNAL_SERVER_ERROR
      );
    }

    const resourceType: CloudinaryResourceType =
      mimeType.startsWith("image/")
        ? "image"
        : mimeType.startsWith("video/")
          ? "video"
          : "raw";

    const options =
      buildCloudinarySignedAccessUrlOptions({
        authTokenKey,
        ttlSeconds:
          PROJECT_ASSET_SIGNED_URL_TTL_SECONDS,
        resourceType,
        type,
        format: extension || undefined,
      });

    return cloudinary.url(publicId, options);
  }
}