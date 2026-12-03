import test from "node:test";
import assert from "node:assert/strict";

import type { AdminApiClient } from "../src/lib/api/api-client";
import type { ApiSuccess } from "../src/lib/api/api-error";
import { createAdminUsersApi } from "../src/features/admin/users/api/admin-users.api";
import type {
  AdminUserDetail,
  AdminUserListResponse,
} from "../src/features/admin/users/types/admin-user.types";

interface RecordedCall {
  method: "get" | "post" | "delete";
  url: string;
  body?: unknown;
}

function createFakeClient(
  data: unknown
): {
  client: AdminApiClient;
  calls: RecordedCall[];
} {
  const calls: RecordedCall[] = [];

  const respond = <T>(): Promise<ApiSuccess<T>> =>
    Promise.resolve({
      success: true,
      data: data as T,
    });

  return {
    calls,
    client: {
      get: <T>(url: string) => {
        calls.push({ method: "get", url });
        return respond<T>();
      },
      post: <T>(url: string, body?: unknown) => {
        calls.push({ method: "post", url, body });
        return respond<T>();
      },
      delete: <T>(url: string) => {
        calls.push({ method: "delete", url });
        return respond<T>();
      },
    },
  };
}

test("list builds a filtered query string", async () => {
  const { client, calls } = createFakeClient({
    items: [],
    nextCursor: null,
    hasMore: false,
  } satisfies AdminUserListResponse);

  const api = createAdminUsersApi(client);

  const result = await api.list({
    q: "phase user",
    status: "SUSPENDED",
    cursor: "next-page",
    limit: 25,
  });

  assert.deepEqual(result, {
    items: [],
    nextCursor: null,
    hasMore: false,
  });

  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.method, "get");

  const url = new URL(calls[0]!.url, "http://admin.local");

  assert.equal(url.pathname, "/admin/users");
  assert.equal(url.searchParams.get("q"), "phase user");
  assert.equal(url.searchParams.get("status"), "SUSPENDED");
  assert.equal(url.searchParams.get("cursor"), "next-page");
  assert.equal(url.searchParams.get("limit"), "25");
});

test("list omits empty filters", async () => {
  const { client, calls } = createFakeClient({
    items: [],
    nextCursor: null,
    hasMore: false,
  });

  await createAdminUsersApi(client).list({});

  assert.equal(calls[0]?.url, "/admin/users");
});

test("detail and mutations target the encoded user id", async () => {
  const { client, calls } = createFakeClient({
    id: "user/with space",
  } satisfies Partial<AdminUserDetail>);

  const api = createAdminUsersApi(client);

  await api.get("user/with space");
  await api.suspend("user/with space", "policy review");
  await api.reactivate("user/with space", "appeal accepted");

  assert.deepEqual(calls, [
    {
      method: "get",
      url: "/admin/users/user%2Fwith%20space",
    },
    {
      method: "post",
      url: "/admin/users/user%2Fwith%20space/suspend",
      body: { reason: "policy review" },
    },
    {
      method: "post",
      url: "/admin/users/user%2Fwith%20space/reactivate",
      body: { reason: "appeal accepted" },
    },
  ]);
});
