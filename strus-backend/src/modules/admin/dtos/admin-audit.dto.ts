import { z } from "zod";

import {
  PlatformAuditAction,
  PlatformAuditActorType,
  PlatformAuditSource,
} from "../../../generated/prisma/enums.js";

import { optionalCursorSchema } from "./admin-cursor.dto.js";

function optionalUuid(
  message: string
): z.ZodType<string | undefined> {
  return z.preprocess(
    (value) =>
      value === undefined || value === null || value === ""
        ? undefined
        : value,
    z.uuid(message).optional()
  );
}

function optionalDate(): z.ZodType<Date | undefined> {
  return z.preprocess(
    (value) =>
      value === undefined || value === null || value === ""
        ? undefined
        : value,
    z.coerce.date().optional()
  );
}

export const listAdminAuditQuerySchema = z.object({
  action: z.enum(PlatformAuditAction).optional(),
  actorType: z.enum(PlatformAuditActorType).optional(),
  source: z.enum(PlatformAuditSource).optional(),
  actorAdminId: optionalUuid("Invalid actor administrator id."),
  targetAdminId: optionalUuid(
    "Invalid target administrator id."
  ),
  targetUserId: optionalUuid("Invalid target user id."),
  from: optionalDate(),
  to: optionalDate(),
  cursor: optionalCursorSchema(),
  limit: z.coerce
    .number()
    .int()
    .min(1, "Limit must be at least 1.")
    .max(100, "Limit cannot exceed 100.")
    .default(25),
});

export type ListAdminAuditQueryDto = z.infer<
  typeof listAdminAuditQuerySchema
>;

export const adminAuditIdParamSchema = z.object({
  auditId: z.uuid("Invalid audit id."),
});

export type AdminAuditIdParamDto = z.infer<
  typeof adminAuditIdParamSchema
>;
