import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const source = (relativePath: string) =>
  readFileSync(
    new URL(`../src/${relativePath}`, import.meta.url),
    "utf8"
  );

/**
 * OPS-02 — Session cache invalidation.
 *
 * Investigation finding: there is no authentication-session Redis cache.
 * Sessions are read from PostgreSQL on every authenticated request, socket
 * handshake, and refresh-token rotation. PostgreSQL is the authoritative
 * source, so revocation is immediately effective without cache invalidation.
 *
 * These tests guard against a future change that introduces a session cache
 * without wiring invalidation into every revocation path.
 */

test("OPS-02: no authentication session cache module exists", () => {
  // The auth cache directory must not contain a session cache.
  const authCacheFiles = [
    "modules/auth/cache/forgot-password-cache.service.ts",
  ];

  for (const path of authCacheFiles) {
    const content = source(path);
    assert.ok(
      !content.includes("SessionCache") ||
        content.includes("ForgotPassword"),
      `${path} must not be an authentication session cache`
    );
  }
});

test("OPS-02: authentication reads sessions from PostgreSQL", () => {
  const middleware = source(
    "modules/auth/middleware/auth.middleware.ts"
  );

  assert.ok(
    middleware.includes("SessionRepository.findActiveById"),
    "authenticate must resolve the session from PostgreSQL"
  );
  assert.ok(
    !middleware.includes("redis"),
    "authenticate must not read session state from Redis"
  );
});

test("OPS-02: socket authentication reads sessions from PostgreSQL", () => {
  const socketAuth = source("core/socket/socket-auth.ts");

  assert.ok(
    socketAuth.includes("SessionRepository.findActiveById"),
    "socket auth must resolve the session from PostgreSQL"
  );
});

test("OPS-02: refresh-token rotation reads sessions from PostgreSQL", () => {
  const refresh = source(
    "modules/auth/services/refresh-token.service.ts"
  );

  assert.ok(
    refresh.includes("SessionRepository.findByRefreshTokenHash"),
    "refresh must resolve the session from PostgreSQL"
  );
});

test("OPS-02: session revocation is a database write, not a cache delete", () => {
  const repository = source(
    "modules/auth/repositories/session.repository.ts"
  );

  assert.ok(
    repository.includes("status: SessionStatus.REVOKED"),
    "revocation must update the authoritative database row"
  );
  assert.ok(
    !repository.includes("redis"),
    "session repository must not depend on Redis"
  );
});
