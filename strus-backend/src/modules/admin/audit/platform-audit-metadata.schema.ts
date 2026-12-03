import { z } from "zod";

import {
  PlatformAdminRole,
  PlatformAdminStatus,
  UserStatus,
} from "../../../generated/prisma/enums.js";

export const MAX_PLATFORM_AUDIT_METADATA_BYTES = 8192;

/**
 * Pseudonymous operator handles only. Emails, personal names and free-form
 * text are rejected so CLI attribution cannot become a PII store.
 */
export const platformOperatorHandleSchema = z
  .string()
  .regex(
    /^[a-z0-9][a-z0-9._:-]{0,127}$/,
    "Operator handles must be lowercase pseudonymous labels."
  );

const platformAuditReasonSchema = z
  .string()
  .transform((value) =>
    value
      .replace(/[\p{Cc}]+/gu, " ")
      .replace(/\s+/g, " ")
      .trim()
  )
  .pipe(z.string().min(1).max(500));

/**
 * Administrator lifecycle metadata. Strict and flat: unknown keys (including
 * prototype-pollution keys such as __proto__/constructor) are rejected.
 */
export const platformAdminAuditMetadataSchema = z.strictObject({
  reason: platformAuditReasonSchema,
  fromRole: z.enum(PlatformAdminRole).optional(),
  toRole: z.enum(PlatformAdminRole).optional(),
  fromStatus: z.enum(PlatformAdminStatus).optional(),
  toStatus: z.enum(PlatformAdminStatus).optional(),
});

/**
 * Ordinary-user lifecycle metadata. UserStatus has DELETED where
 * PlatformAdminStatus has REVOKED, so the two contracts stay separate rather
 * than widening either one.
 */
export const platformUserAuditMetadataSchema = z.strictObject({
  reason: platformAuditReasonSchema,
  fromStatus: z.enum(UserStatus).optional(),
  toStatus: z.enum(UserStatus).optional(),
});

/**
 * Strict, flat metadata contract. Both variants reject unknown keys; the
 * serialized payload is additionally size-capped by PlatformAuditService.
 */
export const platformAuditMetadataSchema = z.union([
  platformAdminAuditMetadataSchema,
  platformUserAuditMetadataSchema,
]);

export type PlatformAuditMetadata = z.infer<
  typeof platformAuditMetadataSchema
>;
