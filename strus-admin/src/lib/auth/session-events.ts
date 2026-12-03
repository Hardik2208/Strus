type SessionExpiredListener = () => void;

const expiredListeners = new Set<SessionExpiredListener>();

/**
 * Small event bridge between the transport layer and the auth store.
 * The API client must not import the store directly: the store already
 * depends on the API services, and a direct cycle would make refresh
 * behaviour hard to reason about and hard to test.
 */
export const sessionEvents = {
  onExpired(listener: SessionExpiredListener): () => void {
    expiredListeners.add(listener);

    return () => {
      expiredListeners.delete(listener);
    };
  },

  emitExpired(): void {
    for (const listener of [...expiredListeners]) {
      listener();
    }
  },

  clearListeners(): void {
    expiredListeners.clear();
  },
};
