const DURATION_PATTERN =
  /^(\d+(?:\.\d+)?)\s*(ms|s|m|h|d|w|y)?$/i;

const DURATION_MULTIPLIERS_MS: Record<
  string,
  number
> = {
  ms: 1,
  s: 1000,
  m: 60 * 1000,
  h: 60 * 60 * 1000,
  d: 24 * 60 * 60 * 1000,
  w: 7 * 24 * 60 * 60 * 1000,
  y: 365 * 24 * 60 * 60 * 1000,
};

/**
 * Parses the compact duration values accepted by `jsonwebtoken` into
 * milliseconds so the database session lifetime and JWT lifetime cannot drift.
 */
export function parseDurationToMs(
  value: string
): number {
  const match = DURATION_PATTERN.exec(value.trim());

  if (!match) {
    throw new Error(
      `Invalid duration: ${value}`
    );
  }

  const amount = Number(match[1]);
  const unit = (
    match[2] ?? "s"
  ).toLowerCase();

  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error(
      `Invalid duration: ${value}`
    );
  }

  const milliseconds = Math.round(
    amount * DURATION_MULTIPLIERS_MS[unit]!
  );

  if (milliseconds <= 0) {
    throw new Error(
      `Invalid duration: ${value}`
    );
  }

  return milliseconds;
}

export function durationToSeconds(
  value: string
): number {
  return Math.floor(
    parseDurationToMs(value) / 1000
  );
}
