export const MATCHES_REFRESH_INTERVAL_MS = 30_000;
export const MATCHES_MAX_AGE_MS = 15 * 60_000;
const STALE_WARNING_MS = 120_000;
const TIMESTAMP_CLOCK_SKEW_MS = 60_000;
const RETRY_BACKOFF_MS = 10_000;
const REQUEST_TIMEOUT_MS = 25_000;

export const INITIAL_FEED_STATE = {
  loading: true, error: null, refreshing: false, refreshError: null,
  updatedAt: null, cache: null, serverStale: false, locallyStale: false, expired: false,
};
export const INITIAL_MATCHES_STATE = { ...INITIAL_FEED_STATE, matches: [] };

export function createMatchesStore(provider, {
  now = Date.now,
  setTimer = setTimeout,
  clearTimer = clearTimeout,
  visibility = globalThis.document,
  network = globalThis.window,
  intervalMs = MATCHES_REFRESH_INTERVAL_MS,
  maxAgeMs = MATCHES_MAX_AGE_MS,
  dataKey = 'matches',
  initialState = INITIAL_MATCHES_STATE,
} = {}) {
  let state = initialState;
  let snapshot;
  let pending;
  let completedAt;
  let retryAt;
  let timer;
  let teardown;
  let active = false;
  const listeners = new Set();
  const visible = () => visibility?.visibilityState !== 'hidden';

  function publish(changes = {}) {
    const age = snapshot ? now() - snapshot.ageBase : 0;
    const locallyStale = Boolean(snapshot && !snapshot.mock && age >= STALE_WARNING_MS);
    const expired = Boolean(snapshot && !snapshot.mock && age >= maxAgeMs);
    const next = { ...state, ...changes, locallyStale, expired };
    if (Object.keys(next).every((key) => Object.is(next[key], state[key]))) return;
    state = next;
    for (const listener of listeners) listener();
  }

  function schedule() {
    clearTimer(timer);
    if (!active) return;
    const deadlines = [];
    if (!visible()) {
      if (pending && !pending.controller.signal.aborted) {
        timer = setTimer(onVisible, Math.max(0, pending.deadline - now()));
      }
      return;
    }
    if (pending && !pending.controller.signal.aborted) deadlines.push(pending.deadline);
    if (!pending && !snapshot?.mock) deadlines.push(Math.max((completedAt ?? now()) + intervalMs, retryAt ?? 0));
    if (!pending && retryAt !== undefined) deadlines.push(retryAt);
    if (snapshot && !snapshot.mock) {
      for (const offset of [STALE_WARNING_MS, maxAgeMs]) {
        if (snapshot.ageBase + offset > now()) deadlines.push(snapshot.ageBase + offset);
      }
    }
    if (deadlines.length) timer = setTimer(onVisible, Math.max(0, Math.min(...deadlines) - now()));
  }

  function refresh() {
    if (pending) return pending.task;
    if (!active) return;
    const failed = state.error || state.refreshError || state.serverStale;
    if (failed && now() - completedAt < RETRY_BACKOFF_MS) {
      retryAt = completedAt + RETRY_BACKOFF_MS;
      schedule();
      return;
    }
    retryAt = undefined;
    const request = { controller: new AbortController(), deadline: now() + REQUEST_TIMEOUT_MS };
    const { signal } = request.controller;
    pending = request;

    let onAbort;
    const aborted = new Promise((_resolve, reject) => {
      onAbort = () => reject(signal.reason);
      signal.addEventListener('abort', onAbort, { once: true });
    });
    const retrieval = Promise.resolve().then(() => {
      signal.throwIfAborted();
      return provider({ signal });
    });
    request.task = Promise.race([retrieval, aborted]).then((result) => {
      if (pending !== request) return;
      const data = Array.isArray(result) ? { [dataKey]: result } : result;
      if (data?.[dataKey] == null || (dataKey === 'matches' && !Array.isArray(data.matches))) {
        throw new Error('Invalid tournament snapshot');
      }
      const stamp = Number.isFinite(data.updatedAt) && data.updatedAt <= now() + TIMESTAMP_CLOCK_SKEW_MS
        ? data.updatedAt : null;
      // A regional CDN may replay an older snapshot after a newer one was accepted.
      if (stamp !== null && snapshot?.updatedAt != null && stamp < snapshot.updatedAt) return;
      snapshot = {
        data: data[dataKey],
        updatedAt: stamp ?? snapshot?.updatedAt ?? null,
        ageBase: stamp ?? snapshot?.ageBase ?? now(),
        mock: data.mock === true,
      };
      publish({
        [dataKey]: snapshot.data, updatedAt: snapshot.updatedAt,
        cache: data.cache ?? null, serverStale: data.serverStale === true,
        loading: false, error: null, refreshError: null,
      });
    }).catch((error) => {
      if (pending !== request) return;
      publish(snapshot ? { refreshError: error } : { loading: false, error });
    }).finally(() => {
      signal.removeEventListener('abort', onAbort);
      if (pending !== request) return;
      pending = undefined;
      completedAt = now();
      publish({ refreshing: false });
      schedule();
    });
    publish(snapshot ? { refreshing: true } : { loading: true });
    schedule();
    return request.task;
  }

  function onVisible() {
    if (pending && now() >= pending.deadline && !pending.controller.signal.aborted) {
      pending.controller.abort(new DOMException('Matches request timed out', 'TimeoutError'));
    }
    if (!visible()) {
      schedule();
      return;
    }
    publish();
    if ((retryAt !== undefined && now() >= retryAt) ||
        (!snapshot?.mock && (completedAt === undefined || now() >= completedAt + intervalMs))) refresh();
    schedule();
  }

  function onOnline() {
    if (visible() && !snapshot?.mock) refresh();
  }

  function subscribe(listener) {
    clearTimer(teardown);
    listeners.add(listener);
    if (!active) {
      active = true;
      visibility?.addEventListener('visibilitychange', onVisible);
      network?.addEventListener('online', onOnline);
      publish();
      if ((!snapshot && completedAt === undefined) || (visible() && (!snapshot || state.expired))) refresh();
      else onVisible();
    }
    return () => {
      listeners.delete(listener);
      if (listeners.size) return;
      // React can unsubscribe and resubscribe during Strict Mode and route swaps.
      teardown = setTimer(() => {
        active = false;
        clearTimer(timer);
        visibility?.removeEventListener('visibilitychange', onVisible);
        network?.removeEventListener('online', onOnline);
        const abandoned = pending;
        pending = undefined;
        retryAt = undefined;
        abandoned?.controller.abort();
        if (!snapshot && !state.error) completedAt = undefined;
        publish({ refreshing: false });
      }, 0);
    };
  }

  return { subscribe, getSnapshot: () => state, refresh };
}
