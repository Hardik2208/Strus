import { z } from "zod";

const MAX_CURSOR_LENGTH = 512;

const CURSOR_UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Opaque keyset cursor for the stable (createdAt DESC, id DESC) ordering used
 * by the platform administration read APIs.
 */
export interface AdminCursor {
  createdAt: Date;
  id: string;
}

export function encodeAdminCursor(cursor: AdminCursor): string {
  return Buffer.from(
    JSON.stringify({
      createdAt: cursor.createdAt.toISOString(),
      id: cursor.id,
    }),
    "utf8"
  ).toString("base64url");
}

export function decodeAdminCursor(value: string): AdminCursor {
  const decoded = Buffer.from(value, "base64url").toString("utf8");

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

export const adminCursorSchema = z
  .string()
  .max(MAX_CURSOR_LENGTH)
  .transform((value, ctx) => {
    try {
      return decodeAdminCursor(value);
    } catch {
      ctx.addIssue({
        code: "custom",
        message: "Invalid pagination cursor.",
      });

      return z.NEVER;
    }
  });

export function optionalCursorSchema() {
  return z.preprocess(
    (value) =>
      value === undefined || value === null || value === ""
        ? undefined
        : value,
    adminCursorSchema.optional()
  );
}
