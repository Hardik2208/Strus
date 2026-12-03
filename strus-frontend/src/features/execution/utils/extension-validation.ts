/**
 * Mirrors createMilestoneExtensionSchema and MilestoneExtensionValidator.
 * UX-only; the backend remains authoritative.
 */
export const EXTENSION_REASON_MIN_LENGTH = 10;
export const EXTENSION_REASON_MAX_LENGTH = 5000;

export const validateExtensionInput = (
  daysAdded: number | string,
  reason: string
): string[] =>
  validateExtensionDraft(
    typeof daysAdded === 'string' ? Number(daysAdded) : daysAdded,
    reason
  );

export const validateExtensionDraft = (
  daysAdded: number,
  reason: string
): string[] => {
  const errors: string[] = [];

  if (!Number.isInteger(daysAdded) || daysAdded <= 0) {
    errors.push('Extension days must be a positive whole number.');
  }

  const trimmed = reason.trim();
  if (trimmed.length < EXTENSION_REASON_MIN_LENGTH) {
    errors.push(
      `A reason of at least ${EXTENSION_REASON_MIN_LENGTH} characters is required.`
    );
  }
  if (trimmed.length > EXTENSION_REASON_MAX_LENGTH) {
    errors.push(
      `The reason must not exceed ${EXTENSION_REASON_MAX_LENGTH} characters.`
    );
  }

  return errors;
};
