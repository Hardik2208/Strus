import { z } from "zod";

import {
  DisputeOrigin,
  DisputeStatus,
} from "../../../generated/prisma/enums.js";

import { optionalCursorSchema } from "./admin-cursor.dto.js";
import { administrativeReasonSchema } from "./admin-user.dto.js";

const searchSchema = z
  .string()
  .trim()
  .max(200, "Search query cannot exceed 200 characters.")
  .optional();

export const listAdminDisputesQuerySchema = z.object({
  status: z.enum(DisputeStatus).optional(),
  origin: z.enum(DisputeOrigin).optional(),
  q: searchSchema,
  cursor: optionalCursorSchema(),
  limit: z.coerce
    .number()
    .int()
    .min(1, "Limit must be at least 1.")
    .max(100, "Limit cannot exceed 100.")
    .default(25),
});

export type ListAdminDisputesQueryDto = z.infer<
  typeof listAdminDisputesQuerySchema
>;

export const adminDisputeIdParamSchema = z.object({
  disputeId: z.uuid("Invalid dispute id."),
});

export type AdminDisputeIdParamDto = z.infer<
  typeof adminDisputeIdParamSchema
>;

export const adminDisputeReviewSchema = z.object({
  reason: administrativeReasonSchema,
});

export type AdminDisputeReviewDto = z.infer<
  typeof adminDisputeReviewSchema
>;

export const adminDisputeEvidenceParamSchema = z.object({
  disputeId: z.uuid("Invalid dispute id."),
  submissionId: z.uuid("Invalid submission id."),
  attachmentId: z.uuid("Invalid attachment id."),
});

export type AdminDisputeEvidenceParamDto = z.infer<
  typeof adminDisputeEvidenceParamSchema
>;
