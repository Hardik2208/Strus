import { z } from "zod";

export const createNegotiationSchema = z
  .object({
    proposedPercentage: z
      .number()
      .int("Payment percentage must be a whole number.")
      .min(0, "Payment percentage must be between 0 and 100.")
      .max(100, "Payment percentage must be between 0 and 100."),
    proposedAmount: z
      .number()
      .positive("Payment amount must be greater than zero.")
      .max(1_000_000_000, "Payment amount is too large.")
      .optional()
      .nullable(),
    reason: z
      .string()
      .trim()
      .min(1, "A negotiation reason is required.")
      .max(5000, "Negotiation reason is too long."),
  })
  .superRefine((value, context) => {
    if (value.proposedPercentage === 0 && value.proposedAmount != null) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "No-payment negotiations cannot contain an amount.",
        path: ["proposedAmount"],
      });
    }

    if (value.proposedPercentage > 0 && value.proposedAmount == null) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Payment amount is required.",
        path: ["proposedAmount"],
      });
    }
  });

export type CreateNegotiationDto = z.infer<
  typeof createNegotiationSchema
>;
