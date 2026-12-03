# Authenticated Browser Security Verification — Preparation

Date: 2026-11-29
Baseline: `.planning/remediation/SECURITY_REPORT.md`
Scope: read-only preparation for browser/E2E security tests using separate Client and Professional accounts.

No application code was modified. No commit, deploy, production migration, credential rotation, live provider call, or live browser security test was performed. No live provider credentials were used.

## Status vocabulary

Only the baseline report's statuses are used below:

| Label | Meaning used here |
|---|---|
| `FIXED AND VERIFIED` | Change is present and an executable local test or local HTTP request exercised the behavior. |
| `FIXED BUT NOT RUNTIME VERIFIED` | Change is present and covered by source/unit assertions, but the affected runtime path was not exercised. |
| `NOT FIXED` | Known issue remains with no change applied. |
| `REQUIRES PRODUCT DECISION` | Work is blocked on an owner decision about policy, semantics, UX, or acceptable thresholds. |
| `REQUIRES INFRASTRUCTURE ACCESS` | Work or verification is blocked on production, provider, proxy, TLS, or authenticated browser/E2E access. |

Passing unit tests and static assertions in the baseline are **not** treated as browser verification here.

## 1. Harness discovery

### Repository evidence reviewed

- `strus-frontend/package.json`: scripts are `dev`, `build`, `lint`, `test` (`tsx --test "tests/**/*.test.ts"`), and `preview`. No `e2e`, `test:e2e`, Playwright, Cypress, Puppeteer, Selenium, or WebDriver script/dependency is present.
- `strus-backend/package.json`: scripts are Node/Vitest-style unit/integration commands using `tsx --test`; no browser automation dependency is present.
- Lockfiles: no `playwright`, `@playwright/test`, `puppeteer`, `cypress`, or `selenium` match in either package lockfile.
- Config/filesystem search: no `playwright.config.*`, `cypress.config.*`, `e2e/`, or browser spec directory exists. The only E2E-named repo file is `.planning/execution-manual-e2e-plan.md`, which describes an unrun manual campaign; it is a handoff plan, not an automated harness.
- `strus-frontend/tests/*` are Node `node:test`/`tsx` source and pure-function tests (for example `security-url.test.ts`, `hardening-frontend.test.ts`). They do not launch a browser.
- `docker-compose.yml` defines `postgres`, `redis`, `migrate`, and `backend` only. There is no frontend, browser, Playwright, or Selenium service. `docker-compose.prod.yml` is a deployment override, not a browser test stack.
- `README.md` and `strus-frontend/README.md` document local Compose/Vite usage but no authenticated browser test command.
- `.planning/remediation/SECURITY_REPORT.md` row “Live provider and authenticated browser/E2E verification” is `REQUIRES INFRASTRUCTURE ACCESS`; rows for console output, socket behavior, and signed delivery explicitly note missing browser/provider runtime verification.
- `.opencode/get-shit-done/workflows/ui-review.md`, `verify-work.md`, and `.opencode/agents/gsd-ui-auditor.md` mention Playwright MCP as an optional UI-review capability. Those files are generic workflow templates; no Playwright MCP tool is available in this session, and they do not constitute a repo harness.
- Tool discovery in this session found no browser automation or Playwright MCP tools.

### Environment observations

- `docker compose ps` showed `strus-backend`, `strus-postgres`, and `strus-redis` running/healthy. The backend publishes port `3000`.
- A Node process was listening on `5173` (likely Vite dev). This is a dev server observation, not a browser harness.
- A Google Chrome app bundle exists on the host, but no Playwright browser cache, Playwright CLI, or automation driver was found.
- Local env files were inspected only for variable names. They contain provider/backend configuration names (JWT, SMTP, Google, Cloudinary) but no documented seeded Client/Professional browser test credentials. No credential value was read or used.
- `strus-frontend/.env.example` documents `VITE_API_BASE_URL=http://localhost:3000/api/v1` and a placeholder Google client ID.

### Conclusion

**No authenticated browser/E2E harness exists in this repository.** A future harness must be installed and configured in an isolated staging environment. Until then, every browser check below remains `REQUIRES INFRASTRUCTURE ACCESS`.

## 2. Tests actually executed

No automated browser test, authenticated browser session, DevTools inspection, live socket subscription, signed URL fetch, provider request, or production console capture was executed during this preparation.

Read-only discovery was executed (package manifests, configs, test filenames, planning documents, Compose status, listening ports, env variable names). Those observations establish harness availability only; they are not security test results.

## 3. Tests unverified — status matrix

Each row is a browser/runtime verification target, not a restatement of the baseline's unit-test status.

| # | Check | Browser verification status | Baseline coverage that does **not** substitute for this check |
|---|---|---|---|
| 1 | DevTools inspection | `REQUIRES INFRASTRUCTURE ACCESS` | Bundle/secret scan and source-map check only. |
| 2 | Network request/response exposure | `REQUIRES INFRASTRUCTURE ACCESS` | Backend HTTP tampering tests and source-level API review only. |
| 3 | Browser storage | `REQUIRES INFRASTRUCTURE ACCESS` | `token-manager.ts` source path; no live browser storage inspection. |
| 4 | Frontend role tampering | `REQUIRES INFRASTRUCTURE ACCESS` | `DashboardRoleToggle.tsx` and backend role-scope tests only. |
| 5 | Resource ID manipulation | `REQUIRES INFRASTRUCTURE ACCESS` | Two-account HTTP IDOR tests only. |
| 6 | Private file delivery | `REQUIRES INFRASTRUCTURE ACCESS` | `cloudinary-access.ts` unit tests and static authorization review only. |
| 7 | Expired signed URL behavior | `REQUIRES INFRASTRUCTURE ACCESS` | TTL option construction tests; no live Cloudinary URL expiry. |
| 8 | Unauthorized socket subscriptions | `REQUIRES INFRASTRUCTURE ACCESS` | Parser/validator unit tests; no live socket client. |
| 9 | Logout and session revocation | `REQUIRES INFRASTRUCTURE ACCESS` | Backend session tests and frontend single-flight source assertions only. |
| 10 | Production console output | `REQUIRES INFRASTRUCTURE ACCESS` | `logDevError` source assertions; no production browser console capture. |

Known product gaps that a browser test may observe but must not claim as fixed include browser-accessible tokens (`REQUIRES PRODUCT DECISION` in baseline) and cross-tab logout/refresh synchronization (`REQUIRES PRODUCT DECISION`).

## 4. Prerequisites before any browser test runs

1. **Harness**: add `@playwright/test` (or equivalent) to a dedicated test project, install browsers, and add a `playwright.config.ts` with `baseURL`, separate projects/storages for `client` and `professional`, trace/video capture on failure, and a test-only report directory. This document does not add those files.
2. **Isolated environment**: a disposable staging stack with its own PostgreSQL, Redis, backend, and frontend/static host. Never point `baseURL` or `API_BASE_URL` at production.
3. **Accounts** (credentials supplied by the test operator; none are in this repo):
   - `Client C`: owner of workspace `WS-E2E` and project `PRJ-E2E`.
   - `Professional P`: accepted participant or, for negative checks, a professional with no membership in `WS-E2E`. If one account cannot satisfy both roles, use a second professional fixture as in `.planning/execution-manual-e2e-plan.md`.
   - Optional outsider and pending-invitation accounts for broader negative coverage.
4. **Seed data**: workspace `WS-E2E`, project `PRJ-E2E`, agreement participants, at least two milestones, one negotiation, one private project asset, one submission attachment, one message attachment, and one workspace conversation. Record immutable UUIDs in a non-secret fixture file or environment variables.
5. **Files**: small valid PDF/PNG fixtures plus an unsupported `bad.exe` fixture. Do not upload customer or production data.
6. **Provider config**: isolated Cloudinary credentials plus `CLOUDINARY_AUTH_TOKEN_KEY` configured on the test backend. Confirm signed delivery TTL is 300 seconds (`cloudinary-access.ts`). No live provider call was made during preparation.
7. **Build mode**: serve a real production build (`npm run build` then a static host or `vite preview`) for console/DevTools checks. The Vite dev server is not valid evidence for `import.meta.env.DEV === false` behavior.
8. **CORS/socket origin**: set backend `FRONTEND_URL` to the staging frontend origin; socket tests require the browser origin to match the allowed origin.
9. **Artifacts**: store `storageState` files, traces, screenshots, and console logs access-controlled. Do not commit them; they contain bearer tokens and private project data.
10. **Cleanup**: delete only test-created rows/objects in the disposable environment; do not mutate production or unrelated tenants.

## 5. Draft Playwright-style harness

The following is a concrete draft, not installed or executed code. Adjust selectors to the rendered staging build.

```ts
// e2e/security.browser.spec.ts (proposed only)
import { test, expect, request } from '@playwright/test';
import fs from 'node:fs';

const API = process.env.E2E_API_BASE_URL!; // e.g. http://staging:3000/api/v1
const CLIENT_STATE = process.env.E2E_CLIENT_STORAGE_STATE!;
const PRO_STATE = process.env.E2E_PRO_STORAGE_STATE!;
const WS_ID = process.env.E2E_WORKSPACE_ID!;
const CONVERSATION_ID = process.env.E2E_CONVERSATION_ID!;
const FOREIGN_ASSET_ID = process.env.E2E_PRIVATE_ASSET_ID!;
const NEGOTIATION_ID = process.env.E2E_NEGOTIATION_ID!;

async function login(page, emailVar, passwordVar, statePath) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(process.env[emailVar]!);
  await page.getByLabel('Password').fill(process.env[passwordVar]!);
  await page.getByRole('button', { name: /sign in|log in/i }).click();
  await page.waitForURL(/\/dashboard/);
  await page.context().storageState({ path: statePath });
}

test.describe.configure({ mode: 'serial' });

test.use({ storageState: CLIENT_STATE });
```

Expected storage keys from `token-manager.ts`: `sessionStorage["strus_access_token"]` and `sessionStorage["strus_refresh_token"]`. Expected non-auth localStorage keys from `DashboardRoleToggle.tsx` and `index.html`: `strus_dashboard_role` and `strus_theme`.

## 6. Concrete scenarios and assertions

### 6.1 DevTools inspection

```ts
test('production DevTools surface exposes no provider secrets or source maps', async ({ page, context }) => {
  const cdp = await context.newCDPSession(page);
  const logs: string[] = [];
  cdp.on('Log.entryAdded', e => logs.push(e.entry.text));

  await page.goto('/dashboard/client');
  await page.waitForLoadState('networkidle');

  const snapshot = await cdp.send('Runtime.evaluate', {
    expression: `JSON.stringify({
      localStorage: {...localStorage},
      sessionStorage: {...sessionStorage},
      scripts: performance.getEntriesByType('resource')
        .filter(r => r.name.endsWith('.js')).map(r => r.name)
    })`,
    returnByValue: true,
  });

  const text = String(snapshot.result.value);
  expect(text).not.toMatch(/CLOUDINARY_API_SECRET|JWT_(ACCESS|REFRESH)_SECRET|SMTP_PASS|GOOGLE_CLIENT_SECRET/i);
  expect(text).not.toMatch(/\.js\.map/);
  expect(text).toContain('strus_access_token'); // known current architecture, not a pass claim
  expect(logs.join('\n')).not.toMatch(/Authorization:\s*Bearer|__cld_token__/i);
});
```

Assertions: no provider secret values, private keys, source maps, or raw Authorization headers in DevTools-visible strings. Record, do not silently accept, the presence of browser-readable access/refresh tokens as the baseline's product decision.

### 6.2 Network request/response exposure

```ts
test('API traffic exposes no credentials or cross-account payloads', async ({ page }) => {
  const requests: { url: string; headers: Record<string,string> }[] = [];
  const bodies: { url: string; status: number; body: string }[] = [];

  page.on('request', r => requests.push({ url: r.url(), headers: r.headers() }));
  page.on('response', async r => {
    try { bodies.push({ url: r.url(), status: r.status(), body: await r.text() }); }
    catch { /* opaque cross-origin response */ }
  });

  await page.goto('/dashboard/client');
  await page.goto(`/dashboard/client/projects/${process.env.E2E_PROJECT_ID}/execution`);
  await page.waitForLoadState('networkidle');

  for (const req of requests) {
    if (new URL(req.url).origin === new URL(API).origin) {
      expect(req.headers.authorization).toMatch(/^Bearer /);
      expect(req.url).not.toMatch(/access_token=|refresh_token=/i);
    } else {
      expect(req.headers.authorization).toBeUndefined();
    }
  }

  const allBodies = bodies.map(b => b.body).join('\n');
  expect(allBodies).not.toMatch(/CLOUDINARY_API_SECRET|JWT_REFRESH_SECRET|SMTP_PASS/i);
  expect(allBodies).not.toContain(process.env.E2E_PRO_REFRESH_TOKEN!);
});
```

Add negative calls with the Professional token against Client-owned resources and assert `403`/`404` with no resource payload, URL, or ID in the body. Signed Cloudinary URLs are allowed to carry `__cld_token__` only when the destination host is the configured Cloudinary host.

### 6.3 Browser storage

```ts
test('only intended keys are stored and logout clears auth storage', async ({ page }) => {
  await page.goto('/dashboard/client');
  await page.waitForLoadState('networkidle');

  const keys = await page.evaluate(() => ({
    local: Object.keys(localStorage).sort(),
    session: Object.keys(sessionStorage).sort(),
    cookie: document.cookie,
  }));

  expect(keys.local).toEqual(['strus_dashboard_role', 'strus_theme']);
  expect(keys.session).toEqual(['strus_access_token', 'strus_refresh_token']);
  expect(keys.cookie).not.toMatch(/access_token|refresh_token|jwt/i);

  await page.getByRole('button', { name: /account|profile/i }).click();
  await page.getByRole('menuitem', { name: /log ?out|sign out/i }).click();
  await page.waitForURL(/\/login/);

  expect(await page.evaluate(() => ({
    local: Object.keys(localStorage).sort(),
    session: Object.keys(sessionStorage).sort(),
  }))).toEqual({ local: ['strus_dashboard_role', 'strus_theme'], session: [] });
});
```

Assertions: no auth tokens in `localStorage`, cookie jar, IndexedDB, or service-worker cache; only the two known sessionStorage auth keys while logged in; all auth storage cleared on logout. Browser-readable tokens remain a known architecture/product decision.

### 6.4 Frontend role tampering

```ts
test('local role tampering cannot obtain professional data with a client token', async ({ page, request }) => {
  await page.goto('/dashboard/client');
  await page.evaluate(() => localStorage.setItem('strus_dashboard_role', 'professional'));
  await page.goto('/dashboard/professional');
  await page.waitForLoadState('networkidle');

  const professionalOverview = await request.get(`${API}/dashboard/professional/overview`);
  expect([401, 403, 404]).toContain(professionalOverview.status());
  expect(await professionalOverview.text()).not.toMatch(/private professional milestone|submission/i);

  // Unsigned JWT claim tampering must be rejected by backend signature verification.
  const raw = await page.evaluate(() => sessionStorage.getItem('strus_access_token')!);
  const [, payload, sig] = raw.split('.');
  const forgedPayload = Buffer.from(
    JSON.stringify({ ...JSON.parse(atob(payload)), role: 'PROFESSIONAL' })
  ).toString('base64url');
  await page.evaluate(t => sessionStorage.setItem('strus_access_token', t),
    `${raw.split('.')[0]}.${forgedPayload}.${sig}`);
  await page.reload();

  const probe = await request.get(`${API}/auth/me`);
  expect([401, 403]).toContain(probe.status());
});
```

Assertions: path/state-driven role switching may change the rendered shell, but backend-scoped endpoints must not return Professional-owned data to the Client account; re-signed-client-role forging must fail. Restore the original storage state after the test.

### 6.5 Resource ID manipulation

```ts
test('cross-account resource IDs do not leak cached or authorized data', async ({ browser }) => {
  const client = await browser.newContext({ storageState: CLIENT_STATE });
  const pro = await browser.newContext({ storageState: PRO_STATE });
  const clientPage = await client.newPage();
  const proPage = await pro.newPage();

  // Warm cache as the authorized owner.
  await clientPage.goto(`/dashboard/client/workspaces/${WS_ID}`);
  await clientPage.waitForLoadState('networkidle');

  for (const url of [
    `/dashboard/client/workspaces/${WS_ID}`,
    `/dashboard/professional/projects/${process.env.E2E_PROJECT_ID}/negotiation/${NEGOTIATION_ID}`,
    `/dashboard/professional/projects/${process.env.E2E_PROJECT_ID}/assets/${FOREIGN_ASSET_ID}`,
  ]) {
    const response = await proPage.request.get(`${API}${url.replace('/dashboard/client', '').replace('/dashboard/professional', '')}`);
    expect([403, 404]).toContain(response.status());
    expect(await response.text()).not.toContain(WS_ID);
  }

  const spoof = await proPage.request.get(`${API}/workspaces/${WS_ID}`, {
    headers: { 'x-user-id': process.env.E2E_CLIENT_USER_ID! },
  });
  expect([403, 404]).toContain(spoof.status());
});
```

Assertions: authorized owner receives data; Professional receives `403`/`404` for the same IDs even after cache warming; identity-style headers do not widen scope; no cross-account ID, filename, signed URL, or body fragment appears in the denial response or UI.

### 6.6 Private file delivery

```ts
test('private asset links are authorized, signed, and carry no permanent public URL', async ({ page, request }) => {
  await page.goto(`/dashboard/client/workspaces/${WS_ID}/projects/${process.env.E2E_PROJECT_ID}/execution`);
  await page.getByRole('button', { name: /assets/i }).click();

  const href = await page.getByRole('link', { name: /valid\.pdf/i }).getAttribute('href');
  expect(href).toMatch(/^https:\/\//);
  expect(href).toMatch(/__cld_token__|auth_token/);
  expect(href).not.toMatch(/|^http:\/\//);
  expect(href).not.toMatch(/user:password@/);

  const response = await request.get(`${API}/assets/${FOREIGN_ASSET_ID}/url`);
  expect([403, 404]).toContain(response.status());

  const body = await page.content();
  expect(body).not.toMatch(/res\.cloudinary\.com\/[^"']+\/upload\/v\d+\/[^?'"]+\.pdf(?![^"'?]*__cld_token__)/);
});
```

Assertions: links are HTTPS, backend-issued, time-limited, and have `referrerPolicy="no-referrer"` where rendered; no permanent Cloudinary public ID/URL is exposed in DOM or API payloads; Professional or non-party account cannot obtain a delivery URL; soft-deleted assets stop issuing app URLs. Live provider credentials are required.

### 6.7 Expired signed URL behavior

```ts
test('signed attachment URL stops working after its TTL', async ({ page, request }) => {
  await page.goto(`/dashboard/professional/projects/${process.env.E2E_PROJECT_ID}/execution`);
  const url = await page.getByRole('link', { name: /attachment\.pdf/i }).getAttribute('href');
  expect(url).toContain('__cld_token__');

  const match = url!.match(/__cld_token__=.*?exp=(-?\d+)/i);
  expect(match).not.toBeNull();
  const expiresAt = Number(match![1]) * 1000;
  expect(expiresAt - Date.now()).toBeLessThanOrEqual(300_000);

  expect((await request.get(url!)).status()).toBe(200);
  await page.waitForTimeout(Math.max(0, expiresAt - Date.now()) + 5_000);
  expect([401, 403, 404]).toContain((await request.get(url!)).status());
});
```

Assertions: freshly issued URL succeeds for an authorized user, expiry is at most 300 seconds out, and a fetch after expiry fails. A shorter TTL in an isolated test backend can avoid a five-minute wait if the harness operator configures it; no application change is proposed here.

### 6.8 Unauthorized socket subscriptions

```ts
test('professional cannot subscribe to client workspace or conversation rooms', async ({ browser }) => {
  const proContext = await browser.newContext({ storageState: PRO_STATE });
  const proPage = await proContext.newPage();
  await proPage.goto('/dashboard/professional');

  const events: unknown[] = [];
  await proPage.evaluate(({ apiBase, conversationId }) => {
    // Use the app's socket.io-client dependency from the harness bundle.
    // Pseudocode: connect with the current session token, listen for messages.
    (window as any).__e2eSocket = io(apiBase, {
      auth: { token: sessionStorage.getItem('strus_access_token') },
    });
    (window as any).__e2eSocket.on('communication:message:sent', (e) =>
      (window as any).__e2eEvents.push(e));
    (window as any).__e2eSocket.emit('communication:conversation:joined', conversationId);
  }, { apiBase: new URL(API).origin, conversationId: CONVERSATION_ID });

  const clientContext = await browser.newContext({ storageState: CLIENT_STATE });
  const clientPage = await clientContext.newPage();
  await clientPage.goto('/dashboard/client');
  await clientPage.getByRole('button', { name: /send message/i }).click();

  await proPage.waitForTimeout(2_000);
  expect(await proPage.evaluate(() => (window as any).__e2eEvents ?? [])).toEqual([]);

  // Positive control: Professional joins an own conversation and receives its event.
  await proPage.evaluate(id =>
    (window as any).__e2eSocket.emit('communication:conversation:joined', id),
    process.env.E2E_PRO_CONVERSATION_ID);
  // Emit an own-conversation message and assert its event is received.
});
```

Assertions: no acknowledgement/data for foreign `workspace:<uuid>` or `conversation:<uuid>` rooms; malformed room strings are rejected; the foreign client's emitted event never reaches Professional; an own-room positive control succeeds. Also assert session revocation disconnects an open socket (see 6.9).

### 6.9 Logout and session revocation

```ts
test('logout revokes only its session and blocks token replay', async ({ browser }) => {
  const a = await browser.newContext({ storageState: CLIENT_STATE });
  const b = await browser.newContext({ storageState: CLIENT_STATE });
  const pageA = await a.newPage();
  const pageB = await b.newPage();

  await pageA.goto('/dashboard/client');
  await pageB.goto('/dashboard/client');
  const refreshToken = await pageA.evaluate(() =>
    sessionStorage.getItem('strus_refresh_token')!);

  await pageA.getByRole('button', { name: /account|profile/i }).click();
  await pageA.getByRole('menuitem', { name: /log ?out|sign out/i }).click();
  await pageA.waitForURL(/\/login/);

  expect((await pageA.request.get(`${API}/auth/me`)).status()).toBe(401);
  const replay = await a.request.post(`${API}/auth/refresh-token`, {
    data: { refreshToken },
  });
  expect([401, 403]).toContain(replay.status());
  expect((await pageB.request.get(`${API}/auth/me`)).status()).toBe(200);

  // From Settings -> Sessions, revoke the second session and assert socket disconnect.
  await pageB.goto('/dashboard/client/settings');
  await pageB.getByRole('button', { name: /log out other sessions|revoke/i }).click();
  expect(await pageB.evaluate(() =>
    sessionStorage.getItem('strus_access_token'))).toBeNull();
});
```

Assertions: local auth state is cleared, old access/refresh tokens are rejected, an unrelated session remains valid until explicitly revoked, and a revoked session's socket is disconnected. Cross-tab logout propagation is a known product decision; document observed behavior instead of claiming it is fixed.

### 6.10 Production console output

```ts
test('authenticated production flows emit no sensitive console output', async ({ page }) => {
  const messages: string[] = [];
  page.on('console', m => messages.push(`${m.type()}: ${m.text()}`));
  page.on('pageerror', e => messages.push(`pageerror: ${e.message}`));

  await page.goto('/dashboard/client');
  await page.route('**/api/v1/auth/me', route =>
    route.fulfill({ status: 401, body: JSON.stringify({ code: 'INVALID_TOKEN' }) }));
  await page.reload();
  await page.route('**/api/v1/workspaces', route =>
    route.fulfill({ status: 500, body: JSON.stringify({ code: 'INTERNAL_SERVER_ERROR' }) }));
  await page.goto('/dashboard/client');

  const output = messages.join('\n');
  expect(output).not.toMatch(/Authorization:\s*Bearer|__cld_token__|refresh_token/i);
  expect(output).not.toMatch(/AxiosError|at\s+\S+\s+\(.*:\d+:\d+\)/i);
});
```

Assertions: production build has `import.meta.env.DEV === false`; token-bearing Axios errors, raw headers, signed URLs, and stack traces do not appear in console output during normal, 401, 429, and 500 paths. Development builds may log and are not valid for this check.

## 7. Required evidence when the harness becomes available

For each executed scenario, record:

- account/role and session ID (redacted),
- timestamp and staging base URL,
- request path/method/status and response code (no token values),
- assertion result and screenshot/trace path,
- provider/backend build identifiers,
- cleanup confirmation.

Do not paste bearer tokens, refresh tokens, Cloudinary auth tokens, or provider secrets into reports or issue attachments. Until this evidence exists, the browser checks remain `REQUIRES INFRASTRUCTURE ACCESS`.
