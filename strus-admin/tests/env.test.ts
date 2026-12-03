import test from "node:test";
import assert from "node:assert/strict";

import {
  createAdminEnv,
  DEFAULT_API_BASE_URL,
  DEFAULT_USER_APP_URL,
} from "../src/lib/config/env";

test("falls back to local defaults when no environment is supplied", () => {
  const env = createAdminEnv();

  assert.equal(env.apiBaseUrl, DEFAULT_API_BASE_URL);
  assert.equal(env.userAppUrl, DEFAULT_USER_APP_URL);
});

test("falls back to defaults for blank values", () => {
  const env = createAdminEnv({
    VITE_API_BASE_URL: "   ",
    VITE_USER_APP_URL: "",
  });

  assert.equal(env.apiBaseUrl, DEFAULT_API_BASE_URL);
  assert.equal(env.userAppUrl, DEFAULT_USER_APP_URL);
});

test("normalises valid http(s) URLs and strips trailing slashes", () => {
  const env = createAdminEnv({
    VITE_API_BASE_URL: "https://api.strus.example/api/v1///",
    VITE_USER_APP_URL: "https://strus.example/",
  });

  assert.equal(
    env.apiBaseUrl,
    "https://api.strus.example/api/v1"
  );
  assert.equal(env.userAppUrl, "https://strus.example");
});

test("trims surrounding whitespace before validating", () => {
  const env = createAdminEnv({
    VITE_API_BASE_URL: "  http://localhost:3000/api/v1  ",
  });

  assert.equal(env.apiBaseUrl, "http://localhost:3000/api/v1");
});

test("rejects a malformed API base URL", () => {
  assert.throws(
    () =>
      createAdminEnv({
        VITE_API_BASE_URL: "not-a-url",
      }),
    /VITE_API_BASE_URL must be an absolute http\(s\) URL/
  );
});

test("rejects non-http protocols", () => {
  assert.throws(
    () =>
      createAdminEnv({
        VITE_USER_APP_URL: "javascript:alert(1)",
      }),
    /VITE_USER_APP_URL must use http or https/
  );
});
