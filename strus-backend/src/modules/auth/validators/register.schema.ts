import { z } from "zod";

import { passwordSchema } from "./password.schema.js";

export const registerSchema = z.object({
  email: z
    .string()
    .trim()
    .email(),

  password: passwordSchema,
});

export type RegisterDto =
  z.infer<typeof registerSchema>;
