/**
 * URL safety helpers for API-supplied file links.
 *
 * File URLs can originate from backend data or a third-party storage provider.
 * Only plain HTTPS URLs are allowed for browser navigation, image and iframe
 * sources. This rejects javascript:, data:, file: and protocol-relative URLs.
 */

const HTTPS_URL_PATTERN = /^https:\/\/[^\s/?#]+(?:[/?#][^\s]*)?$/i;

export function isSafeHttpsUrl(value: unknown): value is string {
  if (typeof value !== 'string' || !HTTPS_URL_PATTERN.test(value)) {
    return false;
  }

  try {
    const parsed = new URL(value);

    return (
      parsed.protocol === 'https:' &&
      parsed.hostname.length > 0 &&
      parsed.username.length === 0 &&
      parsed.password.length === 0
    );
  } catch {
    return false;
  }
}

export function safeHttpsUrl(value: unknown): string | null {
  return isSafeHttpsUrl(value) ? value : null;
}

export function openSafeUrl(value: unknown): boolean {
  const url = safeHttpsUrl(value);

  if (!url) return false;

  window.open(url, '_blank', 'noopener,noreferrer');
  return true;
}
