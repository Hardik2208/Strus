# Coding Conventions

**Analysis Date:** 2026-11-27

> Navigation/context record only. Query Graphify first per `AGENTS.md`; authoritative context is `graphify-out/GRAPH_REPORT.md`, `.planning/codebase/ARCHITECTURE.md`, `.planning/codebase/STRUCTURE.md`, `README.md`, `strus-backend/README.md`, `strus-frontend/README.md`, the package manifests, and `docs/API/*.md`. Do not recreate architecture, domain, API, or database docs here.

## Naming Patterns

**Files:**
- Backend modules use kebab-case with a layer suffix: `strus-backend/src/modules/workspace/routes/workspace.routes.ts`, `workspace.controller.ts`, `workspace.service.ts`, `workspace.repository.ts`, `workspace.cache.ts`, `workspace.validator.ts`, `workspace.mapper.ts`.
- Backend DTOs/interfaces/types are kebab-case and role-specific: `strus-backend/src/modules/workspace/dtos/create-workspace.dto.ts`, `strus-backend/src/modules/workspace/interfaces/workspace-response.interface.ts`.
- Cross-cutting backend files follow the same suffixes: `strus-backend/src/core/middleware/error.middleware.ts`, `strus-backend/src/core/rate-limit/rate-limit.config.ts`, `strus-backend/src/core/utils/token.util.ts`.
- Frontend is feature-first: `strus-frontend/src/features/user/{components,hooks,pages,schemas,services,types}/`; React components/pages are PascalCase `.tsx` (`ProfilePage.tsx`), clients/hooks/types are camelCase `.ts` (`profile.service.ts`, `useProfile.ts`).
- Barrel files are lowercase `index.ts`, e.g. `strus-backend/src/modules/workspace/index.ts` and `strus-backend/src/core/middleware/index.ts`.

**Functions:**
- camelCase for functions and methods: `authenticate()`, `WorkspaceValidator.validateName()`, `mapAuthError()`.
- Backend domain objects use static classes (`WorkspaceService`, `WorkspaceRepository`, `WorkspaceCache`); frontend services are object literals (`profileService`, `apiClient`) and hooks are `use*` functions.

**Variables:**
- camelCase (`workspaceId`, `accessToken`, `isRefreshing`); module constants are UPPER_SNAKE_CASE (`INVITATION_EXPIRY_DAYS`, `TTL`, `AUTH_ERROR_CODES`).

**Types:**
- PascalCase classes/interfaces/types (`AuthenticatedRequest`, `ApiSuccess<T>`, `WorkspaceResponse`); no `I` prefix observed.
- `ErrorCode` enum values are UPPER_SNAKE_CASE in `strus-backend/src/core/errors/ErrorCodes.ts`.

## Code Style

**Formatting:**
- Backend uses Prettier via `npm run format` / `npm run format:check` in `strus-backend/package.json`. No Prettier config file was detected in `strus-backend/` (excluding `node_modules`), so CLI defaults apply unless a config is added.
- Frontend has no Prettier script; formatting is enforced only by editor/Oxlint rules in `strus-frontend/.oxlintrc.json`.

**Linting:**
- Backend `npm run lint` is `eslint .`; no ESLint config file was detected in `strus-backend/` (excluding `node_modules`), so do not treat lint as an authoritative gate without checking the runtime setup.
- Frontend `npm run lint` is `oxlint`; `strus-frontend/.oxlintrc.json` enables React, TypeScript, and Oxc plugins, with `react/rules-of-hooks` as error and `react/only-export-components` as warning. `strus-frontend/README.md` notes that type-aware linting is not enabled.

**TypeScript strictness:**
- Backend: `strict: true`, `noUncheckedIndexedAccess: true`, `verbatimModuleSyntax: true`, `isolatedModules: true`, `noEmitOnError: true`, NodeNext module resolution in `strus-backend/tsconfig.json`.
- Frontend: project references split `strus-frontend/tsconfig.app.json` and `strus-frontend/tsconfig.node.json`; both set `noUnusedLocals`, `noUnusedParameters`, `erasableSyntaxOnly`, `noFallthroughCasesInSwitch`, and `verbatimModuleSyntax`. `strict` is not explicitly set in these frontend configs; preserve this baseline unless a phase explicitly tightens it.
- Use `import type` for type-only imports because `verbatimModuleSyntax` is enabled on both sides.

## Import Organization

**Order:**
1. Node/library imports (`express`, `axios`, `zod`, `pino`).
2. Core/shared imports (`../../../core/...`, `../../../lib/api/...`).
3. Module-local imports (`../services/...`, `../dtos/...`, `../types/...`).

**Path Aliases:**
- None configured in `strus-backend/tsconfig.json`, `strus-frontend/tsconfig.app.json`, or `strus-frontend/tsconfig.node.json`. Use relative imports.
- Backend NodeNext imports include explicit `.js` extensions even for TypeScript sources, e.g. `strus-backend/src/core/errors/AppError.ts` imports `./ErrorCodes.js`.
- Frontend imports omit extensions, e.g. `strus-frontend/src/features/user/services/profile.service.ts` imports `../../../lib/api/api-client`.

## Error Handling

**Patterns:**
- All backend operational failures use `AppError` from `strus-backend/src/core/errors/AppError.ts` with `statusCode`, `code: ErrorCode`, and `isOperational`; codes are centralized in `strus-backend/src/core/errors/ErrorCodes.ts`.
- Use `ErrorFactory` (`strus-backend/src/core/errors/ErrorFactory.ts`) for common 400/401/403/404/409/422/500 cases and domain-specific helpers; add new domain codes to `ErrorCode` rather than raw strings.
- Controllers catch and delegate with `next(error)`; see `strus-backend/src/modules/auth/controllers/auth.controller.ts` and `strus-backend/src/modules/workspace/controllers/workspace.controller.ts`.
- `strus-backend/src/core/middleware/error.middleware.ts` is the single serializer: Multer errors → 400, `AppError` → its status plus `code`, `ZodError` → 400 with `errors: error.flatten()`, unknown errors → generic 500. Preserve the `{ success: false, message, code }` response shape.
- Frontend mirrors the envelope with `ApiFailure` / `ApiSuccess<T>` in `strus-frontend/src/lib/api/api-error.ts` and maps auth-specific codes with `mapAuthError()`.

## Logging

**Framework:** Pino via `strus-backend/src/core/logger/logger.ts`; pretty transport in development, level `info` otherwise.

**Patterns:**
- Use `logger.error({ message, code, statusCode, stack })` for operational errors as in `strus-backend/src/core/middleware/error.middleware.ts`, not ad hoc string interpolation.
- `strus-backend/src/core/middleware/requestIdMiddleware` and `requestLoggerMiddleware` are mounted before routes in `strus-backend/src/app.ts`.
- `console.error` is reserved for startup env validation failure in `strus-backend/src/core/config/env.ts` and ad hoc scripts.

## Comments

**When to Comment:**
- Use section banners for long controllers (`// ==== Create Workspace ====`) and short comments only for non-obvious ordering/invariants, e.g. the authorization-before-cache-hit note in `strus-backend/src/modules/workspace/controllers/workspace.controller.ts`.
- Avoid narrating obvious code; no broad JSDoc convention is evidenced in application sources.

## Function Design

**Size:** No automated max-lines/file-size rule was found in the manifests or configs. Keep files scoped to one layer/concern; split large handlers into the existing service/validator/mapper/cache directories rather than adding more responsibilities.

**Parameters:** Controllers take `(req, res, next)` with explicit `Promise<void>`; services take typed DTO/input objects and often a `Prisma.TransactionClient`; repositories take `tx` plus typed data/input.

**Return Values:** Services return mapped response interfaces or `void`; repositories return Prisma payloads; controllers always return `Promise<void>` after `res.status(...).json(...)`.

## Module Design

**Exports:** Backend feature modules export only their router from `index.ts` (`strus-backend/src/modules/workspace/index.ts`), then `strus-backend/src/app.ts` mounts it under `/api/v1`. Core barrels re-export middleware/config/plugins.

**Barrel Files:** Use `index.ts` for narrow public surfaces; do not re-export deep implementation details just for convenience.

## Validation

- Define request schemas as Zod objects in module `dtos/` or `validators/`, e.g. `strus-backend/src/modules/auth/validators/login.schema.ts` and `strus-backend/src/modules/project/dtos/list-projects.dto.ts`.
- Parse at the controller boundary with `schema.parse(req.body | req.query)`; `ZodError` is handled centrally by `strus-backend/src/core/middleware/error.middleware.ts`.
- Put domain invariants in `*.validator.ts` static classes that throw `AppError`; see `strus-backend/src/modules/workspace/validators/workspace.validator.ts` and `strus-backend/src/modules/project/validators/project.validator.ts`.
- Validate process configuration once with `envSchema.safeParse(process.env)` in `strus-backend/src/core/config/env.ts` / `schema.ts`.
- Frontend form validation uses Zod in feature `schemas/`, with types inferred via `z.infer`, e.g. `strus-frontend/src/features/user/schemas/profile.schemas.ts`.

## Authentication Middleware

- Apply `authenticate` from `strus-backend/src/modules/auth/middleware/auth.middleware.ts` per protected route; there is no global auth mount. Example: every route in `strus-backend/src/modules/workspace/routes/workspace.routes.ts`.
- `authenticate` verifies Bearer JWT via `JwtUtil`, checks active session and active/non-deleted user, updates last activity, and attaches `req.user`.
- Type augmentation lives in `strus-backend/src/types/express.d.ts`; use `AuthenticatedRequest<...>` from `strus-backend/src/modules/auth/interfaces/auth.interface.ts` when handler params/body/query need typing.
- Socket authentication is separate in `strus-backend/src/core/socket/socket-auth.ts`; see `.planning/codebase/ARCHITECTURE.md` for socket flow rather than duplicating it here.

## Cache, Service, and Repository Patterns

- Keep the backend layering `routes/ → controllers/ → services/ → repositories/`, with `validators/`, `mappers/`, `cache/`, `dtos/`, and `types/` local to the module.
- Services own business rules, transaction boundaries, and cross-module service calls; controllers own HTTP concerns. Example: `strus-backend/src/modules/workspace/services/workspace.service.ts`.
- Repositories own Prisma queries and accept `Prisma.TransactionClient` for caller-owned transactions; see `strus-backend/src/modules/workspace/repositories/workspace.repository.ts`.
- Caches are static classes with `key()`, `get()`, `set()`, `invalidate()` and explicit TTLs; see `strus-backend/src/modules/workspace/cache/workspace.cache.ts`. Use `strus-backend/src/core/cache/invalidate-after-commit.ts` for post-commit invalidation, and re-check authorization before serving cached data as in `WorkspaceController.getById`.
- Frontend data access goes through `apiClient` (`strus-frontend/src/lib/api/api-client.ts`) inside feature services, with React Query hooks invalidating query keys in `onSuccess` (`strus-frontend/src/features/user/hooks/useProfile.ts`).

---

*Convention analysis: 2026-11-27*
