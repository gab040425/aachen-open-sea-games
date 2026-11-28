import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMatchesHandler } from '../api/matches.js';
import { authorizeSheets } from '../server/google-sheets-auth.js';
import { fetchSheetMatches } from '../server/matches-sheets.js';
import { matchTime } from '../src/data/matches.js';
import { fixtureRanges, isMetadataRequest, metadataResponse, testRanges as ranges } from './matches-test-fixtures.mjs';

const env = {
  GOOGLE_SHEET_ID: 'fixture-sheet',
  GOOGLE_SERVICE_ACCOUNT_EMAIL: 'fixture-email',
  GOOGLE_PRIVATE_KEY: 'fixture-key-line1\\nfixture-key-line2',
};

async function request(handler, method = 'GET') {
  const headers = new Map();
  const response = { setHeader: (name, value) => headers.set(name, value), end: (body) => { response.body = JSON.parse(body); } };
  await handler({ method }, response);
  return { status: response.statusCode, body: response.body, headers };
}

test('Sheets adapter and serverless API with simulated Google responses', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  const getMatches = (options) => fetchSheetMatches({ sheetId: env.GOOGLE_SHEET_ID, token: 'fixture-token', ...options });
  const payload = () => ({
    valueRanges: fixtureRanges([[[' 10 ', ' Team A ', '/logo.png'], [20, 'Team B']], [['', '', '', false], [10, 1, 'First', false], [10, 'p2', 'Captain', ' true '], [10, 'p3', 'Also captain', true], [10, 'p4', 'Third', 'FALSE'], [10, 'p5', 'Fourth']], [
        [],
        [101, 'volleyball', 10, '20', '1', 46361 + 11.5 / 24, 'Group', 'Court A', 0, '', ' live '],
        ['M2', 'chess', '20', 10, 2, '2026-12-05T23:30:00Z', 'Final', 'Court B', '2.5', '0', 'FINISHED'],
      ]]),
  });

  await t.test('requests all three ranges and joins canonical IDs and optional fields', async () => {
    const { signal } = new AbortController();
    let requests = 0;
    globalThis.fetch = async (url, options) => {
      if (isMetadataRequest(url)) {
        assert.equal(new URL(url).searchParams.get('fields'), 'properties(timeZone)');
        assert.equal(options.headers.Authorization, 'Bearer fixture-token');
        return metadataResponse();
      }
      requests++;
      const request = new URL(url);
      assert.equal(request.pathname, '/v4/spreadsheets/fixture-sheet/values:batchGet');
      assert.deepEqual(request.searchParams.getAll('ranges'), ranges);
      assert.equal(request.searchParams.get('valueRenderOption'), 'UNFORMATTED_VALUE');
      assert.equal(request.searchParams.has('key'), false);
      assert.equal(options.headers.Authorization, 'Bearer fixture-token');
      assert.ok(options.signal instanceof AbortSignal);
      assert.equal(options.signal.aborted, false);
      return Response.json(payload());
    };
    const [first, second] = await getMatches({ signal });
    assert.equal(requests, 1);
    assert.deepEqual(first, {
      matchId: '101', sport: 'volleyball', day: 1, scheduledAt: '2026-12-05T11:30:00.000+01:00',
      stage: 'Group', court: 'Court A', scoreA: 0, status: 'LIVE',
      teamA: { id: '10', name: 'Team A', logo: '/logo.png', players: [
        { id: '1', name: 'First', isCaptain: false },
        { id: 'p2', name: 'Captain', isCaptain: true },
        { id: 'p3', name: 'Also captain', isCaptain: true },
        { id: 'p4', name: 'Third', isCaptain: false },
        { id: 'p5', name: 'Fourth', isCaptain: false },
      ] },
      teamB: { id: '20', name: 'Team B' },
    });
    assert.equal(second.teamA, first.teamB);
    assert.equal(second.teamB, first.teamA);
    assert.equal(second.scoreA, 2.5);
    assert.equal(second.scoreB, 0);
    assert.equal(second.day, 2);
    assert.equal(matchTime(second.scheduledAt), '00:30');
  });

  await t.test('accepts empty tabs and rejects HTTP errors and invalid JSON', async () => {
    globalThis.fetch = async (url) => isMetadataRequest(url) ? metadataResponse() : Response.json({ valueRanges: fixtureRanges() });
    assert.deepEqual(await getMatches(), []);
    globalThis.fetch = async () => new Response(null, { status: 403 });
    await assert.rejects(getMatches(), /Sheets request failed: 403/);
    globalThis.fetch = async () => new Response('{broken');
    await assert.rejects(getMatches(), SyntaxError);
  });

  await t.test('aborts before fetch and during a request', async () => {
    const controller = new AbortController();
    controller.abort();
    globalThis.fetch = async () => assert.fail('Fetch should never be called');
    await assert.rejects(getMatches({ signal: controller.signal }), { name: 'AbortError' });
    const pending = new AbortController();
    globalThis.fetch = async (_url, { signal }) => {
      assert.equal(signal.aborted, false);
      pending.abort();
      return Response.json(payload());
    };
    await assert.rejects(getMatches({ signal: pending.signal }), { name: 'AbortError' });
  });

  await t.test('rejects incomplete ranges, malformed cells and invalid references and values', async () => {
    const invalid = [
      [(data) => data.valueRanges.pop(), /three Sheets ranges/],
      [(data) => { data.valueRanges[0].range = 'Wrong!A2:C'; }, /unexpected Sheets range/],
      [(data) => { data.valueRanges[0].range = 'Teams!B2:D1000'; }, /unexpected Sheets range/],
      [(data) => { data.valueRanges[0].values.push('not a row'); }, /Invalid Sheets rows/],
      [(data) => { data.valueRanges[0].values.push([20, 'Duplicate']); }, /Invalid team/],
      [(data) => { data.valueRanges[1].values[2][0] = 'orphan'; }, /Invalid player/],
      [(data) => { data.valueRanges[1].values[2][3] = 'yes'; }, /Invalid player/],
      ...[[1, 'tennis'], [2, 'unknown'], [4, '3'], [4, 2], [5, '2026-12-04T10:00:00Z'], [5, '12/05/2026'], [5, '2026-02-30T09:00:00Z'],
        [8, 'oops'], [9, -1], [10, 'unknown']].map(([index, value]) => [
          (data) => { data.valueRanges[2].values[2][index] = value; }, /Invalid match/,
        ]),
    ];
    for (const [mutate, expected] of invalid) {
      const data = payload();
      mutate(data);
      globalThis.fetch = async (url) => isMetadataRequest(url) ? metadataResponse() : Response.json(data);
      await assert.rejects(getMatches(), expected);
    }
  });
  await t.test('authenticates with a normalized key and read-only scope, then serves normalized JSON', async () => {
    class FakeJWT {
      constructor({ email, key, scopes }) {
        assert.equal(email, env.GOOGLE_SERVICE_ACCOUNT_EMAIL);
        assert.equal(key, 'fixture-key-line1\nfixture-key-line2');
        assert.deepEqual(scopes, ['https://www.googleapis.com/auth/spreadsheets.readonly']);
      }
      async authorize() { return { access_token: 'fixture-token' }; }
    }
    globalThis.fetch = async (url, { headers }) => {
      assert.equal(headers.Authorization, 'Bearer fixture-token');
      return isMetadataRequest(url) ? metadataResponse() : Response.json(payload());
    };
    for (const privateKey of [env.GOOGLE_PRIVATE_KEY, 'fixture-key-line1\r\nfixture-key-line2']) {
      const handler = createMatchesHandler({
        env: { ...env, GOOGLE_PRIVATE_KEY: privateKey },
        authorize: (config) => authorizeSheets(config, FakeJWT),
        cacheOptions: { now: () => 0 },
      });
      const { status, body, headers } = await request(handler);
      assert.equal(status, 200);
      assert.equal(headers.get('Cache-Control'), 'public, max-age=0, must-revalidate');
      assert.equal(headers.get('Vercel-CDN-Cache-Control'), 'public, s-maxage=60, must-revalidate');
      assert.deepEqual(body, await getMatches());
      assert.doesNotMatch(JSON.stringify(body), /fixture-(?:key|token|email|sheet)|valueRanges/);
    }
  });

  await t.test('rejects unsupported methods and missing configuration without contacting Google', async () => {
    const handler = createMatchesHandler({ env: {}, authorize: () => assert.fail('Unexpected authentication') });
    const method = await request(handler, 'POST');
    assert.equal(method.status, 405);
    assert.equal(method.headers.get('Allow'), 'GET');
    const missing = await request(handler);
    assert.equal(missing.status, 503);
    assert.deepEqual(missing.body, { error: 'Matches service is not configured' });
  });

  await t.test('sanitizes authentication, upstream and malformed-data errors', async () => {
    const authError = await request(createMatchesHandler({ env, authorize: async () => { throw new Error('fixture-secret'); } }));
    assert.equal(authError.status, 502);
    assert.deepEqual(authError.body, { error: 'Matches service could not authenticate with Google' });
    let now = 0;
    const handler = createMatchesHandler({ env, authorize: async () => 'fixture-token', cacheOptions: { now: () => now } });
    globalThis.fetch = async () => new Response('fixture-secret', { status: 403 });
    const upstream = await request(handler);
    assert.equal(upstream.status, 502);
    assert.deepEqual(upstream.body, { error: 'Matches service could not retrieve Google Sheets data' });
    now += 10_000;
    globalThis.fetch = async (url) => isMetadataRequest(url) ? metadataResponse() : Response.json({ valueRanges: ['fixture-secret'] });
    const invalid = await request(handler);
    assert.equal(invalid.status, 502);
    assert.deepEqual(invalid.body, { error: 'Matches spreadsheet data is invalid' });
  });
});
