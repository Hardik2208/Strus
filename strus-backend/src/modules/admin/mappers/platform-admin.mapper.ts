import type { PlatformAdminContext } from "../types/platform-admin-context.js";

export class PlatformAdminMapper {
  static toMe(
    admin: PlatformAdminContext,
    user: { id: string; email: string }
  ) {
    return {
      id: admin.id,
      userId: admin.userId,
      role: admin.role,
      status: admin.status,
      isPrimaryOwner: admin.isPrimaryOwner,
      createdAt: admin.createdAt.toISOString(),
      user: {
        id: user.id,
        email: user.email,
      },
    };
  }
}
