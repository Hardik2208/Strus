import { z } from "zod";

/**
 * Bcrypt only uses the first 72 bytes of its input. Keeping every password
 * mutation inside that boundary avoids two different passwords sharing the
 * same stored hash.
 */
export const PASSWORD_MAX_BYTES = 72;

export const passwordSchema = z
  .string()
  .min(
    8,
    "Password must be at least 8 characters."
  )
  .regex(
    /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&]).+$/,
    "Password must contain uppercase, lowercase, number and special character."
  )
  .refine(
    (value) =>
      Buffer.byteLength(
        value,
        "utf8"
      ) <= PASSWORD_MAX_BYTES,
    `Password cannot exceed ${PASSWORD_MAX_BYTES} bytes.`
  );
