import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServer } from 'vite';

test('Google Sheets adapter with simulated API responses', async (t) => {
  const vite = await createServer({
    server: { middlewareMode: true, hmr: false, watch: null },
    define: {
      'import.meta.env.VITE_SHEET_ID': JSON.stringify('fixture-sheet'),
      'import.meta.env.VITE_SHEETS_API_KEY': JSON.stringify('fixture-key'),
      'import.meta.env.VITE_USE_MOCK_MATCHES': JSON.stringify('false'),
    },
  });
  const originalFetch = globalThis.fetch;
  t.after(async () => {
    globalThis.fetch = originalFetch;
    await vite.close();
  });
  const { getMatches, matchTime } = await vite.ssrLoadModule('/src/data/matches.js');
  const ranges = ['Teams!A2:C', 'Players!A2:D', 'Matches!A2:K'];
  const payload = () => ({
    valueRanges: [
      { range: "'Teams'!A2:C1000", values: [[' 10 ', ' Team A ', '/logo.png'], [20, 'Team B']] },
      { range: 'Players!A2:D1000', values: [[10, 1, 'First', false], [10, 'p2', 'Captain', ' true '], [10, 'p3', 'Also captain', true], [10, 'p4', 'Third', 'FALSE'], [10, 'p5', 'Fourth']] },
      { range: 'Matches!A2:K1000', values: [
        [],
        [101, 'volleyball', 10, '20', '1', 46361 + 11.5 / 24, 'Group', 'Court A', 0, '', ' live '],
        ['M2', 'chess', '20', 10, 2, '2026-12-05T23:30:00Z', 'Final', 'Court B', '2.5', '0', 'FINISHED'],
      ] },
    ],
  });

  await t.test('requests all three ranges and joins canonical IDs and optional fields', async () => {
    const { signal } = new AbortController();
    let requests = 0;
    globalThis.fetch = async (url, options) => {
      requests++;
      const request = new URL(url);
      assert.equal(request.pathname, '/v4/spreadsheets/fixture-sheet/values:batchGet');
      assert.deepEqual(request.searchParams.getAll('ranges'), ranges);
      assert.equal(request.searchParams.get('valueRenderOption'), 'UNFORMATTED_VALUE');
      assert.equal(request.searchParams.has('key'), false);
      assert.equal(options.headers['X-Goog-Api-Key'], 'fixture-key');
      assert.equal(options.signal, signal);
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
    globalThis.fetch = async () => Response.json({ valueRanges: ranges.map((range) => ({ range })) });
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
      [(data) => { data.valueRanges[0].values = ['not a row']; }, /Invalid Sheets rows/],
      [(data) => { data.valueRanges[0].values.push([20, 'Duplicate']); }, /Invalid team/],
      [(data) => { data.valueRanges[1].values[0][0] = 'orphan'; }, /Invalid player/],
      [(data) => { data.valueRanges[1].values[0][3] = 'yes'; }, /Invalid player/],
      ...[[1, 'tennis'], [2, 'unknown'], [4, '3'], [5, '12/05/2026'], [5, '2026-02-30T09:00:00Z'],
        [8, 'oops'], [9, -1], [10, 'unknown']].map(([index, value]) => [
          (data) => { data.valueRanges[2].values[1][index] = value; }, /Invalid match/,
        ]),
    ];
    for (const [mutate, expected] of invalid) {
      const data = payload();
      mutate(data);
      globalThis.fetch = async () => Response.json(data);
      await assert.rejects(getMatches(), expected);
    }
  });
});
