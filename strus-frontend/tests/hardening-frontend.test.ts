import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { isAuthSessionError } from "../src/features/auth/utils/auth-error";

const source = (relativePath: string) =>
  readFileSync(
    new URL(`../src/${relativePath}`, import.meta.url),
    "utf8"
  );

test("getMe clears local auth only for 401 session failures", () => {
  const service = source("features/auth/services/auth.service.ts");

  assert.ok(service.includes("if (isAuthSessionError(error))"));
  assert.ok(
    isAuthSessionError({
      response: { status: 401, data: { code: "INVALID_TOKEN" } },
    })
  );
  assert.equal(
    isAuthSessionError({ response: { status: 401, code: "RATE_LIMITED" } }),
    false
  );
  assert.equal(
    isAuthSessionError({
      response: { status: 500, data: { code: "INTERNAL_SERVER_ERROR" } },
    }),
    false
  );
  assert.equal(isAuthSessionError({ code: "NETWORK_ERROR" }), false);
});

test("proactive and reactive token refresh share one single-flight request", () => {
  const hook = source("features/auth/hooks/useTokenRefresh.ts");
  const client = source("lib/api/api-client.ts");

  assert.ok(hook.includes("await refreshAccessToken()"));
  assert.equal(hook.includes("axios.post"), false);
  assert.ok(client.includes("export const refreshAccessToken"));
  assert.ok(client.includes("isRefreshing"));
  assert.ok(client.includes("subscribeTokenRefresh"));
  assert.ok(client.includes("useAuthStore.getState().clearAuth()"));
  assert.ok(
    hook.includes("logDevError('Failed to proactively refresh token', {")
  );
  assert.equal(
    hook.includes("console.error("),
    false
  );
});

test("workspace list follows the bare-array backend contract", () => {
  const service = source("features/workspace/api/workspace.service.ts");
  const types = source("features/workspace/types/workspace.types.ts");
  const card = source("features/workspace/components/WorkspaceCard.tsx");

  assert.ok(
    types.includes("export type WorkspaceListResponse = WorkspaceSummary[]")
  );
  assert.ok(types.includes("myRole: WorkspaceRole"));
  assert.ok(service.includes("return response.data;"));
  assert.equal(service.includes("pagination: {"), false);
  assert.equal(service.includes("w.role || w.myRole"), false);
  assert.ok(card.includes("{workspace.myRole}"));
});

test("workspace mutations invalidate dashboard and event views", () => {
  const hooks = source("features/workspace/hooks/useWorkspace.ts");

  assert.ok(hooks.includes("['dashboard', 'client']"));
  assert.ok(hooks.includes("['dashboard', 'professional']"));
  assert.ok(hooks.includes("EVENT_QUERY_KEYS.all"));
  assert.equal(hooks.includes("useInfiniteQuery"), false);
});

test("resolution panel surfaces loading, error, and retry states", () => {
  const panel = source(
    "features/resolution/components/MilestoneResolutionPanel.tsx"
  );

  assert.ok(panel.includes('role="status"'));
  assert.ok(panel.includes('role="alert"'));
  assert.ok(panel.includes("Unable to load resolution details."));
  assert.ok(panel.includes("retryFailedQueries"));
  assert.ok(panel.includes("!hasQueryError"));
});
