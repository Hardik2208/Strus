import dotenv from "dotenv";

import { durationToSeconds, parseDurationToMs } from "./duration.js";
import { envSchema } from "./schema.js";

dotenv.config();

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("❌ Invalid environment variables\n");

  console.error(parsed.error.format());

  process.exit(1);
}

export const env = parsed.data;

export const ACCESS_TOKEN_TTL_SECONDS =
  durationToSeconds(env.JWT_ACCESS_EXPIRES_IN);

export const REFRESH_TOKEN_TTL_MS =
  parseDurationToMs(env.JWT_REFRESH_EXPIRES_IN);

export const REFRESH_TOKEN_TTL_SECONDS =
  Math.floor(REFRESH_TOKEN_TTL_MS / 1000);
