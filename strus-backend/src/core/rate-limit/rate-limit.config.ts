export const RATE_LIMITS = {
  SEND_MESSAGE: {
    key: "send-message",
    maxRequests: 20,
    windowSeconds: 60,
  },

  EDIT_MESSAGE: {
    key: "edit-message",
    maxRequests: 20,
    windowSeconds: 60,
  },

  DELETE_MESSAGE: {
    key: "delete-message",
    maxRequests: 20,
    windowSeconds: 60,
  },

  MARK_AS_READ: {
    key: "mark-read",
    maxRequests: 20,
    windowSeconds: 60,
  },

  UPLOAD_ATTACHMENTS: {
    key: "upload-attachments",
    maxRequests: 20,
    windowSeconds: 60,
  },

  GET_MESSAGES: {
    key: "get-messages",
    maxRequests: 60,
    windowSeconds: 60,
  },

  GET_WORKSPACE_CONVERSATION: {
    key: "workspace-conversation",
    maxRequests: 60,
    windowSeconds: 60,
  },

  GET_PROJECT_CONVERSATION: {
    key: "project-conversation",
    maxRequests: 60,
    windowSeconds: 60,
  },

  // Defense-in-depth ceiling for every authenticated mutating request.
  // Endpoint-specific limits still apply on top of this shared bucket.
  AUTHENTICATED_MUTATION: {
    key: "authenticated-mutation",
    maxRequests: 120,
    windowSeconds: 60,
  },

  // Dedicated ceiling for platform administration reads and mutations.
  ADMIN_READ: {
    key: "admin-read",
    maxRequests: 120,
    windowSeconds: 60,
  },

  ADMIN_MUTATION: {
    key: "admin-mutation",
    maxRequests: 30,
    windowSeconds: 60,
  },

  // Public authentication endpoints. Composite routes enforce both an IP
  // bucket and a normalized-account bucket; token-only routes use IP alone.
  AUTH_REGISTER: {
    key: "auth-register",
    maxRequests: 5,
    windowSeconds: 900,
  },

  AUTH_VERIFY_EMAIL: {
    key: "auth-verify-email",
    maxRequests: 10,
    windowSeconds: 900,
  },

  AUTH_RESEND_OTP: {
    key: "auth-resend-otp",
    maxRequests: 5,
    windowSeconds: 900,
  },

  AUTH_LOGIN: {
    key: "auth-login",
    maxRequests: 10,
    windowSeconds: 900,
  },

  AUTH_REFRESH: {
    key: "auth-refresh",
    maxRequests: 30,
    windowSeconds: 900,
  },

  AUTH_LOGOUT: {
    key: "auth-logout",
    maxRequests: 30,
    windowSeconds: 900,
  },

  AUTH_FORGOT_PASSWORD: {
    key: "auth-forgot-password",
    maxRequests: 5,
    windowSeconds: 900,
  },

  AUTH_VERIFY_FORGOT_PASSWORD: {
    key: "auth-verify-forgot-password",
    maxRequests: 10,
    windowSeconds: 900,
  },

  AUTH_RESET_PASSWORD: {
    key: "auth-reset-password",
    maxRequests: 10,
    windowSeconds: 900,
  },

  AUTH_GOOGLE: {
    key: "auth-google",
    maxRequests: 10,
    windowSeconds: 900,
  },
} as const;

export type RateLimitConfig =
  (typeof RATE_LIMITS)[keyof typeof RATE_LIMITS];