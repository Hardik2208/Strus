import { createStore } from "zustand/vanilla";
import { useStore } from "zustand";

import {
  getAdminErrorMessage,
  normalizeApiError,
} from "../../../lib/api/api-error";
import { sessionEvents } from "../../../lib/auth/session-events";
import type { TokenManager } from "../../../lib/auth/token-manager";
import { tokenManager } from "../../../lib/auth/token-manager";
import { classifyAdminAccessFailure } from "../access-decision";
import {
  adminAuthService,
  type AdminAuthService,
} from "../services/admin-auth.service";
import type {
  AuthenticatedUser,
  LoginCredentials,
} from "../types/admin-auth.types";
import type { PlatformAdminMe } from "../../admin/types/platform-admin.types";

export type AdminAuthStatus =
  | "loading"
  | "anonymous"
  | "authenticated"
  | "forbidden"
  | "expired"
  | "error";

export interface AdminAuthState {
  status: AdminAuthStatus;
  user: AuthenticatedUser | null;
  admin: PlatformAdminMe | null;
  error: string | null;

  initialize: () => Promise<void>;
  login: (credentials: LoginCredentials) => Promise<void>;
  logout: () => Promise<void>;
  retry: () => Promise<void>;
  markSessionExpired: () => void;
}

export interface AdminAuthStoreDependencies {
  service: AdminAuthService;
  tokens: TokenManager;
}

export function createAdminAuthStore({
  service,
  tokens,
}: AdminAuthStoreDependencies) {
  let initialized = false;
  let initializePromise: Promise<void> | null = null;

  return createStore<AdminAuthState>((set) => {
    const restoreSession = async (): Promise<void> => {
      set({
        status: "loading",
        user: null,
        admin: null,
        error: null,
      });

      if (!tokens.getAccessToken()) {
        initialized = true;
        set({ status: "anonymous" });
        return;
      }

      try {
        const result = await service.restore();

        if (!result) {
          initialized = true;
          set({ status: "anonymous" });
          return;
        }

        initialized = true;
        set({
          status: "authenticated",
          user: result.user,
          admin: result.admin,
          error: null,
        });
      } catch (error) {
        const failure = classifyAdminAccessFailure(error);

        tokens.clearTokens();

        if (failure === "forbidden") {
          set({
            status: "forbidden",
            user: null,
            admin: null,
            error: getAdminErrorMessage(error),
          });
        } else if (failure === "expired") {
          set({
            status: "expired",
            user: null,
            admin: null,
            error: "Your session has expired. Sign in again.",
          });
        } else {
          set({
            status: "error",
            user: null,
            admin: null,
            error: getAdminErrorMessage(error),
          });
        }
      }
    };

    return {
      status: "loading",
      user: null,
      admin: null,
      error: null,

      async initialize() {
        if (initialized) {
          return;
        }

        if (initializePromise) {
          return initializePromise;
        }

        initializePromise = restoreSession().finally(() => {
          initializePromise = null;
        });

        return initializePromise;
      },

      async login(credentials) {
        // Keep the current screen mounted while the form is submitting. The
        // public guard treats "loading" as bootstrap-only, so switching to it
        // here would unmount the login form mid-request.
        set({
          user: null,
          admin: null,
          error: null,
        });

        try {
          const result = await service.login(credentials);

          initialized = true;
          set({
            status: "authenticated",
            user: result.user,
            admin: result.admin,
            error: null,
          });
        } catch (error) {
          const failure = classifyAdminAccessFailure(error);

          tokens.clearTokens();

          if (failure === "forbidden") {
            set({
              status: "forbidden",
              user: null,
              admin: null,
              error: getAdminErrorMessage(error),
            });
          } else if (failure === "expired") {
            set({
              status: "expired",
              user: null,
              admin: null,
              error: "Your session has expired. Sign in again.",
            });
          } else {
            set({
              status: "anonymous",
              user: null,
              admin: null,
              error: getAdminErrorMessage(error),
            });
          }

          throw normalizeApiError(error);
        }
      },

      async logout() {
        set({ status: "loading", error: null });

        try {
          await service.logout();
        } catch {
          // A network failure must not keep the browser in a signed-in
          // state. Local credentials are cleared in finally.
        } finally {
          tokens.clearTokens();
          set({
            status: "anonymous",
            user: null,
            admin: null,
            error: null,
          });
        }
      },

      async retry() {
        await restoreSession();
      },

      markSessionExpired() {
        tokens.clearTokens();
        initialized = true;
        set({
          status: "expired",
          user: null,
          admin: null,
          error: "Your session has expired. Sign in again.",
        });
      },
    };
  });
}

export const adminAuthStore = createAdminAuthStore({
  service: adminAuthService,
  tokens: tokenManager,
});

// The API client emits this when refresh fails. Guards then redirect to the
// login screen with a session-expired notice.
sessionEvents.onExpired(() => {
  adminAuthStore.getState().markSessionExpired();
});

export function useAdminAuthStore<T>(
  selector: (state: AdminAuthState) => T
): T {
  return useStore(adminAuthStore, selector);
}
