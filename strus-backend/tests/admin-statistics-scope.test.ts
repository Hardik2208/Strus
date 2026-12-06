import test from "node:test";
import assert from "node:assert/strict";

import {
  PlatformAdminRole,
  PlatformAdminStatus,
} from "../src/generated/prisma/enums.js";
import { resolveStatisticsScope } from "../src/modules/admin/services/admin-statistics.service.js";
import type { PlatformAdminContext } from "../src/modules/admin/types/platform-admin-context.js";

function actor(
  role: PlatformAdminRole,
  isPrimaryOwner = false
): PlatformAdminContext {
  return {
    id: "admin_1",
    userId: "user_1",
    role,
    status: PlatformAdminStatus.ACTIVE,
    isPrimaryOwner,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
  };
}

test("reviewers only receive the shared business statistics scope", () => {
  assert.deepEqual(
    resolveStatisticsScope(
      actor(PlatformAdminRole.PLATFORM_REVIEWER)
    ),
    {
      people: false,
      audit: false,
      administrators: false,
    }
  );
});

test("platform administrators receive people and audit but not administrator aggregates", () => {
  assert.deepEqual(
    resolveStatisticsScope(
      actor(PlatformAdminRole.PLATFORM_ADMIN)
    ),
    {
      people: true,
      audit: true,
      administrators: false,
    }
  );
});

test("only the primary owner receives administrator aggregates", () => {
  assert.deepEqual(
    resolveStatisticsScope(
      actor(PlatformAdminRole.PLATFORM_SUPER_ADMIN, true)
    ),
    {
      people: true,
      audit: true,
      administrators: true,
    }
  );

  assert.deepEqual(
    resolveStatisticsScope(
      actor(PlatformAdminRole.PLATFORM_SUPER_ADMIN, false)
    ),
    {
      people: true,
      audit: true,
      administrators: false,
    }
  );
});
