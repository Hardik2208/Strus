export function parseCachedJson<T>(
  cached: string | null | undefined
): T | null {
  if (!cached) {
    return null;
  }

  try {
    return JSON.parse(cached) as T;
  } catch {
    return null;
  }
}
