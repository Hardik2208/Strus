import { z } from "zod";

import {
  PlatformAdminRole,
  PlatformAdminStatus,
} from "../../../generated/prisma/enums.js";

const MAX_CURSOR_LENGTH = 512;

const CURSOR_UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface PlatformAdminCursor {
  createdAt: Date;
  id: string;
}

/**
 * Cursors are opaque to the browser. They encode the stable
 * (createdAt DESC, id DESC) position of the last administrator row.
 */
export function encodePlatformAdminCursor(
  cursor: PlatformAdminCursor
): string {
  return Buffer.from(
    JSON.stringify({
      createdAt: cursor.createdAt.toISOString(),
      id: cursor.id,
    }),
    "utf8"
  ).toString("base64url");
}

export function decodePlatformAdminCursor(
  value: string
): PlatformAdminCursor {
  const decoded = Buffer.from(value, "base64url").toString(
    "utf8"
  );

  const parsed = JSON.parse(decoded) as unknown;

  if (
    typeof parsed !== "object" ||
    parsed === null ||
    !("createdAt" in parsed) ||
    !("id" in parsed)
  ) {
    throw new Error("Invalid pagination cursor.");
  }

  const createdAt = new Date(
    String((parsed as { createdAt: unknown }).createdAt)
  );
  const id = String((parsed as { id: unknown }).id);

  if (
    Number.isNaN(createdAt.getTime()) ||
    !CURSOR_UUID_PATTERN.test(id)
  ) {
    throw new Error("Invalid pagination cursor.");
  }

  return { createdAt, id };
}

const platformAdminCursorSchema = z
  .string()
  .max(MAX_CURSOR_LENGTH)
  .transform((value, ctx) => {
    try {
      return decodePlatformAdminCursor(value);
    } catch {
      ctx.addIssue({
        code: "custom",
        message: "Invalid pagination cursor.",
      });

      return z.NEVER;
    }
  });

const administrativeReasonSchema = z
  .string()
  .transform((value) =>
    value
      .replace(/[\p{Cc}]+/gu, " ")
      .replace(/\s+/g, " ")
      .trim()
  )
  .pipe(
    z
      .string()
      .min(1, "An administrative reason is required.")
      .max(500, "Reason cannot exceed 500 characters.")
  );

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email("Enter a valid email address."))
  .pipe(z.string().max(320));

export const platformAdminIdParamSchema = z.object({
  adminId: z.uuid("Invalid administrator id."),
});

export type PlatformAdminIdParamDto = z.infer<
  typeof platformAdminIdParamSchema
>;

export const listPlatformAdminsQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .max(200, "Search query cannot exceed 200 characters.")
    .optional(),

  role: z.enum(PlatformAdminRole).optional(),

  status: z.enum(PlatformAdminStatus).optional(),

  cursor: z.preprocess(
    (value) =>
      value === undefined ||
      value === null ||
      value === ""
        ? undefined
        : value,
    platformAdminCursorSchema.optional()
  ),

  limit: z.coerce
    .number()
    .int()
    .min(1, "Limit must be at least 1.")
    .max(100, "Limit cannot exceed 100.")
    .default(25),
});

export type ListPlatformAdminsQueryDto = z.infer<
  typeof listPlatformAdminsQuerySchema
>;

export const platformAdminLookupQuerySchema = z.object({
  email: emailSchema,
});

export type PlatformAdminLookupQueryDto = z.infer<
  typeof platformAdminLookupQuerySchema
>;

export const createPlatformAdminSchema = z
  .object({
    userId: z.uuid("Invalid user id.").optional(),
    email: emailSchema.optional(),
    role: z.enum(PlatformAdminRole),
    reason: administrativeReasonSchema,
  })
  .refine(
    (value) =>
      Boolean(value.userId) !== Boolean(value.email),
    {
      message:
        "Provide exactly one of userId or email for the existing user.",
      path: ["userId"],
    }
  );

export type CreatePlatformAdminDto = z.infer<
  typeof createPlatformAdminSchema
>;

export const changePlatformAdminRoleSchema = z.object({
  role: z.enum(PlatformAdminRole),
  reason: administrativeReasonSchema,
});

export type ChangePlatformAdminRoleDto = z.infer<
  typeof changePlatformAdminRoleSchema
>;

export const platformAdminReasonSchema = z.object({
  reason: administrativeReasonSchema,
});

export type PlatformAdminReasonDto = z.infer<
  typeof platformAdminReasonSchema
>;

export const regrantPlatformAdminSchema = z.object({
  role: z.enum(PlatformAdminRole),
  reason: administrativeReasonSchema,
});

export type RegrantPlatformAdminDto = z.infer<
  typeof regrantPlatformAdminSchema
>;
