import { z } from "zod";

// The milestone endpoint returns at most one dispute, but the public response
// keeps pagination fields for compatibility. Bound them so cache keys cannot
// be generated from arbitrary numeric input.
export const getDisputesQuerySchema = z.object({

  page: z
    .coerce
    .number()
    .int()
    .min(1)
    .max(100000)
    .default(1),

  limit: z
    .coerce
    .number()
    .int()
    .min(1)
    .max(100)
    .default(10),

});

export type GetDisputesQueryDto = z.infer<
  typeof getDisputesQuerySchema
>;
