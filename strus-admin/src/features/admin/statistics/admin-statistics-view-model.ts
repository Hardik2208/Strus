const countFormat = new Intl.NumberFormat("en-US");
const amountFormat = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const monthFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

const BYTE_UNITS = ["KB", "MB", "GB", "TB", "PB"] as const;

export function formatCount(value: number): string {
  return Number.isFinite(value) ? countFormat.format(value) : "—";
}

export function formatAmount(value: string): string {
  const numeric = Number(value);

  return Number.isFinite(numeric)
    ? amountFormat.format(numeric)
    : "—";
}

export function formatPercent(value: number): string {
  return Number.isFinite(value) ? `${value}%` : "—";
}

export function formatHours(value: number): string {
  return Number.isFinite(value) ? `${value} h` : "—";
}

export function formatDays(value: number): string {
  return Number.isFinite(value) ? `${value} d` : "—";
}

export function formatBytes(value: string): string {
  const bytes = Number(value);

  if (!Number.isFinite(bytes) || bytes < 0) {
    return "—";
  }

  if (bytes < 1024) {
    return `${bytes} B`;
  }

  let size = bytes / 1024;
  let unitIndex = 0;

  while (
    size >= 1024 &&
    unitIndex < BYTE_UNITS.length - 1
  ) {
    size /= 1024;
    unitIndex += 1;
  }

  return `${size.toFixed(1)} ${BYTE_UNITS[unitIndex]}`;
}

export function formatMonth(value: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(value);

  if (!match) {
    return value;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);

  if (month < 1 || month > 12) {
    return value;
  }

  return monthFormat.format(
    new Date(Date.UTC(year, month - 1, 1))
  );
}

export function formatGeneratedAt(value: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Unknown";
  }

  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(date);
}
