import "express";

import type { PlatformAdminContext } from "../modules/admin/types/platform-admin-context.js";

declare global {
  namespace Express {
    interface User {
      id: string;
      email: string;
      sessionId: string;
      deviceId: string;
      profileCompleted: boolean;
    }

    interface Request {
      user: User;

      /**
       * Correlation id assigned by requestIdMiddleware. Present on every
       * request and echoed in the x-request-id response header.
       */
      requestId?: string;

      /**
       * Present only after requirePlatformAdmin resolves an active
       * PlatformAdmin row. Never derived from the JWT or workspace roles.
       */
      platformAdmin?: PlatformAdminContext;
    }
  }
}

export {};
