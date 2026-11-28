import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMatchesStore } from '../src/components/Matches/matches-store.js';
import { getMatchesSnapshot } from '../src/data/matches.js';

const epoch = Date.UTC(2026, 11, 5, 10);
const flush = () => new Promise(setImmediate);
const data = (updatedAt, matches = [], serverStale = false) => ({ matches, updatedAt, serverStale });

function harness(provider) {
  let time = epoch;
  let id = 0;
  const timers = new Map();
  const visibility = new EventTarget();
  visibility.visibilityState = 'visible';
  const network = new EventTarget();
  const calls = [];
  let eventListeners = 0;
  for (const target of [visibility, network]) {
    const add = target.addEventListener.bind(target);
    const remove = target.removeEventListener.bind(target);
    target.addEventListener = (...args) => { eventListeners++; add(...args); };
    target.removeEventListener = (...args) => { eventListeners--; remove(...args); };
  }
  const store = createMatchesStore(({ signal }) => {
    calls.push(signal);
    return provider(time, signal);
  }, {
    now: () => time, visibility, network,
    setTimer: (fn, delay) => { timers.set(++id, { fn, at: time + delay }); return id; },
    clearTimer: (key) => timers.delete(key),
  });

  async function advance(ms) {
    const end = time + ms;
    for (;;) {
      const next = [...timers].filter(([, timer]) => timer.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) break;
      const [key, timer] = next;
      timers.delete(key);
      time = timer.at;
      timer.fn();
      await flush();
    }
    time = end;
  }

  return {
    ...store, calls, advance,
    resources: () => ({ timers: timers.size, listeners: eventListeners }),
    visible: (value) => {
      visibility.visibilityState = value ? 'visible' : 'hidden';
      visibility.dispatchEvent(new Event('visibilitychange'));
    },
    reconnect: () => network.dispatchEvent(new Event('online')),
  };
}

test('fetches immediately and polls once at 60 seconds across two consumers, including empty to populated', async () => {
  const one = { matchId: '1' };
  const store = harness((time) => data(time, time === epoch ? [] : [one]));
  const unsubscribe = store.subscribe(() => {});
  store.subscribe(() => {});
  await flush();
  assert.equal(store.calls.length, 1);
  assert.equal(store.getSnapshot().loading, false);
  assert.deepEqual(store.getSnapshot().matches, []);
  await store.advance(59_999);
  assert.equal(store.calls.length, 1);
  await store.advance(1);
  assert.equal(store.calls.length, 2);
  assert.deepEqual(store.getSnapshot().matches, [one]);
  unsubscribe();
  assert.equal(store.resources().listeners, 2);
});

test('coalesces a Strict Mode resubscription and cancels an abandoned request and all resources', async () => {
  const resolvers = [];
  const store = harness(() => new Promise((resolve) => resolvers.push(resolve)));
  const first = store.subscribe(() => {});
  first();
  const second = store.subscribe(() => {});
  await flush();
  assert.equal(store.calls.length, 1);
  const shared = store.refresh();
  assert.equal(store.refresh(), shared);
  await store.advance(90_000);
  assert.equal(store.calls.length, 1);
  second();
  await store.advance(0);
  assert.equal(store.calls[0].aborted, true);
  assert.deepEqual(store.resources(), { timers: 0, listeners: 0 });
  store.subscribe(() => {});
  await flush();
  assert.equal(store.calls.length, 2);
  resolvers[1](data(epoch + 90_000, [{ matchId: 'new' }]));
  await flush();
  resolvers[0](data(epoch + 100_000, [{ matchId: 'abandoned' }]));
  await flush();
  assert.equal(store.getSnapshot().matches[0].matchId, 'new');
});

test('pauses when hidden, refreshes on overdue visibility and reconnect, and rejects an older CDN snapshot', async () => {
  let older = false;
  const store = harness((time) => data(older ? epoch : time));
  store.subscribe(() => {});
  await flush();
  store.visible(false);
  store.reconnect();
  await store.advance(90_000);
  assert.equal(store.calls.length, 1);
  store.visible(true);
  await flush();
  assert.equal(store.calls.length, 2);
  assert.equal(store.getSnapshot().updatedAt, epoch + 90_000);
  older = true;
  store.reconnect();
  await flush();
  assert.equal(store.calls.length, 3);
  assert.equal(store.getSnapshot().updatedAt, epoch + 90_000);
});

test('retains data during failure, labels server and local staleness, expires at 15 minutes and recovers', async () => {
  let mode = 'initial';
  const retained = [{ matchId: 'retained' }];
  const store = harness((time) => {
    if (mode === 'error') throw new Error('offline');
    if (mode === 'stale') return data(epoch, retained, true);
    return data(time, retained);
  });
  store.subscribe(() => {});
  await flush();
  mode = 'error';
  await store.advance(60_000);
  assert.equal(store.getSnapshot().refreshError.message, 'offline');
  assert.equal(store.getSnapshot().loading, false);
  assert.equal(store.getSnapshot().matches, retained);
  store.refresh();
  assert.equal(store.calls.length, 2);
  mode = 'stale';
  await store.advance(10_000);
  assert.equal(store.calls.length, 3);
  assert.equal(store.getSnapshot().serverStale, true);
  assert.equal(store.getSnapshot().refreshError, null);
  await store.advance(50_000);
  assert.equal(store.getSnapshot().locallyStale, true);
  await store.advance(779_999);
  assert.equal(store.getSnapshot().expired, false);
  await store.advance(1);
  assert.equal(store.getSnapshot().expired, true);
  assert.equal(store.getSnapshot().updatedAt, epoch);
  mode = 'fresh';
  store.reconnect();
  await flush();
  assert.equal(store.getSnapshot().expired, false);
  assert.equal(store.getSnapshot().serverStale, false);
});

test('accepts injected arrays and conservatively ages missing metadata without inventing a timestamp', async () => {
  const store = harness(() => []);
  store.subscribe(() => {});
  await flush();
  await store.advance(900_000);
  assert.equal(store.getSnapshot().updatedAt, null);
  assert.equal(store.getSnapshot().expired, true);
});

test('parses API metadata and ignores malformed timestamps and cache labels', async (t) => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  globalThis.fetch = async () => Response.json([], { headers: {
    'X-Matches-Data-Updated-At': new Date(epoch).toISOString(),
    'X-Matches-Cache': 'STALE',
    'X-Matches-Stale': 'true',
  } });
  assert.deepEqual(await getMatchesSnapshot(), { matches: [], updatedAt: epoch, cache: 'STALE', serverStale: true });
  globalThis.fetch = async () => Response.json([], { headers: {
    'X-Matches-Data-Updated-At': 'tomorrow',
    'X-Matches-Cache': 'other',
    'X-Matches-Stale': 'maybe',
  } });
  assert.deepEqual(await getMatchesSnapshot(), { matches: [], updatedAt: null, cache: null, serverStale: false });
});
