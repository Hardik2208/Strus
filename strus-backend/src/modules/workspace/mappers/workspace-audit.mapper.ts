import type { WorkspaceAuditLog } from "../../../generated/prisma/client.js";

import type {
  WorkspaceAuditResponse,
  WorkspaceAuditTargetUser,
} from "../interfaces/workspace-audit-response.interface.js";

type WorkspaceAuditWithActor =
  WorkspaceAuditLog & {
    actor: {
      id: string;

      profile: {
        username: string;
        firstName: string;
        lastName: string;
        avatarUrl: string | null;
      } | null;
    };
  };

/**
 * Resolved identity map keyed by user ID. Built once per page by the service
 * from a single batch query, so the mapper never issues per-item queries.
 */
export type WorkspaceAuditResolvedUsers = Map<
  string,
  WorkspaceAuditTargetUser
>;

function getMetadataRecord(
  metadata: unknown
): Record<string, unknown> {
  if (
    !metadata ||
    typeof metadata !== "object" ||
    Array.isArray(metadata)
  ) {
    return {};
  }

  return metadata as Record<string, unknown>;
}

function readString(
  value: unknown
): string | null {
  return typeof value === "string" && value.length > 0
    ? value
    : null;
}

/**
 * Extracts the target user ID referenced by an audit event. Only the
 * documented metadata keys are considered; arbitrary metadata is ignored.
 */
export function getAuditTargetUserId(
  log: Pick<WorkspaceAuditLog, "action" | "metadata">
): string | null {
  const metadata = getMetadataRecord(log.metadata);

  switch (log.action) {
    case "INVITATION_CREATED":
      return readString(metadata.invitedUserId);

    case "OWNERSHIP_TRANSFERRED":
      return readString(metadata.newOwnerId);

    default:
      return null;
  }
}

/**
 * Resolves the target identity for a single audit log.
 *
 * Priority:
 *   1. Identity stored in metadata at event creation (new records).
 *   2. Batch-resolved user map (historical records with only an ID).
 *   3. Null when the user no longer exists.
 */
function resolveTargetUser(
  log: WorkspaceAuditWithActor,
  resolvedUsers: WorkspaceAuditResolvedUsers
): WorkspaceAuditTargetUser | null {
  const targetId = getAuditTargetUserId(log);

  if (!targetId) {
    return null;
  }

  const metadata = getMetadataRecord(log.metadata);

  const storedUsername =
    log.action === "INVITATION_CREATED"
      ? readString(metadata.invitedUsername)
      : readString(metadata.newOwnerUsername);

  const storedFirstName =
    log.action === "INVITATION_CREATED"
      ? readString(metadata.invitedFirstName)
      : readString(metadata.newOwnerFirstName);

  const storedLastName =
    log.action === "INVITATION_CREATED"
      ? readString(metadata.invitedLastName)
      : readString(metadata.newOwnerLastName);

  // New records carry identity in metadata; no lookup needed.
  if (storedUsername || storedFirstName || storedLastName) {
    return {
      id: targetId,
      username: storedUsername,
      firstName: storedFirstName,
      lastName: storedLastName,
    };
  }

  // Historical records: use the batch-resolved map.
  return resolvedUsers.get(targetId) ?? null;
}

export class WorkspaceAuditMapper {
  static toResponse(
    log: WorkspaceAuditWithActor,
    resolvedUsers: WorkspaceAuditResolvedUsers = new Map()
  ): WorkspaceAuditResponse {
    if (!log.actor.profile) {
      throw new Error(
        "Actor profile not found."
      );
    }

    return {
      id: log.id,

      action: log.action,

      actor: {
        id: log.actor.id,

        username:
          log.actor.profile.username,

        firstName:
          log.actor.profile.firstName,

        lastName:
          log.actor.profile.lastName,

        // Never expose the permanent Cloudinary URL.
        avatarUrl: null,
      },

      entityId: log.entityId,

      metadata: log.metadata,

      targetUser: resolveTargetUser(
        log,
        resolvedUsers
      ),

      createdAt: log.createdAt,
    };
  }

  static toResponseList(
    logs: WorkspaceAuditWithActor[],
    resolvedUsers: WorkspaceAuditResolvedUsers = new Map()
  ): WorkspaceAuditResponse[] {
    return logs.map((log) =>
      this.toResponse(log, resolvedUsers)
    );
  }
}
