type ConsoleMethod = (...args: unknown[]) => void;

const isDevelopment = (): boolean =>
  import.meta.env?.DEV === true;

/**
 * Development-only console logging.
 *
 * Error objects from token-bearing requests can contain request headers or
 * bodies. Production builds must not emit them to the browser console.
 */
export const logDevError: ConsoleMethod = (...args) => {
  if (isDevelopment()) {
    console.error(...args);
  }
};
