import { z } from "zod";

import { UserStatus } from "../../../generated/prisma/enums.js";

const MAX_CURSOR_LENGTH = 512;

const CURSOR_UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface AdminUserCursor {
  createdAt: Date;
  id: string;
}

/**
 * Cursors are opaque to the browser. They encode the stable
 * (createdAt DESC, id DESC) position of the last row on the current page.
 */
export function encodeAdminUserCursor(
  cursor: AdminUserCursor
): string {
  return Buffer.from(
    JSON.stringify({
      createdAt: cursor.createdAt.toISOString(),
      id: cursor.id,
    }),
    "utf8"
  ).toString("base64url");
}

export function decodeAdminUserCursor(
  value: string
): AdminUserCursor {
  const decoded = Buffer.from(
    value,
    "base64url"
  ).toString("utf8");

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
    String(
      (parsed as { createdAt: unknown }).createdAt
    )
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

const adminUserCursorSchema = z
  .string()
  .max(MAX_CURSOR_LENGTH)
  .transform((value, ctx) => {
    try {
      return decodeAdminUserCursor(value);
    } catch {
      ctx.addIssue({
        code: "custom",
        message: "Invalid pagination cursor.",
      });

      return z.NEVER;
    }
  });

export const listAdminUsersQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .max(200, "Search query cannot exceed 200 characters.")
    .optional(),

  status: z.enum(UserStatus).optional(),

  cursor: z.preprocess(
    (value) =>
      value === undefined ||
      value === null ||
      value === ""
        ? undefined
        : value,
    adminUserCursorSchema.optional()
  ),

  limit: z.coerce
    .number()
    .int()
    .min(1, "Limit must be at least 1.")
    .max(100, "Limit cannot exceed 100.")
    .default(25),
});

export type ListAdminUsersQueryDto = z.infer<
  typeof listAdminUsersQuerySchema
>;

export const adminUserIdParamSchema = z.object({
  userId: z.uuid("Invalid user id."),
});

export type AdminUserIdParamDto = z.infer<
  typeof adminUserIdParamSchema
>;

export const administrativeReasonSchema = z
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

export const adminUserStatusActionSchema = z.object({
  reason: administrativeReasonSchema,
});

export type AdminUserStatusActionDto = z.infer<
  typeof adminUserStatusActionSchema
>;
