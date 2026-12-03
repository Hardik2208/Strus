import { z } from "zod";

import { passwordSchema } from "./password.schema.js";

export const changePasswordSchema = z
  .object({
    currentPassword: z
      .string()
      .min(1, "Current password is required."),

    newPassword: passwordSchema,
  })
  .refine(
    (data) =>
      data.currentPassword !== data.newPassword,
    {
      path: ["newPassword"],
      message:
        "New password must be different from current password.",
    }
  );

export type ChangePasswordInput =
  z.infer<typeof changePasswordSchema>;
