/**
 * Run migrations with the dedicated migration credential.
 *
 * Production deployments must use this wrapper instead of calling
 * `prisma migrate deploy` directly. It refuses to run unless
 * MIGRATION_DATABASE_URL is present and distinct from DATABASE_URL, so a
 * deployment cannot silently apply schema changes with the runtime role.
 *
 * Neither URL is printed. Secrets belong in the deployment secret manager.
 */

import { spawn } from "node:child_process";

function refuse(message: string): never {
  console.error(`❌ MIGRATION REFUSED: ${message}`);
  process.exit(1);
}

const migrationUrl = process.env.MIGRATION_DATABASE_URL?.trim();

if (!migrationUrl) {
  refuse(
    "MIGRATION_DATABASE_URL is required. Runtime credentials must not be used for migrations.",
  );
}

if (
  process.env.DATABASE_URL &&
  process.env.DATABASE_URL.trim() === migrationUrl
) {
  refuse(
    "MIGRATION_DATABASE_URL must not equal DATABASE_URL. Use the dedicated migration role.",
  );
}

const executable = process.platform === "win32" ? "npx.cmd" : "npx";

const child = spawn(executable, ["prisma", "migrate", "deploy"], {
  stdio: "inherit",
  env: {
    ...process.env,
    // prisma.config.ts reads DATABASE_URL. Override it only for the child
    // process; the runtime configuration is untouched.
    DATABASE_URL: migrationUrl,
  },
});

child.on("error", (error) => {
  refuse(`Could not start Prisma: ${error.message}`);
});

child.on("exit", (code) => {
  process.exit(code ?? 1);
});
