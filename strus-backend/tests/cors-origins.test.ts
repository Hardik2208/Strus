import assert from "node:assert/strict";
import { once } from "node:events";
import type { Server } from "node:http";
import test from "node:test";

import app from "../src/app.js";
import { env } from "../src/core/config/env.js";
import {
  ALLOWED_FRONTEND_ORIGINS,
  CORS_ALLOWED_HEADERS,
  isAllowedFrontendOrigin,
  normalizeOrigin,
  resolveAllowedFrontendOrigins,
} from "../src/core/config/frontend-origins.js";

test("frontend origin allowlist normalizes trailing slashes and deduplicates", () => {
  assert.equal(
    normalizeOrigin("https://app.example.com/"),
    "https://app.example.com"
  );

  assert.deepEqual(
    resolveAllowedFrontendOrigins({
      frontendUrl: "https://app.example.com/",
      adminFrontendUrl: "https://admin.example.com/",
    }),
    [
      "https://app.example.com",
      "https://admin.example.com",
    ]
  );

  assert.deepEqual(
    resolveAllowedFrontendOrigins({
      frontendUrl: "https://app.example.com",
      adminFrontendUrl: "https://app.example.com/",
    }),
    ["https://app.example.com"]
  );
});

test("origin matching is exact and rejects unknown origins", () => {
  const allowed = ["https://app.example.com"];

  assert.equal(
    isAllowedFrontendOrigin("https://app.example.com", allowed),
    true
  );
  assert.equal(
    isAllowedFrontendOrigin("https://app.example.com/", allowed),
    true
  );
  assert.equal(
    isAllowedFrontendOrigin("https://evil.example.com", allowed),
    false
  );
  assert.equal(
    isAllowedFrontendOrigin("https://app.example.com.evil.test", allowed),
    false
  );
  assert.equal(
    isAllowedFrontendOrigin(undefined, allowed),
    true
  );
});

test("HTTP CORS preflight serves both configured frontends only", async () => {
  const server: Server = app.listen(0);
  await once(server, "listening");

  const address = server.address();
  assert.ok(address && typeof address !== "string");

  const url = `http://127.0.0.1:${address.port}${env.API_PREFIX}/auth/login`;

  const preflight = async (origin: string) => {
    const response = await fetch(url, {
      method: "OPTIONS",
      headers: {
        Origin: origin,
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers":
          CORS_ALLOWED_HEADERS.join(","),
      },
    });

    return {
      status: response.status,
      headers: response.headers,
    };
  };

  try {
    for (const origin of ALLOWED_FRONTEND_ORIGINS) {
      const response = await preflight(origin);

      assert.equal(response.status, 204);
      assert.equal(
        response.headers.get("access-control-allow-origin"),
        origin
      );
      // Authentication uses bearer tokens, not cookies, so the API must not
      // advertise credentialed CORS mode.
      assert.equal(
        response.headers.get(
          "access-control-allow-credentials"
        ),
        null
      );

      const allowedHeaders = (
        response.headers.get(
          "access-control-allow-headers"
        ) ?? ""
      ).toLowerCase();

      assert.match(allowedHeaders, /authorization/);
      assert.match(allowedHeaders, /content-type/);
    }

    const rejected = await preflight(
      "https://evil.example.com"
    );

    assert.equal(
      rejected.headers.get("access-control-allow-origin"),
      null
    );

    const missingOrigin = await fetch(url, {
      method: "OPTIONS",
      headers: {
        "Access-Control-Request-Method": "POST",
      },
    });

    assert.equal(
      missingOrigin.headers.get("access-control-allow-origin"),
      null
    );
  } finally {
    server.close();
  }
});
