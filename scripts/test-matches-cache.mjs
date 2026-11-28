import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMatchesHandler } from '../api/matches.js';
import { fixtureRanges, isMetadataRequest, metadataResponse } from './matches-test-fixtures.mjs';

const env = {
  GOOGLE_SHEET_ID: 'fixture-sheet',
  GOOGLE_SERVICE_ACCOUNT_EMAIL: 'fixture-email',
  GOOGLE_PRIVATE_KEY: 'fixture-key',
};
const start = Date.UTC(2026, 11, 5, 8);

function setup(t) {
  let elapsed = 0;
  let googleCalls = 0;
  let authCalls = 0;
  let authorize = async () => 'fixture-token';
  let sheets = async () => fixture({ score: 0, status: 'LIVE' });
  const fetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = fetch; });
  globalThis.fetch = async (url, options) => {
    if (isMetadataRequest(url)) return metadataResponse();
    googleCalls++;
    assert.match(url, /\/values:batchGet\?/);
    assert.ok(options.signal instanceof AbortSignal);
    assert.equal(options.signal.aborted, false);
    return sheets();
  };
  const handler = createMatchesHandler({
    env,
    authorize: async () => { authCalls++; return authorize(); },
    cacheOptions: { now: () => start + elapsed },
  });

  function request(method = 'GET') {
    const headers = new Map();
    const request = { method, signal: AbortSignal.abort() };
    const response = {
      setHeader: (name, value) => headers.set(name, value),
      end: (body) => { response.body = JSON.parse(body); },
    };
    const complete = handler(request, response).then(() => ({
      status: response.statusCode, body: response.body, headers,
    }));
    return { complete, disconnect: () => { response.destroyed = true; } };
  }

  return {
    request,
    get: () => request().complete,
    advance: (ms) => { elapsed += ms; },
    sheets: (next) => { sheets = next; },
    authorize: (next) => { authorize = next; },
    counts: () => ({ sheets: googleCalls, auth: authCalls }),
  };
}

function fixture({ score, status } = {}) {
  const rows = status ? [
    [['a', 'Team A'], ['b', 'Team B']],
    [['a', 'p', 'Captain', true]],
    [['M1', 'volleyball', 'a', 'b', 1, '2026-12-05T11:30:00+01:00', 'Group', 'Court A', score, '', status]],
  ] : [[], [], []];
  return Response.json({ valueRanges: fixtureRanges(rows) });
}

function expectCache(response, state, timestamp, cdn) {
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('X-Matches-Cache'), state);
  assert.equal(response.headers.get('X-Matches-Data-Updated-At'), new Date(timestamp).toISOString());
  assert.equal(response.headers.get('X-Matches-Stale'), String(state === 'STALE'));
  assert.equal(response.headers.get('Cache-Control'), state === 'STALE' ? 'no-store' : 'public, max-age=0, must-revalidate');
  assert.equal(response.headers.get('Vercel-CDN-Cache-Control'), cdn ? `public, s-maxage=${cdn}, must-revalidate` : 'no-store');
}

function expectError(response, status, error) {
  assert.equal(response.status, status);
  assert.deepEqual(response.body, { error });
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.equal(response.headers.get('Vercel-CDN-Cache-Control'), 'no-store');
  assert.equal(response.headers.has('X-Matches-Data-Updated-At'), false);
}

test('cold load, remaining CDN lifetime, expiry, populated refresh and empty-cache hit', async (t) => {
  const local = setup(t);
  const first = await local.get();
  expectCache(first, 'MISS', start, 60);
  assert.equal(first.body[0].scoreA, 0);
  local.advance(12_100);
  expectCache(await local.get(), 'HIT', start, 47);
  local.advance(47_899);
  expectCache(await local.get(), 'HIT', start, 0);
  assert.deepEqual(local.counts(), { sheets: 1, auth: 1 });
  local.sheets(async () => fixture({ score: 8, status: 'FINISHED' }));
  local.advance(1);
  const refresh = await local.get();
  expectCache(refresh, 'REFRESH', start + 60_000, 60);
  assert.equal(refresh.body[0].scoreA, 8);
  assert.equal(refresh.body[0].status, 'FINISHED');
  local.advance(60_000);
  local.sheets(async () => fixture());
  const empty = await local.get();
  expectCache(empty, 'REFRESH', start + 120_000, 60);
  assert.deepEqual(empty.body, []);
  const hit = await local.get();
  expectCache(hit, 'HIT', start + 120_000, 60);
  assert.deepEqual(hit.body, []);
  assert.deepEqual(local.counts(), { sheets: 3, auth: 3 });
});

test('concurrent cold and expired requests coalesce, including after a disconnect', async (t) => {
  const local = setup(t);
  let release;
  local.sheets(() => new Promise((resolve) => { release = resolve; }));
  const first = local.request();
  const second = local.get();
  await new Promise(setImmediate);
  first.disconnect();
  assert.deepEqual(local.counts(), { sheets: 1, auth: 1 });
  release(fixture());
  await first.complete;
  expectCache(await second, 'MISS', start, 60);

  local.advance(60_000);
  const requests = Array.from({ length: 5 }, () => local.get());
  await new Promise(setImmediate);
  assert.deepEqual(local.counts(), { sheets: 2, auth: 2 });
  release(fixture());
  for (const result of await Promise.all(requests)) expectCache(result, 'REFRESH', start + 60_000, 60);
});

test('stale fallback, retry backoff, hard maximum age and recovery keep last valid data', async (t) => {
  const local = setup(t);
  const valid = (await local.get()).body;
  local.advance(60_000);
  local.sheets(async () => new Response('fixture-secret', { status: 429 }));
  for (const response of await Promise.all([local.get(), local.get(), local.get()])) {
    expectCache(response, 'STALE', start, 0);
    assert.deepEqual(response.body, valid);
  }
  local.advance(9_999);
  expectCache(await local.get(), 'STALE', start, 0);
  assert.deepEqual(local.counts(), { sheets: 2, auth: 2 });

  local.advance(1);
  local.sheets(async () => Response.json({ valueRanges: ['invalid'] }));
  const invalid = await local.get();
  expectCache(invalid, 'STALE', start, 0);
  assert.deepEqual(invalid.body, valid);
  local.advance(829_999);
  local.authorize(async () => { throw new Error('fixture-secret'); });
  expectCache(await local.get(), 'STALE', start, 0);
  local.advance(1);
  expectError(await local.get(), 502, 'Matches service could not authenticate with Google');
  assert.deepEqual(local.counts(), { sheets: 3, auth: 4 });

  local.advance(10_000);
  local.authorize(async () => 'fixture-token');
  local.sheets(async () => fixture({ score: 2, status: 'FINISHED' }));
  const recovered = await local.get();
  expectCache(recovered, 'REFRESH', start + 910_000, 60);
  assert.equal(recovered.body[0].scoreA, 2);
  assert.deepEqual(local.counts(), { sheets: 4, auth: 5 });
});

test('cold errors are sanitized, backed off and never turned into empty success', async (t) => {
  const local = setup(t);
  expectError(await local.request('POST').complete, 405, 'Method not allowed');
  local.sheets(async () => new Response('fixture-secret', { status: 503 }));
  expectError(await local.get(), 502, 'Matches service could not retrieve Google Sheets data');
  expectError(await local.get(), 502, 'Matches service could not retrieve Google Sheets data');
  assert.deepEqual(local.counts(), { sheets: 1, auth: 1 });

  local.advance(10_000);
  local.sheets(async () => Response.json({ valueRanges: [] }));
  expectError(await local.get(), 502, 'Matches spreadsheet data is invalid');
  local.advance(10_000);
  local.sheets(async () => fixture());
  expectCache(await local.get(), 'MISS', start + 20_000, 60);
  assert.deepEqual(local.counts(), { sheets: 3, auth: 3 });
});
