---
type: "query"
date: "2026-11-27T17:59:49.293572+00:00"
question: "Analyse frontend dependencies and architecture before building remaining modules"
contributor: "graphify"
outcome: "useful"
source_nodes: ["strus-frontend/package.json", "main.tsx", "App.tsx", "api-client.ts", "query-client.ts", "socket-manager.ts", "project.service.ts"]
---

# Q: Analyse frontend dependencies and architecture before building remaining modules

## Answer

Expanded via graph vocab: [frontend package json dependencies build vite react router zustand query axios socket manager store hooks pages services styles api client]. Strus frontend is React 19 + TS 6 + Vite 8 with oxlint; build is tsc -b && vite build (package.json:L6-L10). SSR is absent: main.tsx mounts App under StrictMode (main.tsx:L6-L9). App.tsx wraps QueryClientProvider, BrowserRouter and Toaster, hydrates auth from tokenManager + authService.getMe, and declares all nested routes with PublicRoute/ProtectedRoute/ProfileSetupGuard/ProfileGuard and DashboardLayout (App.tsx:L81-L374). Data layer: axios apiClient with Bearer interceptor, single-flight 401 refresh, FormData handling and enriched errors (api-client.ts:L8-L180); TanStack Query with retry 1/no window-focus refetch (query-client.ts:L3-L10); per-feature service + query-key factories + mutations invalidating related views (project.service.ts, useProjectQueries.ts, useProjectMutations.ts). Client state: zustand auth.store.ts and core/theme/theme.store.ts; tokens in sessionStorage (token-manager.ts). Realtime: singleton socketManager with auth token, event dedupe, subscribe/unsubscribe, feature hooks invalidate query keys (socket-manager.ts, useWorkspaceRealtime.ts). Styling: CSS custom-property tokens in styles/tokens.css imported by styles/globals.css, theme via data-theme, CSS Modules for components, lucide icons, react-hook-form + zod + zodResolver, react-hot-toast. Feature-folder convention: features/<module>/{api|services,hooks,components,pages,types,schemas,utils}; shared app/{layouts,routes}, components/{ui,navigation}, core/{realtime,theme}, lib/{api,auth,config,device}. Remaining backend modules without frontend feature folders: action-request, dispute, negotiation; scout route is a PlaceholderPage.

## Outcome

- Signal: useful

## Source Nodes

- strus-frontend/package.json
- main.tsx
- App.tsx
- api-client.ts
- query-client.ts
- socket-manager.ts
- project.service.ts