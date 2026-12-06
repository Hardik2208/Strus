import { apiClient } from "../../../lib/api/api-client";
import { tokenManager } from "../../../lib/auth/token-manager";
import { useAuthStore } from "../store/auth.store";
import type { AuthenticatedUser, AuthResponse, Session } from "../types/auth.types";
import type { ApiSuccess } from "../../../lib/api/api-error";
import { getDeviceInformation } from "../../../lib/device/device-info";
import { queryClient } from "../../../lib/api/query-client";
import { socketManager } from "../../../core/realtime/socket-manager";
import { isAuthSessionError } from "../utils/auth-error";

export const authService = {
  async register(data: any) {
    const res = await apiClient.post<any, ApiSuccess<null>>("/auth/register", data);
    return res;
  },

  async verifyEmail(data: any) {
    const deviceInfo = getDeviceInformation();
    const payload = { ...data, ...deviceInfo };
    const res = await apiClient.post<any, ApiSuccess<AuthResponse>>("/auth/verify-email", payload);
    
    tokenManager.setTokens(res.data.accessToken, res.data.refreshToken);
    await this.getMe();
    return res;
  },

  async resendOtp(email: string) {
    return apiClient.post<any, ApiSuccess<null>>("/auth/resend-otp", { email });
  },

  async login(data: any) {
    const deviceInfo = getDeviceInformation();
    const payload = { ...data, ...deviceInfo };
    const res = await apiClient.post<any, ApiSuccess<AuthResponse>>("/auth/login", payload);
    
    tokenManager.setTokens(res.data.accessToken, res.data.refreshToken);
    await this.getMe();
    return res;
  },

  async googleLogin(idToken: string) {
    const deviceInfo = getDeviceInformation();
    const payload = { idToken, ...deviceInfo };
    const res = await apiClient.post<any, ApiSuccess<AuthResponse>>("/auth/google", payload);
    
    tokenManager.setTokens(res.data.accessToken, res.data.refreshToken);
    await this.getMe();
    return res;
  },

  async getMe() {
    try {
      const res = await apiClient.get<any, ApiSuccess<AuthenticatedUser>>("/auth/me");
      const store = useAuthStore.getState();
      store.setAuth(res.data, tokenManager.getAccessToken() || "", res.data.profileCompleted);
      return res;
    } catch (error) {
      if (isAuthSessionError(error)) {
        socketManager.disconnect();
        useAuthStore.getState().clearAuth();
        tokenManager.clearTokens();
      }
      throw error;
    }
  },
  async logout() {
    const refreshToken = tokenManager.getRefreshToken();
    let sessionRevoked = false;

    try {
      await apiClient.post("/auth/logout", { refreshToken });
      // If we get any response (success or error), the backend processed the
      // logout request. The session is revoked on the server.
      sessionRevoked = true;
    } catch (error: unknown) {
      // Network error or other failure. We cannot know for certain whether
      // the backend processed the logout before the connection failed.
      // Attempt reconciliation: check if the session is still valid by
      // calling /auth/me. If it succeeds, the session is still active and
      // we must preserve local state. If it fails, the session was likely
      // revoked and we can safely clear local state.
      const axiosError = error as { response?: { status?: number } };

      // If the backend returned ANY HTTP response, it processed the logout.
      if (axiosError?.response) {
        sessionRevoked = true;
      } else {
        // Network error — ambiguous outcome. Try to verify session validity.
        try {
          await apiClient.get("/auth/me");
          // Session is still valid — preserve local state and report failure.
          throw error;
        } catch {
          // /auth/me also failed — session is likely revoked.
          // Clear local state for safety.
          sessionRevoked = true;
        }
      }
    }

    if (sessionRevoked) {
      socketManager.disconnect();
      useAuthStore.getState().clearAuth();
      tokenManager.clearTokens();
      queryClient.clear();
    }
  },

  async logoutAll() {
    let sessionRevoked = false;

    try {
      await apiClient.post("/auth/logout-all");
      sessionRevoked = true;
    } catch (error: unknown) {
      const axiosError = error as { response?: { status?: number } };

      if (axiosError?.response) {
        sessionRevoked = true;
      } else {
        try {
          await apiClient.get("/auth/me");
          throw error;
        } catch {
          sessionRevoked = true;
        }
      }
    }

    if (sessionRevoked) {
      socketManager.disconnect();
      useAuthStore.getState().clearAuth();
      tokenManager.clearTokens();
      queryClient.clear();
    }
  },

  async getSessions() {
    return apiClient.get<any, ApiSuccess<{ sessions: Session[] }>>("/auth/sessions");
  },

  async revokeSession(sessionId: string) {
    return apiClient.delete<any, ApiSuccess<null>>(`/auth/sessions/${sessionId}`);
  },

  async revokeOtherSessions() {
    return apiClient.delete<any, ApiSuccess<null>>("/auth/sessions/others");
  },

  async changePassword(data: any) {
    return apiClient.patch<any, ApiSuccess<null>>("/auth/password", data);
  },

  async forgotPassword(email: string) {
    return apiClient.post<any, ApiSuccess<null>>("/auth/forgot-password", { email });
  },

  async verifyForgotPassword(data: any) {
    return apiClient.post<any, ApiSuccess<{ resetToken: string }>>("/auth/verify-forgot-password", data);
  },

  async resetPassword(data: any) {
    return apiClient.post<any, ApiSuccess<null>>("/auth/reset-password", data);
  }
};
