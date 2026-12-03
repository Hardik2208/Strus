# Browser-accessible JWT vs HttpOnly cookie authentication analysis

Date: 2026-11-29
Scope: read-only review of the existing Strus browser authentication path. No authentication code, configuration, commit, or deployment was changed. No authenticated browser/E2E run was performed.

Baseline: `.planning/remediation/SECURITY_REPORT.md:110-111` marks both the browser-accessible JWT question and cross-tab logout/refresh synchronization as `REQUIRES PRODUCT DECISION`. This document is the decision-register input for those rows.

Status vocabulary used below is limited to the baseline vocabulary: `FIXED AND VERIFIED`, `FIXED BUT NOT RUNTIME VERIFIED`, `NOT FIXED`, `REQUIRES PRODUCT DECISION`, `REQUIRES INFRASTRUCTURE ACCESS`.

## 1. Executive summary

- **Current state:** Access and refresh JWTs are returned in JSON and persisted in `sessionStorage`; every API request attaches the access token as `Authorization: Bearer`. The refresh token is also read from `sessionStorage`, sent in a JSON body, and replaced with a rotated token in the JSON response. This is confirmed by `strus-frontend/src/lib/auth/token-manager.ts:1-12`, `strus-frontend/src/lib/api/api-client.ts:93-99,189-231`, `strus-backend/src/modules/auth/controllers/auth.controller.ts:140-163`, and `docs/API/authentication.md:108-129,565-605`.
- **Security posture:** Backend refresh rotation, replay revocation, active-session checks, and socket session checks are already meaningful controls (`strus-backend/src/modules/auth/services/refresh-token.service.ts:31-142`, `strus-backend/src/modules/auth/middleware/auth.middleware.ts:68-204`, `strus-backend/src/core/socket/socket-auth.ts:42-105`). They do **not** prevent XSS from reading the tokens because the tokens are deliberately browser-accessible.
- **CSRF today:** Bearer tokens are not ambient credentials; a cross-site page cannot make the browser attach them. CORS is configured with `credentials: true` but no authentication cookie is set or read (`strus-backend/src/core/plugins/cors.ts:4-7`, `strus-backend/src/app.ts:34-56`). Moving tokens to cookies changes this threat model and makes CSRF defense mandatory.
- **Cross-tab today:** `sessionStorage` is per-tab. Single-flight refresh is an in-memory variable in one JS realm, so it does not coordinate tabs. There is no `BroadcastChannel` or `storage` event wiring for token/logout propagation. Backend revocation is immediate for the next authorized HTTP/socket request, but other tabs keep stale UI state until a 401/connect error occurs (`strus-frontend/src/lib/api/api-client.ts:24-51,87-91,162-168`, `strus-frontend/src/features/auth/hooks/useTokenRefresh.ts:45-49,51-108`).
- **Decision status:** `REQUIRES PRODUCT DECISION`. The owner must choose the target credential model, deployment topology, and acceptable XSS/CSRF trade-off before implementation.
- **Recommendation:** Adopt a phased **hybrid** target: refresh token in an `HttpOnly; Secure; SameSite=Lax` cookie, short-lived access token kept in JS memory only (not `sessionStorage`), explicit CSRF protection on state-changing requests, and a cross-tab logout/refresh channel. Move the access token into an HttpOnly cookie only if the owner requires no JS-visible credential or automatic cross-tab authentication and accepts the larger CSRF/cross-origin surface. Keep the existing rotation/replay-revocation controls in either option.

## 2. Current evidence

### 2.1 Token issuance, format, and lifetime

| Evidence | Location |
|---|---|
| Access/refresh tokens are signed with separate secrets; refresh tokens get a random `jti`; TTLs come from env. | `strus-backend/src/modules/auth/utils/jwt.util.ts:21-54`; `strus-backend/src/core/config/env.ts:20-27` |
| JWT payload carries `userId`, `sessionId`, `deviceId`; issuer/audience are intentionally absent to avoid invalidating existing 30-day sessions. | `strus-backend/src/modules/auth/types/jwt-payload.ts:1-12`; `strus-backend/src/modules/auth/utils/jwt-verify-options.ts:3-10` |
| Local TTLs are 15m access / 30d refresh; schema validates duration strings and both secrets. | `strus-backend/.env:JWT_ACCESS_EXPIRES_IN=15m`, `JWT_REFRESH_EXPIRES_IN=30d`; `strus-backend/src/core/config/schema.ts:94-118`; `docs/API/authentication.md:124-129` |
| `SessionService.create` issues both tokens, stores only a SHA-256 refresh hash with a 30d expiry, and returns both tokens in the response object. | `strus-backend/src/modules/auth/services/session.service.ts:23-142`; `strus-backend/src/modules/auth/utils/token.util.ts:3-11` |
| Login, email verification, and Google login all funnel into that token-returning session creation path. | `strus-backend/src/modules/auth/services/login.service.ts:74-94`; `strus-backend/src/modules/auth/controllers/auth.controller.ts:83-105,169-189`; `strus-backend/src/modules/auth/oauth/google.routes.ts:10-14` |

### 2.2 Transport and middleware

| Evidence | Location |
|---|---|
| Protected APIs require `Authorization: Bearer <access_token>`; docs show refresh token in the JSON body and both tokens in JSON responses. | `docs/API/authentication.md:108-114,565-605` |
| `authenticate()` rejects requests without a Bearer header, verifies the access JWT, requires an active DB session, checks user status, updates `lastActivityAt`, then applies the mutation rate limit. | `strus-backend/src/modules/auth/middleware/auth.middleware.ts:68-204` |
| Socket.IO authentication uses `socket.handshake.auth.token`, verifies the same access JWT, and rechecks the active session/user. | `strus-backend/src/core/socket/socket-auth.ts:42-105` |
| Refresh and public logout parse a JSON body containing `refreshToken`; refresh response returns a new access/refresh pair. | `strus-backend/src/modules/auth/controllers/auth.controller.ts:52-76,140-163`; `strus-backend/src/modules/auth/validators/refresh-token.schema.ts:3-7` |
| Routes: `login`, `refresh-token`, `logout` are public/limiter-protected; `me`, `sessions`, `password`, `logout-all` use `authenticate`. | `strus-backend/src/modules/auth/routes/auth.routes.ts:49-115` |

### 2.3 Rotation, replay, and revocation already present

| Evidence | Location |
|---|---|
| Refresh verifies the JWT, hashes it, and finds only an ACTIVE unexpired session by hash. | `strus-backend/src/modules/auth/services/refresh-token.service.ts:31-46`; `strus-backend/src/modules/auth/repositories/session.repository.ts:25-37` |
| A valid-but-stale refresh token (same session/device/user, different hash) causes an conditional replay revoke of that session. | `strus-backend/src/modules/auth/services/refresh-token.service.ts:48-72`; `strus-backend/src/modules/auth/repositories/session.repository.ts:124-167` |
| Rotation uses `updateMany` with the expected old hash and fails closed when the conditional update affects zero rows. | `strus-backend/src/modules/auth/services/refresh-token.service.ts:124-142`; `strus-backend/src/modules/auth/repositories/session.repository.ts:78-104` |
| Logout verifies the refresh token hash, revokes that session, and disconnects its sockets. | `strus-backend/src/modules/auth/services/logout.service.ts:11-65` |
| `logout-all`, revoke-one, and revoke-others update session status to REVOKED and disconnect sockets. | `strus-backend/src/modules/auth/services/logout.service.ts:71-82`; `strus-backend/src/modules/auth/services/session.service.ts:196-228`; `strus-backend/src/modules/auth/repositories/session.repository.ts:211-288` |
| Active-session rechecking means revocation affects the next HTTP request and the next socket authorization check, even if the client still holds a valid access JWT. | `strus-backend/src/modules/auth/middleware/auth.middleware.ts:126-140`; `strus-backend/src/core/socket/socket-auth.ts:61-76` |
| Existing regression tests cover duration parsing, refresh-token cryptographic uniqueness, and Bearer token error mapping; no browser cross-tab or cookie test exists. | `strus-backend/tests/auth-token-regressions.test.ts:64-142`; `strus-frontend/tests/hardening-frontend.test.ts:35-49` |

### 2.4 Frontend storage and refresh behavior

| Evidence | Location |
|---|---|
| Both tokens are read/written with `sessionStorage` under `strus_access_token` / `strus_refresh_token`. | `strus-frontend/src/lib/auth/token-manager.ts:1-12` |
| Login, email verification, and Google login write both tokens from the JSON response. | `strus-frontend/src/features/auth/services/auth.service.ts:17-25,31-39,41-49` |
| Request interceptor adds `Authorization: Bearer` from `sessionStorage`. | `strus-frontend/src/lib/api/api-client.ts:93-99` |
| Refresh is one in-memory single-flight promise shared by the 401 interceptor and the proactive hook; it posts `{ refreshToken }` with bare `axios` and writes the rotated pair back to `sessionStorage`. | `strus-frontend/src/lib/api/api-client.ts:24-51,184-231`; `strus-frontend/src/features/auth/hooks/useTokenRefresh.ts:69-73` |
| Proactive refresh estimates expiry by decoding the JWT payload in JS and schedules a per-tab timer. | `strus-frontend/src/features/auth/hooks/useTokenRefresh.ts:13-43,51-108` |
| Logout sends the refresh token in the body, then clears store, socket, tokens, and query cache in that tab only. | `strus-frontend/src/features/auth/services/auth.service.ts:66-87` |
| In-memory Zustand state also holds `accessToken`, but `tokenManager` remains the durable source for interceptors and sockets. | `strus-frontend/src/features/auth/store/auth.store.ts:4-44` |
| Socket manager reads the access token from `sessionStorage` for handshake auth. | `strus-frontend/src/core/realtime/socket-manager.ts:16-50` |
| No `BroadcastChannel`, `storage` event, `withCredentials`, or `credentials: "include"` usage was found in frontend source; other localStorage uses are device ID, theme, and dashboard role, not auth credentials. | Static search of `strus-frontend/src`; `strus-frontend/src/lib/device/device-info.ts:14-17` |

### 2.5 Cookies, CSRF, SameSite, Secure, and CORS configuration

| Evidence | Location |
|---|---|
| CORS allows exactly `env.FRONTEND_URL` and sets `credentials: true`; it is mounted before JSON parsing and all API routes. | `strus-backend/src/core/plugins/cors.ts:1-7`; `strus-backend/src/app.ts:36-44,57-72` |
| `COOKIE_SECRET` is required and `FRONTEND_URL` is validated as http(s), but local values are HTTP-only (`http://localhost:5173`, API `http://localhost:3000`). | `strus-backend/src/core/config/schema.ts:151-153`; `strus-backend/.env`; `strus-frontend/src/lib/config/env.ts:1-4`; `strus-frontend/.env` |
| `cookie-parser` is a dependency (including types) but is not mounted in the app, and no source path sets `Set-Cookie`, reads `req.cookies`, or implements CSRF. `COOKIE_SECRET` is therefore unused by the current auth path. | `strus-backend/package.json:34,63`; `strus-backend/src/app.ts:34-56`; static search of backend/frontend source |
| `apiClient` has no `withCredentials`, and the refresh call uses bare `axios.post` with no credential option. | `strus-frontend/src/lib/api/api-client.ts:17-22,208-211` |
| Helmet is default-only on the API; static frontend host CSP, TLS trust, and proxy behavior remain infra-owned. | `strus-backend/src/core/plugins/helmet.ts:1-3`; `.planning/remediation/SECURITY_REPORT.md:105,120,123` |
| Baseline static scan found no dangerous HTML sinks in frontend source, but Google Identity Services is loaded as an external async script and no authenticated browser harness was used. | `.planning/remediation/SECURITY_REPORT.md:79,100,123`; `strus-frontend/index.html:20-24` |

## 3. Risk comparison

| Topic | Current architecture | HttpOnly cookie model | Residual risk / required control |
|---|---|---|---|
| **XSS token theft** | Both tokens are readable by any same-origin JS, including injected script and any compromised third-party script. `sessionStorage` survives reloads and is exfiltratable. A stolen 30d refresh token permits session takeover until replay revocation fires. | `HttpOnly` blocks `document.cookie` reads and removes direct refresh-token exfiltration. | HttpOnly does **not** stop XSS from calling APIs with the ambient cookie while the page is live. If the access token remains in JS memory it can still be exfiltrated during that page lifetime. Keep CSP/XSS prevention, minimize third-party script trust, and do not re-emit refresh tokens in JSON for browsers. |
| **CSRF** | Low CSRF exposure for authenticated APIs: tokens are not auto-attached. Cross-origin JS also cannot read responses without CORS allowance. | Cookies are attached automatically, so cross-site state-changing requests become material. `credentials: true` in CORS is not a CSRF defense. | Require `SameSite` plus CSRF defense for POST/PUT/PATCH/DELETE (double-submit token, `Origin`/`Sec-Fetch-Site` validation, or both). Include `/auth/refresh-token`, `/auth/logout`, `/auth/logout-all`, `/auth/password`, and session revoke routes. |
| **SameSite** | Not applicable; no auth cookie. | `Lax` is the practical default for same-site subdomains and blocks cross-site POST; `Strict` may break top-level OAuth/email return links; `None` requires `Secure` and full CSRF protection. | Owner must decide frontend/API topology (same site vs cross site) and whether OAuth redirects require top-level GET cookie send. Do not silently choose `None`. |
| **Secure cookies** | Not applicable. Local stack is plain HTTP. | Production cookies need `Secure`; local HTTP needs env-gated relaxation or HTTPS dev. Proxy/TLS trust must be correct for `Secure` and `SameSite` to be meaningful. | Verification of production TLS/proxy headers is `REQUIRES INFRASTRUCTURE ACCESS` per baseline `.planning/remediation/SECURITY_REPORT.md:120,123`. Never ship a production `Secure=false` override. |
| **CORS** | Single explicit origin, `credentials: true`, no wildcard. Suitable for one browser origin; static-only verification. | Browser client must opt in (`withCredentials`/`credentials: "include"`), and CSRF preflight headers must be allowed. Multi-origin web/mobile clients need an explicit allowlist or a Bearer compatibility path. | CORS controls reading responses, not cookie sending. Keep an explicit origin list, avoid wildcard with credentials, and verify the real production origin set. Static CORS verification only today (`.planning/remediation/SECURITY_REPORT.md:105`). |
| **Refresh rotation / replay** | Strong: random `jti`, hashed storage, active-session lookup, conditional rotate, replay revokes session, socket disconnect. | Preserve unchanged; add `Set-Cookie` for the rotated refresh token and remove the refresh token from JSON for browser clients. | Cross-tab stale-cookie races can still occur: tab B may rotate while tab A sends an older cookie, which can trigger replay revocation. Add cookie-version retry semantics or cross-tab refresh coordination rather than relying only on per-tab single-flight. |
| **Revocation** | `authenticate()` and socket auth recheck DB session status, so revocation is effective on next request; sockets are actively disconnected. | Same backend revocation can remain. Clear the cookie on logout/logout-all/revoke-current, and treat a revoked cookie as a 401. | A stale in-memory access token in another tab still gives a misleading authenticated UI until 401; add cross-tab logout/refresh events and reload/auth-state reset. |
| **Cross-tab behavior** | Tokens are per-tab in `sessionStorage`; single-flight is per JS realm; each tab schedules its own refresh; logout in one tab does not clear the others' UI. | A cookie is shared across tabs, so rotation/logout state is common. This improves consistency but loses per-tab credential isolation: a compromise in one tab can use the shared cookie from any tab. | Add `BroadcastChannel`/`storage` events for logout, refresh-failure, and new-token notifications. Decide whether all tabs should re-fetch `/auth/me` after rotation. |
| **Frontend/backend compatibility** | One coherent contract: JSON tokens, Bearer header, JSON refresh body, socket handshake token; documented and used throughout services. | Middleware can accept cookies with modest change, but every token-producing response, `apiClient`, `authService`, `socketManager`, Google login, docs, and tests must be updated. Non-browser clients need a deliberate Bearer path. | `strus-backend/src/modules/auth/utils/jwt-verify-options.ts:3-7` records a prior compatibility decision not to invalidate 30-day sessions; cookie migration is a similar compatibility decision and should be dual-read/dual-write during transition if existing sessions matter. |

## 4. Decision register input

| # | Required owner decision | Current evidence | Risks if unchanged or chosen poorly | Recommended choice | Implementation effort (rough) | Decision status |
|---|---|---|---|---|---|---|
| 1 | Target credential model: continue browser-accessible tokens, hybrid cookie refresh + in-memory access, or full HttpOnly cookie for both tokens. | `token-manager.ts:1-12`; `api-client.ts:93-99,189-231`; `SECURITY_REPORT.md:110` | 30d refresh token remains readable by XSS; full cookie shift introduces CSRF and cross-origin complexity. | **Hybrid**: HttpOnly refresh cookie + in-memory access token. Full cookie access token only as a later phase if product requires it. | Hybrid: medium, ~5-10 dev-days plus tests. Full cookie: ~8-15 dev-days plus infra. In-place hardening only: ~1-3 dev-days, does not remove theft. | `REQUIRES PRODUCT DECISION` |
| 2 | Deployment topology and `SameSite` policy: same-site subdomains (`Lax`), strict same-site (`Strict`), or genuinely cross-site (`None`). | `cors.ts:4-7`; `schema.ts:153`; local HTTP env values | `None` without `Secure`/CSRF is unsafe; `Strict` can break OAuth/email top-level returns; wrong assumption breaks login in production. | `Lax` for same-site frontend/API; require explicit approval and CSRF + `Secure` for `None`. | Included in #1; topology decision itself is config/infra, not code. | `REQUIRES PRODUCT DECISION` |
| 3 | CSRF strategy for all mutating routes and refresh/logout endpoints. | No CSRF middleware or cookie use found; `credentials: true` only in CORS | Cookie model without CSRF allows cross-site state changes and session logout/refresh abuse. | Double-submit CSRF token plus `Origin`/`Sec-Fetch-Site` checks; apply through one middleware, not per-controller. | ~1-3 dev-days inside #1; must cover all POST/PUT/PATCH/DELETE. | `REQUIRES PRODUCT DECISION` |
| 4 | Whether existing 30d refresh sessions must survive migration and whether non-browser Bearer clients are supported. | `jwt-verify-options.ts:3-10`; docs Bearer contract at `docs/API/authentication.md:108-114` | Forcing all clients to cookies breaks API consumers; keeping JSON refresh token in browser responses negates HttpOnly benefit. | Dual-read middleware during transition; stop emitting refresh token in browser JSON responses; keep Bearer only for explicit non-browser clients. | ~1-2 dev-days for dual-read/compatibility shim. | `REQUIRES PRODUCT DECISION` |
| 5 | Cross-tab semantics: shared logout, rotation propagation, stale-tab recovery, and whether cookie sharing is acceptable. | `api-client.ts:24-51,162-168`; `useTokenRefresh.ts:45-108`; no cross-tab channel found | Current tabs can diverge; cookie model shares risk across tabs but improves server-state consistency. | `BroadcastChannel` (or storage events) for logout/refresh/new-token; 401 retry path; per-tab in-memory access token refresh. | ~1-2 dev-days. | `REQUIRES PRODUCT DECISION` |
| 6 | Production TLS, proxy cookie forwarding, static-host CSP, and authenticated browser verification. | `.planning/remediation/SECURITY_REPORT.md:105,120,123`; `index.html:20-24` | `Secure`/SameSite/CSRF behavior cannot be proven from local HTTP+static review; third-party script trust remains. | Block production rollout until runtime browser/infra verification passes. | Verification only; no local code estimate. | `REQUIRES INFRASTRUCTURE ACCESS` |

## 5. Recommended implementation path (no code changed in this review)

1. **Owner gate:** decide rows 1-5 in section 4. Record the accepted SameSite value, whether access tokens may live in JS memory, and the non-browser client policy.
2. **Backend transport change:** add cookie parsing and an auth resolver that accepts either `Authorization: Bearer` or the refresh/access cookie during a transition window. Keep the existing JWT verification, active-session check, user-status check, and rate limiter (`auth.middleware.ts:68-204`). Set `Set-Cookie` on login/verify/Google/refresh with `HttpOnly`, `Secure` (production), `SameSite=<owner decision>`, explicit `Path`, `Max-Age`/`Expires`, and no `Domain` unless cross-subdomain is required.
3. **Cookie rotation/revocation:** continue conditional rotation and replay revoke (`refresh-token.service.ts:48-142`). Clear/expire cookies on logout and logout-all. Add a stale-cookie retry path so a tab with an old cookie does not force a legitimate session revoke.
4. **CSRF layer:** one middleware validating an explicit CSRF header/cookie pair and request origin for mutating methods. Do not rely on CORS alone. Keep Bearer requests exempt only if they are explicitly non-browser and cannot be reached by a browser with ambient cookies.
5. **Frontend change:** replace `tokenManager`'s `sessionStorage` with an in-memory access-token holder; set `withCredentials: true` on `apiClient` and `credentials: "include"` on the refresh call; remove refresh token from JSON handling; add the CSRF header; update `socketManager` to rely on cookie-authenticated handshake or an explicitly issued short-lived socket ticket; remove token-bearing console/error paths that were already narrowed in `.planning/remediation/SECURITY_REPORT.md:100`.
6. **Cross-tab sync:** broadcast logout, refresh success, and refresh failure; on broadcast, clear local auth state, disconnect socket, and re-fetch `/auth/me` as appropriate. Do not assume the current single-flight variable coordinates tabs.
7. **Docs/tests:** update `docs/API/authentication.md:108-114,565-605` and any API client examples; add backend and frontend tests listed below. Preserve the existing Bearer contract only for the owner-approved non-browser path.

## 6. Verification requirements

Required before any claim that the cookie model is safe or complete:

- **Backend unit/integration:**
  - Assert `Set-Cookie` flags: `HttpOnly`, `Secure` in production config, intended `SameSite`, `Path`, `Max-Age`, and no refresh token in JSON browser responses.
  - Assert rotation still uses the expected-old-hash conditional update and that stale-token replay revokes exactly one active session.
  - Assert logout, logout-all, revoke-one, and revoke-others both revoke DB sessions and expire/clear the browser cookie.
  - Assert CSRF rejection for cross-site or missing/invalid CSRF token on POST/PUT/PATCH/DELETE, including `/auth/refresh-token`, `/auth/logout`, and `/auth/sessions/*`, and CSRF acceptance for same-site browser requests with a valid token.
  - Assert CORS preflight/actual responses allow the configured origin with credentials, never wildcard-with-credentials, and that the mutation rate limiter still applies after cookie auth.
  - Assert socket handshake authentication works with the cookie model and still rechecks active session/user.
- **Frontend tests:**
  - Assert no access/refresh token is written to `sessionStorage` or `localStorage` after login, refresh, or reload.
  - Assert request interceptor sends credentials and CSRF header, and that 401/refresh failure clears auth state.
  - Assert proactive and reactive refresh still share one request within a tab and that a second tab receives the rotation/logout broadcast.
  - Extend the current static single-flight test (`strus-frontend/tests/hardening-frontend.test.ts:35-49`) with executable browser-level tests; static string assertions are insufficient for cookie semantics.
- **Authenticated browser/E2E and infra:** `REQUIRES INFRASTRUCTURE ACCESS` per `.planning/remediation/SECURITY_REPORT.md:123`. Verify real TLS, secure-cookie forwarding through the proxy, static-host CSP, Google OAuth redirect behavior under the chosen SameSite value, two-tab login/refresh/logout, and an XSS simulation proving the script cannot read the refresh cookie. Even a passing XSS simulation must not be presented as proof that XSS is impossible.
- **Production origin set and proxy trust:** `REQUIRES INFRASTRUCTURE ACCESS` per `.planning/remediation/SECURITY_REPORT.md:105,120`. Confirm the exact CORS origin(s), `X-Forwarded-Proto`/TLS termination, and cookie domain/path before rollout.

## 7. Conclusion

The current design is coherent and backend revocation is stronger than a naive stateless-JWT setup, but its browser storage makes XSS token theft a real and unbounded-by-code-exfiltration risk. HttpOnly cookies trade that for CSRF, SameSite/topology, and cross-tab complexities that this codebase does not yet handle. The recommended hybrid target reduces the long-lived credential exposure while preserving existing rotation/revocation and limiting new CSRF surface. The choice is not implementable as a safe drop-in: it requires an owner decision and verified TLS/CORS/browser behavior, so the baseline rows remain `REQUIRES PRODUCT DECISION` and `REQUIRES INFRASTRUCTURE ACCESS` until those gates are passed.
