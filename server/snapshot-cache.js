export const MATCHES_CACHE_POLICY = Object.freeze({
  freshMs: 60_000,
  maxStaleAgeMs: 15 * 60_000,
  retryDelayMs: 10_000,
});

export function createSnapshotCache(load, { now = Date.now, ...overrides } = {}) {
  const { freshMs, maxStaleAgeMs, retryDelayMs } = { ...MATCHES_CACHE_POLICY, ...overrides };
  const freshLifetimeMs = Math.min(freshMs, maxStaleAgeMs);
  let snapshot;
  let pending;
  let failure;

  function result(state) {
    const age = Math.max(0, now() - snapshot.updatedAt);
    return {
      ...snapshot,
      state,
      cdnSeconds: state === 'STALE' ? 0 : Math.max(0, Math.floor((freshLifetimeMs - age) / 1000)),
    };
  }

  function fallback(error) {
    if (snapshot && now() < snapshot.updatedAt + maxStaleAgeMs) return result('STALE');
    throw error;
  }

  return async function getSnapshot() {
    if (snapshot && now() < snapshot.updatedAt + freshLifetimeMs) return result('HIT');
    if (failure && now() < failure.retryAt) return fallback(failure.error);

    if (!pending) {
      const state = snapshot ? 'REFRESH' : 'MISS';
      // One shared operation owns the refresh. Client disconnects do not cancel it.
      pending = Promise.resolve().then(load).then((data) => {
        snapshot = { data, updatedAt: now() };
        failure = undefined;
        return state;
      }, (error) => {
        failure = { error, retryAt: now() + retryDelayMs };
        throw error;
      }).finally(() => {
        pending = undefined;
      });
    }

    try {
      return result(await pending);
    } catch (error) {
      return fallback(error);
    }
  };
}
