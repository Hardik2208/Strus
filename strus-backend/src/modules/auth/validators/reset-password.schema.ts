import { z } from "zod";

import { passwordSchema } from "./password.schema.js";

export const resetPasswordSchema =
  z.object({
    resetToken: z
      .string()
      .trim()
      .min(1, "Reset token is required."),

    newPassword: passwordSchema,
  });

export type ResetPasswordInput =
  z.infer<typeof resetPasswordSchema>;
