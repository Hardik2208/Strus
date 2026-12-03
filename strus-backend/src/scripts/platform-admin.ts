/**
 * Trusted platform-administration provisioning CLI.
 *
 * This is a thin adapter over PlatformAdminProvisioningService. It never
 * authenticates an administrator. Server shell + DATABASE_URL access is the
 * trust boundary, so every non-bootstrap command requires --break-glass and
 * writes an honest, explicitly unverified CLI_OPERATOR audit entry.
 *
 * Usage:
 *   npm run platform:admin -- bootstrap --email owner@strus.com \
 *     --operator oncall-sre --reason "initial platform owner" --confirm
 *
 *   npm run platform:admin -- grant --email ops@strus.com \
 *     --role PLATFORM_REVIEWER --operator oncall-sre \
 *     --reason "dispute review" --break-glass --confirm
 *
 *   npm run platform:admin -- designate --email owner@strus.com \
 *     --operator oncall-sre --reason "initial platform owner" --confirm
 *
 * Commands: bootstrap | designate | grant | role | suspend | restore | revoke | regrant
 *
 * There is no command to create users, delete administrators, or update
 * audit rows. Audit history is append-only at the database level.
 */

import { PrismaClient } from "../generated/prisma/client.js";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

import { prisma } from "../core/database/prisma.js";

import {
  PlatformAdminRole,
} from "../generated/prisma/enums.js";

import { platformOperatorHandleSchema } from "../modules/admin/audit/platform-audit-metadata.schema.js";
import { PlatformAdminRepository } from "../modules/admin/repositories/platform-admin.repository.js";
import { PlatformAdminProvisioningService } from "../modules/admin/services/platform-admin-provisioning.service.js";

type Command =
  | "bootstrap"
  | "designate"
  | "grant"
  | "role"
  | "suspend"
  | "restore"
  | "revoke"
  | "regrant";

const COMMANDS: ReadonlySet<Command> = new Set([
  "bootstrap",
  "designate",
  "grant",
  "role",
  "suspend",
  "restore",
  "revoke",
  "regrant",
]);

interface ParsedArgs {
  command: Command;
  values: Map<string, string>;
  flags: Set<string>;
}

function fail(message: string): never {
  console.error(`❌ ${message}`);
  process.exit(1);
}

function parseArgs(argv: string[]): ParsedArgs {
  const [command, ...rest] = argv;

  if (!command || !COMMANDS.has(command as Command)) {
    fail(
      "A command is required: bootstrap, grant, role, suspend, restore, revoke or regrant."
    );
  }

  const values = new Map<string, string>();
  const flags = new Set<string>();

  for (let index = 0; index < rest.length; index += 1) {
    const token = rest[index]!;

    if (!token.startsWith("--")) {
      fail(`Unexpected argument: ${token}`);
    }

    const name = token.slice(2);
    const next = rest[index + 1];

    if (!next || next.startsWith("--")) {
      flags.add(name);
      continue;
    }

    values.set(name, next);
    index += 1;
  }

  return { command: command as Command, values, flags };
}

function requireValue(
  args: ParsedArgs,
  name: string
): string {
  const value = args.values.get(name);

  if (!value) {
    fail(`--${name} is required.`);
  }

  return value;
}

function parseRole(value: string): PlatformAdminRole {
  if (
    !Object.values(PlatformAdminRole).includes(
      value as PlatformAdminRole
    )
  ) {
    fail(
      `--role must be one of ${Object.values(PlatformAdminRole).join(", ")}.`
    );
  }

  return value as PlatformAdminRole;
}

function requireOperator(args: ParsedArgs): string {
  const operator = requireValue(args, "operator");
  const parsed = platformOperatorHandleSchema.safeParse(
    operator
  );

  if (!parsed.success) {
    fail(
      "--operator must be a pseudonymous lowercase handle (no email, spaces or personal names)."
    );
  }

  return operator;
}

/**
 * Creates a PrismaClient connected as the migration/owner role.
 *
 * The designate command must run as strus_migrator so that the database
 * trigger's current_user = 'strus_migrator' check passes. The runtime role
 * (strus_app) can never designate the primary owner, even if it forges the
 * strus.primary_owner_designation GUC.
 */
function createMigratorPrisma(): PrismaClient {
  const migrationUrl = process.env.MIGRATION_DATABASE_URL?.trim();

  if (!migrationUrl) {
    fail(
      "MIGRATION_DATABASE_URL is required to designate the primary owner. " +
        "Connect as the migration/owner role (strus_migrator)."
    );
  }

  const pool = new Pool({ connectionString: migrationUrl });
  const adapter = new PrismaPg(pool);

  return new PrismaClient({ adapter });
}

function requireConfirmed(args: ParsedArgs): void {
  if (!args.flags.has("confirm")) {
    fail(
      "This command mutates platform administration. Re-run with --confirm."
    );
  }
}

function requireBreakGlass(
  args: ParsedArgs,
  command: Command
): void {
  if (
    command !== "bootstrap" &&
    !args.flags.has("break-glass")
  ) {
    fail(
      "CLI mutations bypass authenticated administrator authorization. Re-run with --break-glass to acknowledge this."
    );
  }
}

async function resolveUserByEmail(email: string) {
  const user = await PlatformAdminRepository.findUserByEmail(
    email
  );

  if (!user) {
    fail(`No user exists with email ${email}. The CLI never creates users.`);
  }

  return user;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));

  const email = requireValue(args, "email").trim().toLowerCase();
  const operator = requireOperator(args);
  const reason = requireValue(args, "reason");

  requireConfirmed(args);
  requireBreakGlass(args, args.command);

  const roleCommands = new Set<Command>([
    "grant",
    "role",
    "regrant",
  ]);

  if (args.values.has("role") && !roleCommands.has(args.command)) {
    fail(`--role is not accepted for ${args.command}.`);
  }

  const user = await resolveUserByEmail(email);

  const shared = {
    userId: user.id,
    reason,
  };

  let result;

  switch (args.command) {
    case "bootstrap": {
      result = await PlatformAdminProvisioningService.bootstrap(
        {
          ...shared,
          operator,
        }
      );
      break;
    }

    case "designate": {
      const migratorPrisma = createMigratorPrisma();
      try {
        result = await PlatformAdminProvisioningService.designatePrimaryOwner(
          {
            ...shared,
            operator,
          },
          migratorPrisma
        );
      } finally {
        await migratorPrisma.$disconnect();
      }
      break;
    }

    case "grant": {
      result = await PlatformAdminProvisioningService.provision(
        {
          ...shared,
          role: parseRole(requireValue(args, "role")),
          actor: { type: "CLI_OPERATOR", operator },
        }
      );
      break;
    }

    case "role": {
      result =
        await PlatformAdminProvisioningService.changeRole(
          {
            ...shared,
            role: parseRole(requireValue(args, "role")),
            actor: { type: "CLI_OPERATOR", operator },
          }
        );
      break;
    }

    case "suspend": {
      result = await PlatformAdminProvisioningService.suspend(
        {
          ...shared,
          actor: { type: "CLI_OPERATOR", operator },
        }
      );
      break;
    }

    case "restore": {
      result = await PlatformAdminProvisioningService.restore(
        {
          ...shared,
          actor: { type: "CLI_OPERATOR", operator },
        }
      );
      break;
    }

    case "revoke": {
      result = await PlatformAdminProvisioningService.revoke(
        {
          ...shared,
          actor: { type: "CLI_OPERATOR", operator },
        }
      );
      break;
    }

    case "regrant": {
      result = await PlatformAdminProvisioningService.regrant(
        {
          ...shared,
          role: parseRole(requireValue(args, "role")),
          actor: { type: "CLI_OPERATOR", operator },
        }
      );
      break;
    }
  }

  // Print identifiers and state only. Never print credentials or tokens.
  console.log(
    JSON.stringify(
      {
        id: result.id,
        userId: result.userId,
        role: result.role,
        status: result.status,
      },
      null,
      2
    )
  );
}

main()
  .catch((error: unknown) => {
    const message =
      error instanceof Error ? error.message : String(error);

    console.error(`❌ ${message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
