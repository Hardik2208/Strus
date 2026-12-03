import type {
  PlatformAdminRole,
  PlatformAdminStatus,
} from "../../../generated/prisma/enums.js";

/**
 * Request-scoped platform authorization context.
 *
 * This is intentionally separate from Express.User. Identity lives on
 * req.user; privilege lives here and is resolved from PlatformAdmin on every
 * request. Platform roles are never put into the JWT.
 */
export interface PlatformAdminContext {
  id: string;
  userId: string;
  role: PlatformAdminRole;
  status: PlatformAdminStatus;
  isPrimaryOwner: boolean;
  createdAt: Date;
}
