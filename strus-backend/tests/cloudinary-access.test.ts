import assert from "node:assert/strict";
import test from "node:test";

import { v2 as cloudinary } from "cloudinary";

import {
  buildCloudinarySignedAccessUrlOptions,
  PROJECT_ASSET_SIGNED_URL_TTL_SECONDS,
} from "../src/core/storage/cloudinary-access.js";

const authTokenKey =
  "0123456789abcdef0123456789abcdef";

test("signed delivery options use a Cloudinary auth token instead of expires_at", () => {
  const options =
    buildCloudinarySignedAccessUrlOptions({
      authTokenKey,
      resourceType: "raw",
      type: "authenticated",
      format: "pdf",
    });

  assert.equal(options.secure, true);
  assert.equal(options.sign_url, true);
  assert.equal(
    options.auth_token.duration,
    PROJECT_ASSET_SIGNED_URL_TTL_SECONDS
  );
  assert.equal(options.auth_token.key, authTokenKey);
  assert.equal(options.format, "pdf");
  assert.equal("expires_at" in options, false);
});

test("generated Cloudinary URL contains an expiring auth token", () => {
  cloudinary.config({
    cloud_name: "test-cloud",
    api_key: "test-key",
    api_secret: "test-secret",
    secure: true,
  });

  const before = Math.floor(Date.now() / 1000);

  const url = cloudinary.url(
    "strus/projects/assets/authenticated/test-file",
    buildCloudinarySignedAccessUrlOptions({
      authTokenKey,
      resourceType: "raw",
      type: "authenticated",
    })
  );

  const token = new URL(url).searchParams.get(
    "__cld_token__"
  );

  assert.ok(token, "expected a Cloudinary auth token");

  const expiryMatch = token.match(/exp=(\d+)/);
  assert.ok(expiryMatch, "expected exp in auth token");

  const expiry = Number(expiryMatch[1]);
  const now = Math.floor(Date.now() / 1000);

  // The SDK rounds its start time to the nearest second.
  assert.ok(
    expiry >= before + PROJECT_ASSET_SIGNED_URL_TTL_SECONDS &&
      expiry <=
        now + PROJECT_ASSET_SIGNED_URL_TTL_SECONDS + 1,
    `unexpected expiry ${expiry}`
  );
});
