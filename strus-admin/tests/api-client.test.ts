import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type {
  IncomingMessage,
  ServerResponse,
} from "node:http";
import type { AddressInfo } from "node:net";

import { createApiClient } from "../src/lib/api/api-client";
import {
  createMemoryStorage,
  createTokenManager,
} from "../src/lib/auth/token-manager";
import { sessionEvents } from "../src/lib/auth/session-events";

type Handler = (
  request: IncomingMessage,
  response: ServerResponse
) => void;

interface TestServer {
  baseURL: string;
  close: () => Promise<void>;
}

async function startServer(handler: Handler): Promise<TestServer> {
  const server = createServer(handler);

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  const address = server.address() as AddressInfo;

  return {
    baseURL: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => {
          if (error) {
            reject(error);
            return;
          }

          resolve();
        });
      }),
  };
}

function sendJson(
  response: ServerResponse,
  status: number,
  body: unknown
): void {
  response.writeHead(status, {
    "Content-Type": "application/json",
  });
  response.end(JSON.stringify(body));
}

function countExpiryEvents(): {
  count: () => number;
  dispose: () => void;
} {
  sessionEvents.clearListeners();

  let count = 0;

  const dispose = sessionEvents.onExpired(() => {
    count += 1;
  });

  return {
    count: () => count,
    dispose: () => {
      dispose();
      sessionEvents.clearListeners();
    },
  };
}

test("refreshes an expired access token once and retries the request", async () => {
  const tokens = createTokenManager(createMemoryStorage());
  tokens.setTokens("old-access", "refresh-1");

  const expiry = countExpiryEvents();
  let refreshCalls = 0;

  const server = await startServer((request, response) => {
    if (request.url === "/auth/refresh-token") {
      refreshCalls += 1;
      sendJson(response, 200, {
        success: true,
        data: {
          accessToken: "new-access",
          refreshToken: "refresh-2",
        },
      });
      return;
    }

    if (request.url === "/protected") {
      if (
        request.headers.authorization === "Bearer new-access"
      ) {
        sendJson(response, 200, {
          success: true,
          data: { ok: true },
        });
        return;
      }

      sendJson(response, 401, {
        success: false,
        code: "UNAUTHORIZED",
        message: "Access token expired",
      });
      return;
    }

    sendJson(response, 404, { success: false });
  });

  try {
    const client = createApiClient({
      baseURL: server.baseURL,
      tokens,
    });

    const result = await client.get<{ ok: boolean }>("/protected");

    assert.deepEqual(result, {
      success: true,
      data: { ok: true },
    });
    assert.equal(refreshCalls, 1);
    assert.equal(tokens.getAccessToken(), "new-access");
    assert.equal(tokens.getRefreshToken(), "refresh-2");
    assert.equal(expiry.count(), 0);
  } finally {
    await server.close();
    expiry.dispose();
  }
});

test("a failed refresh clears tokens and emits session expiry", async () => {
  const tokens = createTokenManager(createMemoryStorage());
  tokens.setTokens("old-access", "refresh-1");

  const expiry = countExpiryEvents();

  const server = await startServer((request, response) => {
    if (request.url === "/auth/refresh-token") {
      sendJson(response, 401, {
        success: false,
        code: "SESSION_EXPIRED",
        message: "Refresh expired",
      });
      return;
    }

    sendJson(response, 401, {
      success: false,
      code: "UNAUTHORIZED",
      message: "Access token expired",
    });
  });

  try {
    const client = createApiClient({
      baseURL: server.baseURL,
      tokens,
    });

    await assert.rejects(
      client.get("/protected"),
      (error: { code?: string }) =>
        error.code === "SESSION_EXPIRED"
    );

    assert.equal(tokens.getAccessToken(), null);
    assert.equal(tokens.getRefreshToken(), null);
    assert.equal(expiry.count(), 1);
  } finally {
    await server.close();
    expiry.dispose();
  }
});

test("a forbidden response does not expire the session", async () => {
  const tokens = createTokenManager(createMemoryStorage());
  tokens.setTokens("access-1", "refresh-1");

  const expiry = countExpiryEvents();

  const server = await startServer((_request, response) => {
    sendJson(response, 403, {
      success: false,
      code: "PLATFORM_ACCESS_DENIED",
      message: "Not an administrator",
    });
  });

  try {
    const client = createApiClient({
      baseURL: server.baseURL,
      tokens,
    });

    await assert.rejects(
      client.get("/admin/me"),
      (error: { code?: string }) =>
        error.code === "PLATFORM_ACCESS_DENIED"
    );

    assert.equal(tokens.getAccessToken(), "access-1");
    assert.equal(tokens.getRefreshToken(), "refresh-1");
    assert.equal(expiry.count(), 0);
  } finally {
    await server.close();
    expiry.dispose();
  }
});

test("a missing refresh token expires the session without a refresh call", async () => {
  const tokens = createTokenManager(createMemoryStorage());
  tokens.setTokens("access-1", "");

  const expiry = countExpiryEvents();

  const server = await startServer((_request, response) => {
    sendJson(response, 401, {
      success: false,
      code: "UNAUTHORIZED",
      message: "Expired",
    });
  });

  try {
    const client = createApiClient({
      baseURL: server.baseURL,
      tokens,
    });

    await assert.rejects(client.get("/admin/me"));

    assert.equal(tokens.getAccessToken(), null);
    assert.equal(expiry.count(), 1);
  } finally {
    await server.close();
    expiry.dispose();
  }
});

test("login failures are not treated as an expired admin session", async () => {
  const tokens = createTokenManager(createMemoryStorage());
  tokens.setTokens("access-1", "refresh-1");

  const expiry = countExpiryEvents();
  let refreshCalls = 0;

  const server = await startServer((request, response) => {
    if (request.url === "/auth/refresh-token") {
      refreshCalls += 1;
    }

    sendJson(response, 401, {
      success: false,
      code: "INVALID_CREDENTIALS",
      message: "Invalid credentials",
    });
  });

  try {
    const client = createApiClient({
      baseURL: server.baseURL,
      tokens,
    });

    await assert.rejects(
      client.post("/auth/login", {
        email: "admin@strus.example",
        password: "wrong",
      })
    );

    assert.equal(refreshCalls, 0);
    assert.equal(tokens.getAccessToken(), "access-1");
    assert.equal(expiry.count(), 0);
  } finally {
    await server.close();
    expiry.dispose();
  }
});
