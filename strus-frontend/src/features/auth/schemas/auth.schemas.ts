import { z } from "zod";

export const PASSWORD_MAX_BYTES = 72;

// Mirrors the backend password rules. Bcrypt only uses the first 72 bytes, so
// the byte cap prevents two different passwords from sharing the same hash.
export const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(PASSWORD_MAX_BYTES, `Password cannot exceed ${PASSWORD_MAX_BYTES} characters`)
  .regex(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&]).+$/,
    "Password must include uppercase, lowercase, number and special character")
  .refine(
    (value) => new TextEncoder().encode(value).length <= PASSWORD_MAX_BYTES,
    `Password cannot exceed ${PASSWORD_MAX_BYTES} bytes`
  );

export const otpSchema = z
  .string()
  .regex(/^\d{6}$/, "Verification code must be exactly 6 digits");

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().min(1, "Email is required").email("Invalid email address"),
  password: z.string().min(1, "Password is required"),
});
export type LoginFormValues = z.infer<typeof loginSchema>;

export const registerSchema = z.object({
  firstName: z.string().min(1, "First name is required"),
  lastName: z.string().min(1, "Last name is required"),
  email: z.string().trim().toLowerCase().min(1, "Email is required").email("Invalid email address"),
  password: passwordSchema,
});
export type RegisterFormValues = z.infer<typeof registerSchema>;

export const verifyEmailSchema = z.object({
  email: z.string().trim().toLowerCase().min(1, "Email is required").email("Invalid email address"),
  otp: otpSchema,
});
export type VerifyEmailFormValues = z.infer<typeof verifyEmailSchema>;

export const forgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().min(1, "Email is required").email("Invalid email address"),
});
export type ForgotPasswordFormValues = z.infer<typeof forgotPasswordSchema>;

export const verifyForgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().min(1, "Email is required").email("Invalid email address"),
  otp: otpSchema,
});
export type VerifyForgotPasswordFormValues = z.infer<typeof verifyForgotPasswordSchema>;

export const resetPasswordSchema = z.object({
  newPassword: passwordSchema,
  confirmPassword: passwordSchema,
}).refine(data => data.newPassword === data.confirmPassword, {
  message: "Passwords do not match",
  path: ["confirmPassword"],
});
export type ResetPasswordFormValues = z.infer<typeof resetPasswordSchema>;

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required"),
  newPassword: passwordSchema,
  confirmPassword: passwordSchema,
}).refine(data => data.currentPassword !== data.newPassword, {
  message: "New password must be different from current password",
  path: ["newPassword"],
}).refine(data => data.newPassword === data.confirmPassword, {
  message: "Passwords don't match",
  path: ["confirmPassword"],
});
export type ChangePasswordFormValues = z.infer<typeof changePasswordSchema>;
