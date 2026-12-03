import { AppError } from "../../../core/errors/AppError.js";
import { ErrorCode } from "../../../core/errors/ErrorCodes.js";

import {
  PlatformAuditActorType,
  PlatformAuditSource,
} from "../../../generated/prisma/enums.js";

import type {
  PlatformAuditAction,
} from "../../../generated/prisma/enums.js";

import type { Prisma } from "../../../generated/prisma/client.js";

import {
  MAX_PLATFORM_AUDIT_METADATA_BYTES,
  platformAuditMetadataSchema,
  platformOperatorHandleSchema,
} from "../audit/platform-audit-metadata.schema.js";

import { PlatformAuditRepository } from "../repositories/platform-audit.repository.js";

export interface PlatformAuditEntryInput {
  actorType: PlatformAuditActorType;
  actorAdminId?: string | null;
  declaredOperator?: string | null;
  source: PlatformAuditSource;
  targetAdminId?: string | null;
  targetUserId?: string | null;
  action: PlatformAuditAction;
  metadata: unknown;
  requestId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}

function invalidAuditEntry(message: string): never {
  throw new AppError(
    message,
    400,
    ErrorCode.PLATFORM_AUDIT_INVALID_METADATA
  );
}

function validateAttribution(
  entry: PlatformAuditEntryInput
): void {
  switch (entry.actorType) {
    case PlatformAuditActorType.PLATFORM_ADMIN:
      if (!entry.actorAdminId) {
        invalidAuditEntry(
          "An authenticated platform administrator actor requires an actor id."
        );
      }

      if (entry.declaredOperator) {
        invalidAuditEntry(
          "An authenticated platform administrator actor cannot carry a declared CLI operator."
        );
      }

      if (entry.source !== PlatformAuditSource.ADMIN_API) {
        invalidAuditEntry(
          "An authenticated platform administrator entry must use the ADMIN_API source."
        );
      }

      return;

    case PlatformAuditActorType.CLI_OPERATOR: {
      if (entry.actorAdminId) {
        invalidAuditEntry(
          "A CLI operator is unverified and must never be recorded as a PlatformAdmin identity."
        );
      }

      if (!entry.declaredOperator) {
        invalidAuditEntry(
          "A CLI operator entry requires a declared operator handle."
        );
      }

      const operator =
        platformOperatorHandleSchema.safeParse(
          entry.declaredOperator
        );

      if (!operator.success) {
        invalidAuditEntry(
          "The declared operator handle is invalid."
        );
      }

      if (
        entry.source !== PlatformAuditSource.PROVISIONING_CLI
      ) {
        invalidAuditEntry(
          "A CLI operator entry must use the PROVISIONING_CLI source."
        );
      }

      return;
    }

    case PlatformAuditActorType.SYSTEM:
      if (entry.actorAdminId || entry.declaredOperator) {
        invalidAuditEntry(
          "A system actor cannot carry an administrator id or operator handle."
        );
      }

      if (entry.source !== PlatformAuditSource.SYSTEM_JOB) {
        invalidAuditEntry(
          "A system entry must use the SYSTEM_JOB source."
        );
      }

      return;
  }
}

export class PlatformAuditService {
  /**
   * Writes one immutable audit entry. Callers must pass the same transaction
   * client used for the corresponding PlatformAdmin mutation so both commit or
   * roll back together.
   */
  static record(
    tx: Prisma.TransactionClient,
    entry: PlatformAuditEntryInput
  ) {
    validateAttribution(entry);

    const parsed = platformAuditMetadataSchema.safeParse(
      entry.metadata
    );

    if (!parsed.success) {
      throw new AppError(
        "Platform audit metadata is invalid.",
        400,
        ErrorCode.PLATFORM_AUDIT_INVALID_METADATA,
        true,
        {
          issues: parsed.error.issues.map((issue) => ({
            path: issue.path.join("."),
            message: issue.message,
          })),
        }
      );
    }

    const metadata = parsed.data;
    const serialized = JSON.stringify(metadata);

    if (
      Buffer.byteLength(serialized, "utf8") >
      MAX_PLATFORM_AUDIT_METADATA_BYTES
    ) {
      throw new AppError(
        "Platform audit metadata exceeds the size limit.",
        400,
        ErrorCode.PLATFORM_AUDIT_INVALID_METADATA
      );
    }

    return PlatformAuditRepository.create(tx, {
      actorType: entry.actorType,
      actorAdminId: entry.actorAdminId ?? null,
      declaredOperator: entry.declaredOperator ?? null,
      source: entry.source,
      targetAdminId: entry.targetAdminId ?? null,
      targetUserId: entry.targetUserId ?? null,
      action: entry.action,
      metadata,
      requestId: entry.requestId ?? null,
      ipAddress: entry.ipAddress
        ? entry.ipAddress.slice(0, 45)
        : null,
      userAgent: entry.userAgent
        ? entry.userAgent.slice(0, 512)
        : null,
    });
  }
}
