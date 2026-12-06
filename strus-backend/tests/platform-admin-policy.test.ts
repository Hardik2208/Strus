import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

import { AppError } from "../src/core/errors/AppError.js";
import { ErrorCode } from "../src/core/errors/ErrorCodes.js";
import {
  PlatformAdminRole,
  PlatformAdminStatus,
} from "../src/generated/prisma/enums.js";
import { platformAuditMetadataSchema } from "../src/modules/admin/audit/platform-audit-metadata.schema.js";
import {
  decidePlatformAdminTransition,
} from "../src/modules/admin/policy/platform-admin-policy.js";
import type {
  PlatformAdminCurrentState,
  PlatformAdminTransition,
} from "../src/modules/admin/types/platform-admin-transition.js";
import { JwtUtil } from "../src/modules/auth/utils/jwt.util.js";

const R = PlatformAdminRole;
const S = PlatformAdminStatus;

function decide(
  transition: PlatformAdminTransition,
  options: {
    current?: PlatformAdminCurrentState | null;
    requestedRole?: PlatformAdminRole;
    actorAdminId?: string | null;
    targetAdminId?: string | null;
    activeSuperAdminCount?: number;
    allowSuperAdminAssignment?: boolean;
  } = {}
) {
  return decidePlatformAdminTransition({
    transition,
    current: options.current ?? null,
    requestedRole: options.requestedRole,
    actorAdminId: options.actorAdminId ?? null,
    targetAdminId: options.targetAdminId ?? null,
    activeSuperAdminCount:
      options.activeSuperAdminCount ?? 0,
    allowSuperAdminAssignment:
      options.allowSuperAdminAssignment ?? false,
  });
}

function assertCode(
  error: unknown,
  code: ErrorCode
): void {
  assert.ok(error instanceof AppError);
  assert.equal(error.code, code);
}

// ==================================================
// Status transition matrix
// ==================================================

test("bootstrap is allowed only when no active super administrator exists", () => {
  const decision = decide("BOOTSTRAP", {
    activeSuperAdminCount: 0,
  });

  assert.equal(decision.nextRole, R.PLATFORM_SUPER_ADMIN);
  assert.equal(decision.nextStatus, S.ACTIVE);

  assert.throws(
    () => decide("BOOTSTRAP", { activeSuperAdminCount: 1 }),
    (error: unknown) => {
      assertCode(error, ErrorCode.PLATFORM_PROVISIONING_REFUSED);
      return true;
    }
  );
});

test("bootstrap refuses a user that already has a platform record", () => {
  assert.throws(
    () =>
      decide("BOOTSTRAP", {
        current: { role: R.PLATFORM_REVIEWER, status: S.ACTIVE },
        activeSuperAdminCount: 0,
      }),
    (error: unknown) => {
      assertCode(error, ErrorCode.PLATFORM_PROVISIONING_REFUSED);
      return true;
    }
  );
});

test("provision creates an active row with the requested role", () => {
  for (const role of Object.values(R)) {
    const decision = decide("PROVISION", {
      requestedRole: role,
      // Super administrator assignment is a break-glass CLI capability. The
      // authenticated administrator API fails closed without this flag.
      allowSuperAdminAssignment: true,
    });

    assert.equal(decision.nextRole, role);
    assert.equal(decision.nextStatus, S.ACTIVE);
  }

  // The secure default must reject super administrator assignment.
  assert.throws(
    () =>
      decide("PROVISION", {
        requestedRole: R.PLATFORM_SUPER_ADMIN,
      }),
    (error: unknown) => {
      assertCode(error, ErrorCode.PLATFORM_ROLE_NOT_ASSIGNABLE);
      return true;
    }
  );

  assert.throws(
    () => decide("PROVISION"),
    (error: unknown) => {
      assertCode(error, ErrorCode.PLATFORM_INVALID_TRANSITION);
      return true;
    }
  );
});

test("role changes are allowed only for active administrators", () => {
  const decision = decide("ROLE_CHANGE", {
    current: { role: R.PLATFORM_REVIEWER, status: S.ACTIVE },
    requestedRole: R.PLATFORM_ADMIN,
    activeSuperAdminCount: 1,
  });

  assert.equal(decision.nextRole, R.PLATFORM_ADMIN);
  assert.equal(decision.nextStatus, S.ACTIVE);
  assert.equal(decision.roleChanged, true);

  for (const status of [S.SUSPENDED, S.REVOKED]) {
    assert.throws(
      () =>
        decide("ROLE_CHANGE", {
          current: { role: R.PLATFORM_ADMIN, status },
          requestedRole: R.PLATFORM_REVIEWER,
          activeSuperAdminCount: 1,
        }),
      (error: unknown) => {
        assertCode(error, ErrorCode.PLATFORM_INVALID_TRANSITION);
        return true;
      }
    );
  }
});

test("a no-op role change is refused instead of writing audit noise", () => {
  assert.throws(
    () =>
      decide("ROLE_CHANGE", {
        current: { role: R.PLATFORM_ADMIN, status: S.ACTIVE },
        requestedRole: R.PLATFORM_ADMIN,
        activeSuperAdminCount: 1,
      }),
    (error: unknown) => {
      assertCode(error, ErrorCode.PLATFORM_NOOP_TRANSITION);
      return true;
    }
  );
});

test("suspend, restore and revoke follow the matrix", () => {
  const suspended = decide("SUSPEND", {
    current: { role: R.PLATFORM_ADMIN, status: S.ACTIVE },
    activeSuperAdminCount: 1,
  });

  assert.equal(suspended.nextStatus, S.SUSPENDED);
  assert.equal(suspended.setSuspendedAt, true);
  assert.equal(suspended.nextRole, R.PLATFORM_ADMIN);

  const restored = decide("RESTORE", {
    current: { role: R.PLATFORM_ADMIN, status: S.SUSPENDED },
    activeSuperAdminCount: 1,
  });

  assert.equal(restored.nextStatus, S.ACTIVE);
  assert.equal(restored.nextRole, R.PLATFORM_ADMIN);
  assert.equal(restored.clearSuspendedAt, true);

  const revokedFromActive = decide("REVOKE", {
    current: { role: R.PLATFORM_ADMIN, status: S.ACTIVE },
    activeSuperAdminCount: 1,
  });

  assert.equal(revokedFromActive.nextStatus, S.REVOKED);
  assert.equal(revokedFromActive.setRevokedAt, true);
  assert.equal(revokedFromActive.clearSuspendedAt, true);

  const revokedFromSuspended = decide("REVOKE", {
    current: { role: R.PLATFORM_ADMIN, status: S.SUSPENDED },
    activeSuperAdminCount: 1,
  });

  assert.equal(revokedFromSuspended.nextStatus, S.REVOKED);
  assert.equal(revokedFromSuspended.setRevokedAt, true);
  assert.equal(revokedFromSuspended.clearSuspendedAt, true);

  assert.throws(
    () =>
      decide("SUSPEND", {
        current: { role: R.PLATFORM_ADMIN, status: S.REVOKED },
        activeSuperAdminCount: 1,
      }),
    (error: unknown) => {
      assertCode(error, ErrorCode.PLATFORM_INVALID_TRANSITION);
      return true;
    }
  );
});

test("restore from suspension preserves the stored role and ignores role input", () => {
  const decision = decide("RESTORE", {
    current: {
      role: R.PLATFORM_SUPER_ADMIN,
      status: S.SUSPENDED,
    },
    requestedRole: R.PLATFORM_REVIEWER,
    activeSuperAdminCount: 1,
  });

  assert.equal(decision.nextRole, R.PLATFORM_SUPER_ADMIN);
  assert.equal(decision.roleChanged, false);
});

test("regrant requires an explicit role and only applies to revoked rows", () => {
  const decision = decide("REGRANT", {
    current: { role: R.PLATFORM_REVIEWER, status: S.REVOKED },
    requestedRole: R.PLATFORM_ADMIN,
    activeSuperAdminCount: 1,
  });

  assert.equal(decision.nextRole, R.PLATFORM_ADMIN);
  assert.equal(decision.nextStatus, S.ACTIVE);
  assert.equal(decision.clearRevokedAt, true);
  assert.equal(decision.roleChanged, true);

  const sameRole = decide("REGRANT", {
    current: { role: R.PLATFORM_REVIEWER, status: S.REVOKED },
    requestedRole: R.PLATFORM_REVIEWER,
    activeSuperAdminCount: 1,
  });

  assert.equal(sameRole.roleChanged, false);

  assert.throws(
    () =>
      decide("REGRANT", {
        current: { role: R.PLATFORM_REVIEWER, status: S.REVOKED },
        activeSuperAdminCount: 1,
      }),
    (error: unknown) => {
      assertCode(error, ErrorCode.PLATFORM_INVALID_TRANSITION);
      return true;
    }
  );

  assert.throws(
    () =>
      decide("REGRANT", {
        current: { role: R.PLATFORM_REVIEWER, status: S.SUSPENDED },
        requestedRole: R.PLATFORM_REVIEWER,
        activeSuperAdminCount: 1,
      }),
    (error: unknown) => {
      assertCode(error, ErrorCode.PLATFORM_INVALID_TRANSITION);
      return true;
    }
  );
});

test("revoked administrators cannot be suspended and have no revoked-to-suspended path", () => {
  assert.throws(
    () =>
      decide("SUSPEND", {
        current: { role: R.PLATFORM_ADMIN, status: S.REVOKED },
        activeSuperAdminCount: 1,
      }),
    (error: unknown) => {
      assertCode(error, ErrorCode.PLATFORM_INVALID_TRANSITION);
      return true;
    }
  );
});

// ==================================================
// Last super administrator invariant
// ==================================================

test("the last active super administrator cannot be demoted, suspended or revoked", () => {
  const current = {
    role: R.PLATFORM_SUPER_ADMIN,
    status: S.ACTIVE,
  } as const;

  for (const transition of [
    "ROLE_CHANGE",
    "SUSPEND",
    "REVOKE",
  ] as const) {
    assert.throws(
      () =>
        decide(transition, {
          current,
          requestedRole:
            transition === "ROLE_CHANGE"
              ? R.PLATFORM_ADMIN
              : undefined,
          activeSuperAdminCount: 1,
        }),
      (error: unknown) => {
        assertCode(error, ErrorCode.PLATFORM_LAST_SUPER_ADMIN);
        return true;
      }
    );
  }
});

test("last super administrator guard permits changes when another active super exists", () => {
  const current = {
    role: R.PLATFORM_SUPER_ADMIN,
    status: S.ACTIVE,
  } as const;

  const demoted = decide("ROLE_CHANGE", {
    current,
    requestedRole: R.PLATFORM_ADMIN,
    activeSuperAdminCount: 2,
  });

  assert.equal(demoted.nextRole, R.PLATFORM_ADMIN);

  const suspended = decide("SUSPEND", {
    current,
    activeSuperAdminCount: 2,
  });

  assert.equal(suspended.nextStatus, S.SUSPENDED);

  const revoked = decide("REVOKE", {
    current,
    activeSuperAdminCount: 2,
  });

  assert.equal(revoked.nextStatus, S.REVOKED);
});

test("restoring or regranting to super administrator never threatens the invariant", () => {
  const restored = decide("RESTORE", {
    current: {
      role: R.PLATFORM_SUPER_ADMIN,
      status: S.SUSPENDED,
    },
    activeSuperAdminCount: 1,
  });

  assert.equal(restored.nextStatus, S.ACTIVE);

  const regranted = decide("REGRANT", {
    current: {
      role: R.PLATFORM_ADMIN,
      status: S.REVOKED,
    },
    requestedRole: R.PLATFORM_SUPER_ADMIN,
    activeSuperAdminCount: 0,
    // Super administrator regranting is a break-glass CLI capability.
    allowSuperAdminAssignment: true,
  });

  assert.equal(regranted.nextRole, R.PLATFORM_SUPER_ADMIN);
});

// ==================================================
// Self-action protection (verified actors only)
// ==================================================

test("verified administrators cannot demote, suspend or revoke themselves", () => {
  const actorAdminId = "11111111-1111-1111-1111-111111111111";
  const targetAdminId = actorAdminId;

  assert.throws(
    () =>
      decide("ROLE_CHANGE", {
        current: {
          role: R.PLATFORM_SUPER_ADMIN,
          status: S.ACTIVE,
        },
        requestedRole: R.PLATFORM_ADMIN,
        actorAdminId,
        targetAdminId,
        activeSuperAdminCount: 2,
      }),
    (error: unknown) => {
      assertCode(error, ErrorCode.PLATFORM_SELF_ACTION_FORBIDDEN);
      return true;
    }
  );

  assert.throws(
    () =>
      decide("SUSPEND", {
        current: { role: R.PLATFORM_ADMIN, status: S.ACTIVE },
        actorAdminId,
        targetAdminId,
        activeSuperAdminCount: 2,
      }),
    (error: unknown) => {
      assertCode(error, ErrorCode.PLATFORM_SELF_ACTION_FORBIDDEN);
      return true;
    }
  );

  assert.throws(
    () =>
      decide("REVOKE", {
        current: { role: R.PLATFORM_ADMIN, status: S.ACTIVE },
        actorAdminId,
        targetAdminId,
        activeSuperAdminCount: 2,
      }),
    (error: unknown) => {
      assertCode(error, ErrorCode.PLATFORM_SELF_ACTION_FORBIDDEN);
      return true;
    }
  );
});

test("CLI actors carry no verified identity, so identity self-guards do not apply", () => {
  // A CLI operator is deliberately unverified. Passing no actorAdminId cannot
  // satisfy the self-action check; governance invariants still apply.
  const decision = decide("SUSPEND", {
    current: { role: R.PLATFORM_ADMIN, status: S.ACTIVE },
    actorAdminId: null,
    targetAdminId: "22222222-2222-2222-2222-222222222222",
    activeSuperAdminCount: 2,
  });

  assert.equal(decision.nextStatus, S.SUSPENDED);
});

// ==================================================
// Audit metadata contract
// ==================================================

test("audit metadata accepts a bounded, flat, valid payload", () => {
  const parsed = platformAuditMetadataSchema.safeParse({
    reason: "  rotate on-call owner  ",
    fromRole: R.PLATFORM_ADMIN,
    toRole: R.PLATFORM_REVIEWER,
    fromStatus: S.ACTIVE,
    toStatus: S.ACTIVE,
  });

  assert.equal(parsed.success, true);

  if (parsed.success) {
    assert.equal(parsed.data.reason, "rotate on-call owner");
  }
});

test("audit metadata strips control characters and rejects empty reasons", () => {
  const parsed = platformAuditMetadataSchema.safeParse({
    reason: "  chapter\u0000one\u001f  ",
  });

  assert.equal(parsed.success, true);

  if (parsed.success) {
    assert.equal(parsed.data.reason, "chapter one");
  }

  assert.equal(
    platformAuditMetadataSchema.safeParse({ reason: " \u0000 " })
      .success,
    false
  );

  assert.equal(
    platformAuditMetadataSchema.safeParse({
      reason: "x".repeat(501),
    }).success,
    false
  );
});

test("audit metadata rejects unknown, prototype and nested keys", () => {
  const prototypeKey = JSON.parse(
    '{"reason":"ok","__proto__":{"polluted":true}}'
  ) as unknown;

  const constructorKey = JSON.parse(
    '{"reason":"ok","constructor":{"prototype":{"polluted":true}}}'
  ) as unknown;

  assert.equal(
    platformAuditMetadataSchema.safeParse(prototypeKey).success,
    false
  );
  assert.equal(
    platformAuditMetadataSchema.safeParse(constructorKey).success,
    false
  );
  assert.equal(
    platformAuditMetadataSchema.safeParse({
      reason: "ok",
      extra: "nope",
    }).success,
    false
  );
  assert.equal(
    platformAuditMetadataSchema.safeParse({
      reason: "ok",
      nested: { a: 1 },
    }).success,
    false
  );
  assert.equal(
    platformAuditMetadataSchema.safeParse({ reason: 1 }).success,
    false
  );
  assert.equal(
    platformAuditMetadataSchema.safeParse(null).success,
    false
  );
});

// ==================================================
// Static guarantees
// ==================================================

test("the audit repository exposes no update, upsert or delete method", () => {
  const source = readFileSync(
    fileURLToPath(
      new URL(
        "../src/modules/admin/repositories/platform-audit.repository.ts",
        import.meta.url
      )
    ),
    "utf8"
  );

  assert.doesNotMatch(
    source,
    /platformAuditLog\.(update|updateMany|upsert|delete|deleteMany)/
  );
  assert.doesNotMatch(
    source,
    /static\s+(update|upsert|delete|deleteMany)\s*\(/
  );
});

test("access tokens contain no platform role claim", () => {
  const token = JwtUtil.signAccessToken({
    userId: "33333333-3333-3333-3333-333333333333",
    sessionId: "44444444-4444-4444-4444-444444444444",
    deviceId: "55555555-5555-5555-5555-555555555555",
  });

  const payload = JwtUtil.verifyAccessToken(token);

  assert.equal("platformRole" in payload, false);
  assert.equal("platformAdminRole" in payload, false);
  assert.equal("role" in payload, false);
  assert.equal(payload.userId, "33333333-3333-3333-3333-333333333333");
});
