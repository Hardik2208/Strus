export const PRISMA_UNIQUE_CONSTRAINT_ERROR = "P2002";

/**
 * Prisma request errors expose a stable `code` on the thrown object. This
 * guard keeps the rest of the codebase independent of Prisma's error classes
 * while letting services translate unique-index races into domain conflicts.
 */
export function isPrismaUniqueConstraintError(
  error: unknown
): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code ===
      PRISMA_UNIQUE_CONSTRAINT_ERROR
  );
}
