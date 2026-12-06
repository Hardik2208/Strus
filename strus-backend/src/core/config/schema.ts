import { z } from "zod";

import { parseDurationToMs } from "./duration.js";

const nonPlaceholder = (value: string): boolean =>
  !/^(replace-with|your-|placeholder|xxx|dummy|example)/i.test(value) &&
  !/^0{16,}$/.test(value);

const secret = (label: string, minLength = 1) =>
  z
    .string()
    .min(minLength)
    .refine(
      nonPlaceholder,
      `${label} must be replaced with a real value.`
    );

const hasScheme = (value: string, schemes: string[]): boolean => {
  try {
    const parsed = new URL(value);
    return schemes.some((scheme) => parsed.protocol === `${scheme}:`);
  } catch {
    return false;
  }
};

const httpUrl = (label: string) =>
  z
    .string()
    .refine(
      (value) => hasScheme(value, ["http", "https"]),
      `${label} must be an http(s) URL.`
    );

const databaseUrl = (label: string) =>
  z
    .string()
    .refine(
      (value) =>
        hasScheme(value, ["postgresql", "postgres"]) &&
        !/:\/\/replace-with-/i.test(value),
      `${label} must be a postgresql:// URL with real credentials.`
    );

const redisUrl = (label: string) =>
  z
    .string()
    .refine(
      (value) => hasScheme(value, ["redis", "rediss"]),
      `${label} must be a redis:// or rediss:// URL.`
    );

export const envSchema = z.object({
  // --------------------------------------------------
  // Application
  // --------------------------------------------------
  NODE_ENV: z.enum(["development", "test", "production"]),

  HOST: z.string().min(1),

  PORT: z.coerce.number().int().positive(),

  APP_NAME: z.string().min(1),

  APP_URL: httpUrl("APP_URL"),

  API_PREFIX: z
    .string()
    .default("/api/v1")
    .refine(
      (value) =>
        value.startsWith("/") &&
        !value.endsWith("/") &&
        !value.includes("?"),
      "API_PREFIX must start with / and must not have a trailing slash."
    ),

  // --------------------------------------------------
  // Database
  // --------------------------------------------------
  DATABASE_URL: databaseUrl("DATABASE_URL"),

  // Only used by Prisma for development migration diffing.
  SHADOW_DATABASE_URL: databaseUrl("SHADOW_DATABASE_URL").optional(),

  // --------------------------------------------------
  // Redis
  // --------------------------------------------------
  REDIS_URL: redisUrl("REDIS_URL"),

  // --------------------------------------------------
  // JWT
  // --------------------------------------------------
  JWT_ACCESS_SECRET: secret("JWT_ACCESS_SECRET", 32),

  JWT_REFRESH_SECRET: secret("JWT_REFRESH_SECRET", 32),

  JWT_ACCESS_EXPIRES_IN: z
    .string()
    .refine((value) => {
      try {
        parseDurationToMs(value);
        return true;
      } catch {
        return false;
      }
    }, "Must be a positive duration such as 15m or 30d."),

  JWT_REFRESH_EXPIRES_IN: z
    .string()
    .refine((value) => {
      try {
        parseDurationToMs(value);
        return true;
      } catch {
        return false;
      }
    }, "Must be a positive duration such as 15m or 30d."),

  JWT_RESET_SECRET: secret("JWT_RESET_SECRET", 32),

  // --------------------------------------------------
  // Google OAuth
  // --------------------------------------------------
  GOOGLE_CLIENT_ID: secret("GOOGLE_CLIENT_ID"),

  GOOGLE_CLIENT_SECRET: secret("GOOGLE_CLIENT_SECRET"),

  GOOGLE_CALLBACK_URL: httpUrl("GOOGLE_CALLBACK_URL"),

  // --------------------------------------------------
  // Mail
  // --------------------------------------------------
  SMTP_HOST: secret("SMTP_HOST"),

  SMTP_PORT: z.coerce.number().int().positive(),

  SMTP_USER: secret("SMTP_USER"),

  SMTP_PASS: secret("SMTP_PASS"),

  SMTP_FROM: z.string().min(1),

  EMAIL_VERIFICATION_OTP_EXPIRY_MINUTES: z.coerce.number().default(10),

  // --------------------------------------------------
  // Security
  // --------------------------------------------------
  BCRYPT_ROUNDS: z.coerce.number().min(10).max(16),

  COOKIE_SECRET: secret("COOKIE_SECRET", 32),

  FRONTEND_URL: httpUrl("FRONTEND_URL"),

  // Optional for deployments without the admin console. When set, it is added
  // to the explicit CORS allowlist alongside FRONTEND_URL.
  ADMIN_FRONTEND_URL: httpUrl(
    "ADMIN_FRONTEND_URL"
  ).optional(),

  // --------------------------------------------------
  // Cloudinary
  // --------------------------------------------------
  CLOUDINARY_CLOUD_NAME: secret("CLOUDINARY_CLOUD_NAME"),

  CLOUDINARY_API_KEY: secret("CLOUDINARY_API_KEY"),

  CLOUDINARY_API_SECRET: secret("CLOUDINARY_API_SECRET"),

  // Cloudinary auth tokens require a 32-character hexadecimal key. Signed
  // delivery URLs fail closed when this value is not configured. All-zero
  // keys are never valid credentials.
  CLOUDINARY_AUTH_TOKEN_KEY: z
    .string()
    .regex(/^[0-9a-fA-F]{32}$/, {
      message:
        "CLOUDINARY_AUTH_TOKEN_KEY must be exactly 32 hexadecimal characters.",
    })
    .refine((value) => !/^0{32}$/.test(value), {
      message: "CLOUDINARY_AUTH_TOKEN_KEY must not be all zeroes.",
    })
    .optional(),
}).superRefine((value, ctx) => {
  // Private avatar and message-attachment delivery depends on signed
  // Cloudinary URLs. Production must fail fast at startup rather than
  // serving 500s (or, worse, falling back to public URLs) at request time.
  if (value.NODE_ENV === "production" && !value.CLOUDINARY_AUTH_TOKEN_KEY) {
    ctx.addIssue({
      code: "custom",
      path: ["CLOUDINARY_AUTH_TOKEN_KEY"],
      message:
        "CLOUDINARY_AUTH_TOKEN_KEY is required in production for private asset delivery.",
    });
  }
});

export type Env = z.infer<typeof envSchema>;
