import { z } from "zod";

// The milestone is identified by the URL. Keeping it out of the body schema
// closes the route/body contract mismatch documented for this module.
export const createDisputeSchema = z.object({

  reason: z
    .string()
    .trim()
    .min(10)
    .max(2000),

  requestedResolution: z
    .string()
    .trim()
    .max(2000)
    .optional(),

});

export type CreateDisputeDto = z.infer<
  typeof createDisputeSchema
>;
