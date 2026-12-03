# Strus Admin

Independent platform-administration frontend for Strus. It is a sibling
application to `strus-frontend` and talks only to the existing
`strus-backend` HTTP API.

## Scope (Phase 2B)

Delivered:

- A separately installable, runnable, testable and buildable React
  application.
- Sign-in with the existing Strus account and session endpoints.
- Backend-verified platform administrator access via
  `GET /api/v1/admin/me`.
- Protected routing, session-expiry handling, access-denied handling and
  safe retry for transient authorization errors.
- Role-aware console shell with sidebar, header, profile menu and sign-out.
- A dashboard that displays only real fields returned by the backend.
- Explicit "coming in a future phase" placeholders for Users, Disputes,
  Administrators and Audit Logs.

Not delivered (deliberately):

- User listing, restrictions or approvals.
- Dispute administration or negotiation.
- Administrator provisioning.
- Audit-log viewer.
- Analytics or fabricated dashboard statistics.
- Any second credential system or admin password.

The placeholder sections have no API calls and show no sample records.

## Requirements

- Node.js 22+
- npm 10+
- A running Strus backend, configured to allow the admin origin.

## Setup

```bash
cd strus-admin
cp .env.example .env
npm install
npm run dev
```

The dev server listens on `http://localhost:5174` by default. The user
application continues to use `http://localhost:5173`.

## Environment

Every `VITE_*` value is embedded in the browser bundle. Never put secrets
or credentials in these variables.

| Variable | Purpose | Default |
| --- | --- | --- |
| `VITE_API_BASE_URL` | Shared Strus API base URL | `http://localhost:3000/api/v1` |
| `VITE_USER_APP_URL` | "Return to Strus" link target | `http://localhost:5173` |

For local CORS, set `ADMIN_FRONTEND_URL=http://localhost:5174` in
`strus-backend/.env`. In production, set it to the deployed admin origin
(no trailing path), and keep `FRONTEND_URL` pointing at the user app.
The backend CORS allowlist is the only place the admin origin needs to be
registered; no additional admin API or credential configuration is required.

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Vite dev server on port 5174 |
| `npm run typecheck` | TypeScript project build check |
| `npm test` | Unit and integration tests (`tsx --test`) |
| `npm run lint` | Oxlint |
| `npm run build` | Typecheck plus production bundle |
| `npm run preview` | Preview the production bundle on port 4174 |

## Structure

```text
strus-admin/
├── src/
│   ├── app/
│   │   ├── layouts/          Admin shell: sidebar, header, layout
│   │   └── routes/           Route guards and pure route decisions
│   ├── components/ui/        Small shared UI primitives
│   ├── features/
│   │   ├── admin/            Admin API, contracts, dashboard, placeholders
│   │   ├── auth/             Login, access decision, store, services, pages
│   │   └── navigation/       Central role-aware navigation config
│   ├── lib/
│   │   ├── api/              Axios client, refresh handling, error mapping
│   │   ├── auth/             Admin token manager and session events
│   │   ├── config/           Validated Vite environment
│   │   └── device/           Device metadata for the login contract
│   ├── styles/               Copied design tokens and globals
│   ├── App.tsx
│   └── main.tsx
└── tests/                    Auth, routing, API, navigation and UI-data tests
```

No source file is imported from `strus-frontend` or `strus-backend`.
Backend contracts are re-declared locally so this app remains independently
buildable and deployable.

## Authentication and authorization

1. The administrator submits the existing Strus email and password.
2. `POST /auth/login` returns the normal Strus access and refresh tokens.
3. The app calls `GET /auth/me` to confirm the identity and session.
4. The app calls `GET /admin/me`. Only this response can produce
   administrator context.
5. If `/admin/me` fails, tokens are cleared and no administrator UI is shown:
   - `403` → access denied (including suspended/revoked administrators,
     inactive/deleted users and ordinary accounts without a platform record).
   - `401` → session expired.
   - network/server failure → retryable error state.

On a page reload, only tokens are restored from `sessionStorage`. The role,
status and admin identity are always re-fetched from the backend. No
administrator role, status or permission flag is read from local storage,
session storage, JWT claims, request headers or frontend state as an
authority.

The admin app stores its tokens under separate keys
(`strus_admin_access_token`, `strus_admin_refresh_token`) in
`sessionStorage`, so it cannot reuse or collide with the user app's tokens.
The non-sensitive device identifier uses `localStorage`.

Access tokens refresh silently through the existing
`POST /auth/refresh-token` endpoint. A failed refresh clears all local tokens
and moves the app to the session-expired state. Sign-out calls
`POST /auth/logout` when a refresh token exists and always clears local
credentials, even if the network call fails.

Frontend role checks are UX only. Every future admin capability must have its
own backend authorization; the backend remains the security boundary. Phase
2B defines no module-level permissions because no corresponding endpoints
exist yet; the navigation config has an optional `requiredRoles` hook for a
later phase.

## Deployment

The app is a static Vite build (`dist/`) and is deployed independently from
`strus-frontend`. Host it on its own origin, set `VITE_API_BASE_URL` at build
time, configure SPA fallback to `index.html`, and add the admin origin to the
backend's `ADMIN_FRONTEND_URL` allowlist. The page is marked
`noindex, nofollow`.

## Verification

Run from `strus-admin`:

```bash
npm run typecheck
npm test
npm run lint
npm run build
```

The test suite covers environment validation, token isolation, error
normalization, authorization-failure classification, protected-route
decisions, role-aware navigation, auth service and store behaviour, logout,
session expiry, refresh success/failure, and dashboard data mapping.

## Limitations

- Only `GET /admin/me` is used. The other console sections are placeholders
  until Phase 2C and beyond.
- No browser end-to-end suite is included; verification is TypeScript, unit
  and integration tests, lint and production build.
- Production administrator provisioning is not part of this application and
  was not performed.
