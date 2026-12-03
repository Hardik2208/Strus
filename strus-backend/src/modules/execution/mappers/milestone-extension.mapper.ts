type ExtensionWithApprover = {
  id: string;
  milestoneId: string;
  daysAdded: number;
  reason: string | null;
  approvedById: string;
  createdAt: Date;
  approvedBy?: {
    id: string;
    profile?: {
      username?: string | null;
      firstName?: string | null;
      lastName?: string | null;
    } | null;
  } | null;
};

export class MilestoneExtensionMapper {
  static toResponse(extension: ExtensionWithApprover) {
    const profile = extension.approvedBy?.profile;
    const fullName = [profile?.firstName, profile?.lastName]
      .filter(Boolean)
      .join(" ");

    return {
      id: extension.id,
      milestoneId: extension.milestoneId,
      daysAdded: extension.daysAdded,
      reason: extension.reason,
      approvedById: extension.approvedById,
      approvedBy: extension.approvedBy
        ? {
            id: extension.approvedBy.id,
            name: fullName || profile?.username || null,
          }
        : null,
      createdAt: extension.createdAt,
    };
  }

  static toResponseList(extensions: ExtensionWithApprover[]) {
    return extensions.map((extension) =>
      this.toResponse(extension)
    );
  }
}
