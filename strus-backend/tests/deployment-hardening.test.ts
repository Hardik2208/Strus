import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { envSchema } from "../src/core/config/schema.js";

const read = (path: URL) => readFileSync(path, "utf8");

const dockerfile = read(new URL("../Dockerfile", import.meta.url));
const baseCompose = read(new URL("../../docker-compose.yml", import.meta.url));
const prodCompose = read(
  new URL("../../docker-compose.prod.yml", import.meta.url)
);
const exampleEnv = read(new URL("../../.env.example", import.meta.url));
const backendExampleEnv = read(
  new URL("../.env.example", import.meta.url)
);

const validTestEnv = {
  NODE_ENV: "test",
  HOST: "0.0.0.0",
  PORT: "3000",
  APP_NAME: "Strus",
  APP_URL: "http://localhost:3000",
  API_PREFIX: "/api/v1",
  DATABASE_URL:
    "postgresql://postgres:postgres@localhost:5432/strus_test?schema=public",
  REDIS_URL: "redis://localhost:6379",
  JWT_ACCESS_SECRET: "ci-only-access-secret-at-least-thirty-two-characters",
  JWT_REFRESH_SECRET: "ci-only-refresh-secret-at-least-thirty-two-characters",
  JWT_ACCESS_EXPIRES_IN: "15m",
  JWT_REFRESH_EXPIRES_IN: "30d",
  JWT_RESET_SECRET: "ci-only-reset-secret-at-least-thirty-two-characters",
  GOOGLE_CLIENT_ID: "ci-google-client-id",
  GOOGLE_CLIENT_SECRET: "ci-google-client-secret",
  GOOGLE_CALLBACK_URL:
    "http://localhost:3000/api/v1/auth/google/callback",
  SMTP_HOST: "localhost",
  SMTP_PORT: "1025",
  SMTP_USER: "ci-smtp-user",
  SMTP_PASS: "ci-smtp-password",
  SMTP_FROM: "Strus CI <no-reply@example.com>",
  EMAIL_VERIFICATION_OTP_EXPIRY_MINUTES: "10",
  BCRYPT_ROUNDS: "10",
  COOKIE_SECRET: "ci-only-cookie-secret-at-least-thirty-two-characters",
  FRONTEND_URL: "http://localhost:5173",
  CLOUDINARY_CLOUD_NAME: "ci-cloudinary-cloud",
  CLOUDINARY_API_KEY: "ci-cloudinary-key",
  CLOUDINARY_API_SECRET: "ci-cloudinary-secret",
  CLOUDINARY_AUTH_TOKEN_KEY: "0123456789abcdef0123456789abcdef",
};

test("production Dockerfile uses multi-stage build and non-root runtime", () => {
  assert.match(dockerfile, /FROM node:22-alpine AS deps/);
  assert.match(dockerfile, /FROM node:22-alpine AS build/);
  assert.match(dockerfile, /FROM node:22-alpine AS runtime/);
  assert.ok(dockerfile.includes("RUN npm ci"));
  assert.ok(dockerfile.includes("RUN npx prisma generate && npm run build"));
  assert.ok(dockerfile.includes("RUN npm ci --omit=dev"));
  assert.ok(dockerfile.includes("USER node"));
  assert.ok(dockerfile.includes('CMD ["npm", "start"]'));
  assert.equal(dockerfile.includes("npm run dev"), false);
});

test("development compose never runs destructive schema synchronization", () => {
  assert.equal(baseCompose.includes("db:push"), false);
  assert.ok(baseCompose.includes("db:migrate:deploy"));
  assert.ok(
    baseCompose.includes(
      "migrate:\n        condition: service_completed_successfully"
    )
  );
  assert.ok(baseCompose.includes("/api/v1/health/live"));
});

test("production compose uses the built image and one-shot migrations", () => {
  assert.ok(prodCompose.includes("volumes: !reset []"));
  assert.ok(prodCompose.includes("db:migrate:deploy"));
  assert.equal(prodCompose.includes("./strus-backend:/app"), false);
  assert.equal(prodCompose.includes("npm run dev"), false);
  assert.equal(prodCompose.includes("db:push"), false);
});

test("Compose database credentials are parameterized with placeholders", () => {
  assert.ok(
    baseCompose.includes(
      "${POSTGRES_PASSWORD:?Set POSTGRES_PASSWORD in .env}"
    )
  );
  assert.equal(baseCompose.includes("POSTGRES_PASSWORD: postgres"), false);
  assert.ok(
    exampleEnv.includes("POSTGRES_PASSWORD=replace-with-postgres-password")
  );
});

test("environment validation rejects placeholders and invalid schemes", () => {
  assert.equal(envSchema.safeParse(validTestEnv).success, true);
  assert.equal(
    envSchema.safeParse({
      ...validTestEnv,
      JWT_ACCESS_SECRET: "replace-with-at-least-32-character-access-secret",
    }).success,
    false
  );
  assert.equal(
    envSchema.safeParse({
      ...validTestEnv,
      CLOUDINARY_AUTH_TOKEN_KEY: "00000000000000000000000000000000",
    }).success,
    false
  );
  assert.equal(
    envSchema.safeParse({
      ...validTestEnv,
      FRONTEND_URL: "javascript:alert(1)",
    }).success,
    false
  );
  assert.equal(
    envSchema.safeParse({
      ...validTestEnv,
      REDIS_URL: "postgres://localhost:5432/strus",
    }).success,
    false
  );
  assert.equal(
    envSchema.safeParse({
      ...validTestEnv,
      SHADOW_DATABASE_URL:
        "postgresql://postgres:postgres@localhost:5433/strus_shadow?schema=public",
    }).success,
    true
  );
  assert.ok(backendExampleEnv.includes("SHADOW_DATABASE_URL"));
  assert.equal(
    backendExampleEnv.includes(
      "CLOUDINARY_AUTH_TOKEN_KEY=00000000000000000000000000000000"
    ),
    false
  );
});

test("production requires a Cloudinary auth token key for private delivery", () => {
  const productionEnv = {
    ...validTestEnv,
    NODE_ENV: "production",
  };

  // Production without the key must fail fast at startup.
  const withoutKey = { ...productionEnv };
  delete (withoutKey as { CLOUDINARY_AUTH_TOKEN_KEY?: string })
    .CLOUDINARY_AUTH_TOKEN_KEY;

  const missing = envSchema.safeParse(withoutKey);
  assert.equal(missing.success, false);

  if (!missing.success) {
    assert.ok(
      missing.error.issues.some(
        (issue) =>
          issue.path.includes("CLOUDINARY_AUTH_TOKEN_KEY") &&
          /required in production/i.test(issue.message)
      ),
      "production must report the missing Cloudinary auth token key"
    );
  }

  // A malformed key is rejected in every environment.
  assert.equal(
    envSchema.safeParse({
      ...productionEnv,
      CLOUDINARY_AUTH_TOKEN_KEY: "not-a-valid-key",
    }).success,
    false
  );

  // A valid key satisfies production validation.
  assert.equal(envSchema.safeParse(productionEnv).success, true);
});
