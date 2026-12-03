import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  isSafeHttpsUrl,
  safeHttpsUrl,
} from "../src/lib/security/safe-url";

const source = (relativePath: string): string =>
  readFileSync(
    new URL(`../src/${relativePath}`, import.meta.url),
    "utf8"
  );

test("only plain HTTPS URLs are accepted for browser file links", () => {
  assert.equal(
    isSafeHttpsUrl(
      "https://res.cloudinary.com/demo/raw/upload/v1/file.pdf?__cld_token__=abc"
    ),
    true
  );
  assert.equal(
    safeHttpsUrl("https://example.com/file.pdf"),
    "https://example.com/file.pdf"
  );

  for (const unsafe of [
    "javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "file:///etc/passwd",
    "http://example.com/file.pdf",
    "//example.com/file.pdf",
    "https://user:password@example.com/file.pdf",
    "https://example.com/\njavascript:alert(1)",
    42,
    null,
    undefined,
  ]) {
    assert.equal(isSafeHttpsUrl(unsafe), false);
    assert.equal(safeHttpsUrl(unsafe), null);
  }
});

test("file links are opened through the safe URL helper", () => {
  for (const relativePath of [
    "features/execution/components/MilestoneDeliveryPanel.tsx",
    "features/execution/components/ProjectAssetsPanel.tsx",
  ]) {
    const code = source(relativePath);
    assert.equal(code.includes("window.open("), false);
    assert.ok(code.includes("openSafeUrl("));
  }
});

test("communication previews use the safe URL helper", () => {
  const code = source(
    "features/communication/components/MessageAttachmentItem.tsx"
  );

  assert.equal(code.includes("isHttpUrl"), false);
  assert.ok(code.includes("isSafeHttpsUrl("));
  assert.ok(code.includes('referrerPolicy="no-referrer"'));
});

test("token-bearing request failures do not log raw errors in production", () => {
  const guardedFiles = [
    "components/navigation/HeaderAccountMenu.tsx",
    "components/navigation/UserMenu.tsx",
    "features/agreement/components/InviteProfessionalModal.tsx",
    "features/auth/hooks/useTokenRefresh.ts",
  ];

  for (const relativePath of guardedFiles) {
    assert.equal(
      source(relativePath).includes("console.error("),
      false
    );
  }

  assert.ok(
    source("lib/logging/dev-logger.ts").includes(
      "import.meta.env?.DEV === true"
    )
  );
});
