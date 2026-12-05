import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMatchesHandler } from '../api/matches.js';
import { createMatchesStore } from '../src/components/Matches/matches-store.js';
import { getMatchesSnapshot } from '../src/data/matches.js';
import { validateMatches } from '../src/data/matches-contract.js';
import { inspectSheetMatches } from '../server/matches-sheets.js';
import { validateWorkbook } from '../server/matches-validation.js';
import { createSnapshotHandler, createTournamentCache } from '../server/tournament-snapshot.js';
import { runValidation } from './validate-matches.mjs';
import { fixtureRanges, isMetadataRequest, metadataResponse } from './matches-test-fixtures.mjs';

const env = {
  GOOGLE_SHEET_ID: 'fixture-sheet', GOOGLE_SERVICE_ACCOUNT_EMAIL: 'fixture-email', GOOGLE_PRIVATE_KEY: 'fixture-private-key',
};
const authorize = async () => 'fixture-token';

function tournamentRows() {
  const teams = [['001', 'Fictional A', '/logo.png'], ['002', 'Fictional B']];
  const players = [['001', 'p1', 'Fictional Player', true], ['', '', '', false]];
  const matches = ['volleyball', 'basketball', 'futsal', 'badminton', 'chess'].flatMap((sport) =>
    [1, 2].map((day) => [`${sport}-${day}`, sport, '001', '002', day,
      `2026-12-0${day + 4}T10:00:00+01:00`, 'Round', 'Court A', '', '', 'UPCOMING']));
  return [teams, players, matches];
}

test('reports multiple cells without copying raw values and ignores unrelated columns', () => {
  const rows = tournamentRows();
  rows[0][1][2] = 'javascript:privateRawValue';
  rows[0][0][3] = 'unrelated';
  rows[1].push(['unknown', 'privateRawValue', '', 47]);
  const invalid = rows[2][1];
  invalid[0] = rows[2][0][0];
  invalid[3] = 'unknown';
  invalid[5] = 'privateRawValue';
  invalid[8] = -1;
  invalid[10] = 'unknown';
  const report = validateWorkbook({ timezone: 'Europe/Berlin', valueRanges: fixtureRanges(rows) });
  for (const location of ['Players:A4', 'Players:C4', 'Players:D4', 'Matches:A3', 'Matches:D3', 'Matches:F3', 'Matches:K3']) {
    assert.ok(report.issues.some((issue) => issue.severity === 'error' && `${issue.tab}:${issue.cell}` === location), location);
  }
  assert.ok(report.issues.some(({ severity, cell, rule }) => severity === 'feature-error' && cell === 'I3' && rule === 'score'));
  assert.ok(report.issues.some(({ cell, rule }) => cell === 'C3' && rule === 'invalid-logo'));
  assert.ok(report.issues.some(({ rule }) => rule === 'missing-lineup'));
  assert.doesNotMatch(JSON.stringify(report.issues), /privateRawValue|Fictional Player/);
  assert.deepEqual(report.counts, { teams: 2, players: 2, matches: 10 });
  assert.equal(report.matches[0].teamA.id, '001');
  assert.equal(report.matches[0].teamB.logo, undefined);
  assert.equal(report.matches[0].teamA.unrelated, undefined);
});

test('blocks changed, missing or reordered headers and workbook timezone', () => {
  const valueRanges = fixtureRanges(tournamentRows());
  valueRanges[0].values[0][0] = 'id';
  valueRanges[1].values[0].pop();
  const headers = valueRanges[2].values[0];
  [headers[4], headers[5]] = [headers[5], headers[4]];
  const report = validateWorkbook({ timezone: 'UTC', valueRanges });
  assert.deepEqual(report.issues.map(({ rule, tab, cell }) => [rule, tab, cell]), [
    ['timezone', 'Workbook', undefined], ['header', 'Teams', 'A1'], ['header', 'Players', 'D1'],
    ['header', 'Matches', 'E1'], ['header', 'Matches', 'F1'],
  ]);
  assert.equal(report.matches.length, 0);
});

test('validation command distinguishes empty, populated, invalid and credential failures', async () => {
  const lines = [];
  const run = (rows) => runValidation({
    env, authorize, write: (line) => lines.push(line),
    inspect: async () => validateWorkbook({ timezone: 'Europe/Berlin', valueRanges: fixtureRanges(rows) }),
  });
  assert.equal(await run(), 0);
  assert.match(lines.join('\n'), /technically valid empty workbook/);
  assert.match(lines.join('\n'), /0 errors, 0 warnings/);
  lines.length = 0;
  const rows = tournamentRows();
  assert.equal(await run(rows), 0);
  assert.match(lines.join('\n'), /Valid chess matches: day 1 = 1, day 2 = 1/);
  assert.match(lines.join('\n'), /populated schedule passed technical validation/);
  lines.length = 0;
  rows[2][0][10] = 'invalid-secret-value';
  assert.equal(await run(rows), 1);
  assert.match(lines.join('\n'), /ERROR Matches!K2 \(status\) \[status\]/);
  assert.doesNotMatch(lines.join('\n'), /invalid-secret-value|Fictional Player|fixture-private-key|fixture-token/);
  assert.equal(await runValidation({ env: {}, write: () => {} }), 1);
  assert.equal(await runValidation({ env, authorize: () => { throw new Error('fixture-token'); }, write: (line) => lines.push(line) }), 1);
  assert.doesNotMatch(lines.join('\n'), /fixture-token/);
});

test('a hanging Sheets read times out both reads without involving a browser signal', async (t) => {
  const originalFetch = globalThis.fetch;
  const keepAlive = setTimeout(() => {}, 100);
  t.after(() => { clearTimeout(keepAlive); globalThis.fetch = originalFetch; });
  const signals = [];
  globalThis.fetch = async (_url, { signal }) => {
    signals.push(signal);
    return new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    });
  };
  await assert.rejects(inspectSheetMatches({ sheetId: env.GOOGLE_SHEET_ID, token: 'fixture-token', timeoutMs: 5 }), { name: 'TimeoutError' });
  assert.equal(signals.length, 2);
  assert.ok(signals.every((signal) => signal.aborted));
});

test('populated match workflow crosses real validator, API cache and frontend feed', async (t) => {
  let time = Date.UTC(2026, 11, 5, 9);
  let rows = [[], [], []];
  let outage = false;
  let sheetReads = 0;
  let metadataReads = 0;
  let lastResponse;
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  const cache = createTournamentCache({ env, authorize, cacheOptions: { now: () => time } });
  const handlers = new Map(['matches', 'standings'].map(field => [`/api/${field}`, createSnapshotHandler(cache, field)]));
  globalThis.fetch = async (url, options) => {
    if (handlers.has(url)) {
      const headers = new Headers();
      const res = {
        setHeader: (name, value) => headers.set(name, value),
        end: (body) => { lastResponse = new Response(body, { status: res.statusCode, headers }); },
      };
      await handlers.get(url)({ method: 'GET' }, res);
      return lastResponse;
    }
    assert.equal(options.headers.Authorization, 'Bearer fixture-token');
    if (isMetadataRequest(url)) {
      metadataReads++;
      return metadataResponse();
    }
    sheetReads++;
    return outage ? new Response('private upstream message', { status: 503 }) : Response.json({ valueRanges: fixtureRanges(rows) });
  };
  const feed = createMatchesStore(getMatchesSnapshot, { now: () => time, setTimer: () => 0, clearTimer: () => {} });
  feed.subscribe(() => {});
  await feed.refresh();
  assert.deepEqual(feed.getSnapshot().matches, []);
  assert.equal(feed.getSnapshot().loading, false);
  const refresh = async (elapsed = 30_000) => {
    time += elapsed;
    await feed.refresh();
    return feed.getSnapshot();
  };
  const current = () => feed.getSnapshot().matches.find(({ matchId }) => matchId === 'chess-1');

  rows = tournamentRows();
  const populated = await refresh();
  assert.equal(populated.matches.length, 10);
  assert.equal(new Set(populated.matches.map(({ sport, day }) => `${sport}-${day}`)).size, 10);
  assert.equal(current().status, 'UPCOMING');
  assert.equal('scoreA' in current(), false);
  assert.equal(current().teamB.players, undefined);
  const chess = rows[2].find(([id]) => id === 'chess-1');
  chess[8] = 0;
  chess[9] = 0;
  chess[10] = 'LIVE';
  await refresh();
  assert.equal(current().status, 'LIVE');
  assert.equal(current().scoreA, 0);
  chess[8] = 1;
  await refresh();
  assert.equal(current().scoreA, 1);
  chess[8] = 2;
  chess[9] = 1;
  chess[10] = 'FINISHED';
  await refresh();
  assert.equal(current().status, 'FINISHED');
  assert.equal(current().scoreA, 2);
  assert.equal(current().scoreB, 1);

  rows[0][0][2] = '/new-logo.png';
  rows[0][1][2] = 'javascript:private-logo';
  rows[1][0][3] = false;
  rows[1].push(['001', 'p2', 'Fictional Replacement', true]);
  rows[2][0][10] = 'POSTPONED';
  rows[2][0][5] = '2026-12-05T11:15:00+01:00';
  rows[2][0][7] = 'Court B';
  rows[2][1][10] = 'CANCELLED';
  rows[2].push(['new-match', ...rows[2][0].slice(1)]);
  const removedId = rows[2].splice(2, 1)[0][0];
  await refresh();
  assert.equal(current().scoreA, 2);
  assert.equal(current().teamA.logo, '/new-logo.png');
  assert.equal(current().teamB.logo, undefined);
  assert.deepEqual(current().teamA.players.map(({ isCaptain }) => isCaptain), [false, true]);
  const matches = feed.getSnapshot().matches;
  const postponed = matches.find(({ matchId }) => matchId === 'volleyball-1');
  assert.equal(postponed.status, 'POSTPONED');
  assert.equal(postponed.court, 'Court B');
  assert.equal(postponed.scheduledAt, '2026-12-05T11:15:00+01:00');
  assert.equal(matches.find(({ matchId }) => matchId === 'volleyball-2').status, 'CANCELLED');
  assert.ok(matches.some(({ matchId }) => matchId === 'new-match'));
  assert.ok(!matches.some(({ matchId }) => matchId === removedId));

  const lastGood = time;
  chess[8] = -2.5;
  rows[2].find(([id]) => id === 'futsal-1')[8] = 9;
  let state = await refresh();
  assert.equal(lastResponse.status, 200);
  assert.equal(state.serverStale, false);
  assert.ok(state.updatedAt > lastGood);
  assert.equal(current().status, 'FINISHED');
  assert.equal(current().scoreA, undefined);
  assert.notEqual(lastResponse.headers.get('X-Matches-Cache'), 'STALE');
  assert.equal(state.matches.find(({ matchId }) => matchId === 'futsal-1').scoreA, 9);
  const standings = await fetch('/api/standings');
  assert.equal(standings.status, 200);
  assert.equal(standings.headers.get('X-Matches-Data-Updated-At'), new Date(state.updatedAt).toISOString());
  assert.equal(standings.headers.get('X-Matches-Stale'), 'false');
  assert.ok(Array.isArray((await standings.json()).groups));
  chess[8] = 7.5;
  state = await refresh();
  assert.equal(current().scoreA, 7.5);
  assert.equal(state.serverStale, false);
  assert.ok(state.updatedAt > lastGood);
  outage = true;
  state = await refresh();
  assert.equal(state.serverStale, true);
  assert.equal(current().scoreA, 7.5);
  state = await refresh(870_000);
  assert.equal(lastResponse.status, 502);
  assert.equal(state.expired, true);
  assert.ok(state.refreshError);
  assert.equal(current().scoreA, 7.5);
  outage = false;
  rows = [[], [], []];
  state = await refresh();
  assert.equal(state.expired, false);
  assert.equal(state.serverStale, false);
  assert.deepEqual(state.matches, []);
  assert.equal(sheetReads, metadataReads);
});

test('logs actionable, redacted source cells and keeps the public validation response generic', async (t) => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const rows = tournamentRows();
  rows[2][0][0] = 'M01';
  rows[2][0][10] = 'COMPLETED';
  rows[2][0][8] = -2.5;
  rows[1].push(['001', 'p2', '', 'sensitive-string']);
  rows[2].splice(0, 0, []);
  globalThis.fetch = async (url) => isMetadataRequest(url)
    ? metadataResponse()
    : Response.json({ valueRanges: fixtureRanges(rows) });
  const logs = [];
  const handler = createMatchesHandler({ env, authorize, logValidationFailure: (...params) => logs.push(params) });
  let body;
  const res = { setHeader() {}, end(value) { body = JSON.parse(value); } };
  await handler({ method: 'GET' }, res);
  await handler({ method: 'GET' }, res);
  assert.equal(res.statusCode, 502);
  assert.deepEqual(body, { error: 'Matches spreadsheet data is invalid' });
  assert.equal(logs.length, 1, 'Backoff must not repeat the same validation log for each request');
  const [[, details]] = logs;
  const { issues } = JSON.parse(details);
  const status = issues.find(({ rule }) => rule === 'status');
  assert.deepEqual(status, {
    severity: 'error', tab: 'Matches', row: 3, column: 'status', cell: 'K3', rule: 'status',
    message: 'Invalid match: use UPCOMING, LIVE, FINISHED, POSTPONED, or CANCELLED.',
    received: { value: 'COMPLETED', type: 'string' }, matchId: 'M01',
    expected: { value: 'UPCOMING | LIVE | FINISHED | POSTPONED | CANCELLED', type: 'string' },
  });
  assert.deepEqual(issues.find(({ rule }) => rule === 'captain').received, { value: '[redacted]', type: 'string' });
  assert.doesNotMatch(JSON.stringify(logs), /sensitive-string|Fictional Player|fixture-token/);
});

test('validates bounded whole scores and chess half points and preserves blanks', () => {
  function validateScore(value, sport = 'chess') {
    const rows = tournamentRows();
    rows[2][0][1] = sport;
    rows[2][0][8] = value;
    return validateWorkbook({ timezone: 'Europe/Berlin', valueRanges: fixtureRanges(rows) });
  }
  const accepted = [0, 1, 0.5, 2.5, 7.5, 1_000_000];
  for (const expected of accepted) {
    for (const input of [expected, String(expected)]) {
      const result = validateScore(input);
      assert.equal(result.issues.filter(({ severity }) => severity === 'error').length, 0);
      assert.equal(validateMatches(result.matches)[0].scoreA, expected);
    }
  }
  for (const input of ['', ' ', null, undefined]) {
    const result = validateScore(input);
    assert.equal('scoreA' in validateMatches(result.matches)[0], false);
  }
  for (const input of [-1, -0.5, '-2.5', 'not a score', NaN, Infinity, 'Infinity', true, 1_000_001, 1.25, {}]) {
    const result = validateScore(input);
    assert.ok(result.issues.some(({ rule, cell, severity }) => rule === 'score' && cell === 'I2' && severity === 'feature-error'));
    assert.equal(validateMatches(result.matches)[0].scoreA, undefined);
  }
  assert.equal(validateScore(0.5, 'volleyball').matches[0].scoreA, undefined);
  assert.equal(validateScore(1_000_000, 'volleyball').matches[0].scoreA, 1_000_000);
  const [match] = validateScore(2.5).matches;
  for (const scoreA of [-0.5, '2.5', NaN, Infinity]) {
    assert.throws(() => validateMatches([{ ...match, scoreA }]), /Invalid matches response/);
  }
});

test('normalizes the verified Berlin alias and keeps native timestamps identical on both tournament days', () => {
  const values = tournamentRows();
  const excelEpoch = Date.UTC(1899, 11, 30);
  for (const row of values[2]) row[5] = (Date.UTC(2026, 11, row[4] + 4, 10) - excelEpoch) / 86_400_000;
  const validate = (timezone) => validateWorkbook({ timezone, valueRanges: fixtureRanges(values) });
  const berlin = validate('Europe/Berlin');
  const alias = validate('Arctic/Longyearbyen');
  assert.equal(berlin.timezone, 'Europe/Berlin');
  assert.equal(alias.timezone, 'Europe/Berlin');
  assert.equal(alias.timezoneValid, true);
  assert.deepEqual(alias.matches, berlin.matches);
  assert.deepEqual(alias.issues, berlin.issues);
  assert.deepEqual([...new Set(alias.matches.map(({ day, scheduledAt }) => day + ' ' + scheduledAt))], [
    '1 2026-12-05T10:00:00.000+01:00',
    '2 2026-12-06T10:00:00.000+01:00',
  ]);
  const legacy = validateWorkbook({ timezone: 'Europe/Berlin', valueRanges: fixtureRanges() });
  assert.equal(legacy.timezoneValid, true);
  assert.deepEqual(legacy.matches, []);
  for (const zone of ['UTC', 'Africa/Algiers', 'Europe/Paris', 'CET', undefined]) {
    const report = validate(zone);
    assert.equal(report.timezone, null);
    assert.equal(report.timezoneValid, false);
    assert.ok(report.issues.some(({ rule }) => rule === 'timezone'));
  }
});

test('Berlin and the verified alias follow both 2026 daylight-saving transitions', () => {
  const observations = [
    ['2026-03-29T00:59:00Z', 'GMT+01:00'],
    ['2026-03-29T01:00:00Z', 'GMT+02:00'],
    ['2026-10-25T00:59:00Z', 'GMT+02:00'],
    ['2026-10-25T01:00:00Z', 'GMT+01:00'],
  ];
  for (const timeZone of ['Europe/Berlin', 'Arctic/Longyearbyen']) {
    const format = new Intl.DateTimeFormat('en-GB', { timeZone, timeZoneName: 'longOffset' });
    for (const [instant, offset] of observations) {
      assert.equal(format.formatToParts(new Date(instant)).find(({ type }) => type === 'timeZoneName').value, offset);
    }
  }
});
