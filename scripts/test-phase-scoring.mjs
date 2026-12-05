import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inspectSheetMatches } from '../server/matches-sheets.js';
import { resolveMatchReferees } from '../server/match-referees.js';
import { parsePhaseData, PHASE_TABS, MATCH_EXTENSIONS } from '../server/phase-scoring.js';
import { calculateStandings } from '../server/standings.js';
import { createSnapshotHandler, createTournamentCache } from '../server/tournament-snapshot.js';
import { validateMatches } from '../src/data/matches-contract.js';
import { fixtureRanges } from './matches-test-fixtures.mjs';
import { runValidation } from './validate-matches.mjs';

const teamIds = ['A', 'B', 'C', 'D', 'E', 'F'];
const teams = new Map(teamIds.map((id) => [id, { id, name: id }]));
const match = (matchId, sport, a, b, scoreA, scoreB, status = 'FINISHED') => ({
  matchId, sport, teamA: teams.get(a), teamB: teams.get(b), day: 1, scheduledAt: '2026-12-05T10:00:00+01:00',
  stage: 'Fixture', court: 'Court', scoreA, scoreB, status,
});
const columns = ['match_id', 'sport', 'teamA_id', 'teamB_id', 'day', 'scheduled_at', 'stage', 'court', 'score_A', 'score_B', 'status'];
function sheetMatch(m, stage = 'GROUP', division = 'open', group = 'A', winner = '') {
  return [m.matchId, m.sport, m.teamA.id, m.teamB.id, m.day, m.scheduledAt, stage, m.court, m.scoreA, m.scoreB, m.status, division, group, winner];
}
const group = (sport, division = 'open', ids = teamIds) => ids.map((id) => [sport, division, 'A', id]);
function process(matches, rows, { groups = [], sets = [], ties = [] } = {}) {
  const phase = parsePhaseData({
    matches, teamIds,
    matchRows: [[...columns, ...MATCH_EXTENSIONS], ...rows],
    tabs: { Groups: [PHASE_TABS.Groups, ...groups], MatchSets: [PHASE_TABS.MatchSets, ...sets], StandingTieBreaks: [[...PHASE_TABS.StandingTieBreaks, 'reason'], ...ties] },
  });
  const result = calculateStandings(phase, teams);
  return { ...phase, standings: result.standings.groups, issues: [...phase.issues, ...result.issues] };
}

test('volleyball draws, finals and derived point difference; badminton categories and score units', () => {
  const vb = match('vb', 'volleyball', 'A', 'B', null, null);
  const vbFinal = match('vb-final', 'volleyball', 'A', 'B', null, null);
  const bd = match('bd', 'badminton', 'A', 'B', 99, 99);
  const bdFinal = match('bd-final', 'badminton', 'A', 'B', null, null);
  const mixed = match('mixed', 'badminton', 'A', 'C', null, null);
  const finished = (id, scores) => scores.map(([a, b], i) => [id, i + 1, a, b]);
  const result = process([vb, vbFinal, bd, bdFinal, mixed], [
    sheetMatch(vb), sheetMatch(vbFinal, 'FINAL', 'open', ''),
    sheetMatch(bd, 'GROUP', 'mens-doubles'), sheetMatch(bdFinal, 'QUARTERFINAL', 'mens-doubles', ''),
    sheetMatch(mixed, 'GROUP', 'mixed-doubles'),
  ], {
    groups: [...group('volleyball'), ...group('badminton', 'mens-doubles'), ...group('badminton', 'mixed-doubles')],
    sets: [...finished('vb', [[15, 11], [12, 15]]),
      ...finished('vb-final', [[20, 12], [12, 20], [20, 12], [10, 20], [15, 12]]),
      ...finished('bd', [[30, 24]]), ...finished('bd-final', [[30, 29], [18, 21], [23, 21]]),
      ...finished('mixed', [[26, 26]])],
  });
  assert.deepEqual(result.matches.map(({ scoreA, scoreB }) => [scoreA, scoreB]), [[1, 1], [3, 2], [30, 24], [2, 1], [26, 26]]);
  assert.deepEqual(result.matches.map(({ scoring }) => scoring.winnerId), [undefined, 'A', 'A', 'A', undefined]);
  assert.ok(result.issues.some(({ rule }) => rule === 'legacy-score-conflict'));
  assert.equal(result.issues.filter(({ severity }) => severity === 'feature-error').length, 0);
  assert.equal(result.standings.find(({ sport }) => sport === 'volleyball').rows[0].points, 1);
  assert.equal([...result.groups.values()].find(({ sport }) => sport === 'volleyball').games[0].pointDifference, 1);
  for (const [division, points] of [['mens-doubles', 3], ['mixed-doubles', 1]]) {
    const table = result.standings.find(({ competitionKey }) => competitionKey === division);
    assert.equal(table.rows[0].points, points);
    assert.ok(table.rows.some(({ played }) => played === 0));
    assert.ok(table.rows.every(({ qualification }) => !qualification.confirmed));
  }
  validateMatches(result.matches);
});

test('finished volleyball uses the PIC’s recorded sets even when time limits shorten play', () => {
  const cases = [
    ['GROUP', [[0, 0]], [0, 0], undefined],
    ['GROUP', [[1, 0]], [1, 0], 'A'],
    ['SEMIFINAL', [[4, 3]], [1, 0], 'A'],
    ['SEMIFINAL', [[2, 1], [1, 0], [1, 2]], [2, 1], 'A'],
    ['FINAL', [[55, 54], [3, 3]], [1, 0], 'A'],
    ['FINAL', [[0, 1], [1, 0], [2, 2]], [1, 1], undefined],
    ['FINAL', [[0, 1], [1, 0], [2, 2]], [1, 1], 'B', 'B'],
  ];
  for (const [stage, scores, aggregate, winner, officialWinner] of cases) {
    const fixture = match('timed', 'volleyball', 'A', 'B', null, null);
    const result = process([fixture], [sheetMatch(fixture, stage, 'open', stage === 'GROUP' ? 'A' : '', officialWinner)], {
      groups: group('volleyball', 'open', ['A', 'B']),
      sets: scores.map(([a, b], i) => [fixture.matchId, i + 1, a, b]),
    });
    const [finished] = result.matches;
    assert.deepEqual(result.issues, []);
    assert.deepEqual([finished.scoreA, finished.scoreB], aggregate);
    assert.deepEqual(finished.scoring.sets.map(({ scoreA, scoreB }) => [scoreA, scoreB]), scores);
    assert.equal(finished.scoring.winnerId, winner);
    assert.equal(finished.scoring.officialWinnerId, officialWinner);
    assert.equal(Boolean(finished.scoring.winnerUnresolved), stage !== 'GROUP' && !winner);
    if (stage === 'GROUP') assert.equal(result.standings[0].rows[0].points, winner ? 3 : 1);
    validateMatches(result.matches);
  }
});

test('volleyball rejects malformed set rows and stage overflows without losing unrelated results', () => {
  const cases = [
    ...[-1, 1.5, 1_000_001, 'bad', NaN, Infinity, null].map(value => ['FINAL', [[1, value, 0]]]),
    ['FINAL', [[0, 1, 0]]],
    ['FINAL', [[2, 1, 0]]],
    ['FINAL', [[1, 1, 0], [1, 2, 0]]],
    ...[['GROUP', 3], ['SEMIFINAL', 4], ['FINAL', 6]].map(([stage, count]) =>
      [stage, Array.from({ length: count }, (_, i) => [i + 1, 1, 0])]),
  ];
  for (const [stage, records] of cases) {
    const bad = match('bad', 'volleyball', 'A', 'B', 1, 0);
    const good = match('good', 'volleyball', 'C', 'D', null, null);
    const result = process([bad, good], [
      sheetMatch(bad, stage, 'open', stage === 'GROUP' ? 'A' : ''),
      sheetMatch(good, 'FINAL', 'open', ''),
    ], {
      groups: group('volleyball', 'open', ['A', 'B']),
      sets: [...records.map(record => ['bad', ...record]), ['good', 1, 0, 3], ['unknown', 1, 1, 0]],
    });
    assert.equal(result.matches[0].scoring.sets, undefined);
    assert.equal(result.matches[0].scoring.winnerId, undefined);
    assert.deepEqual([result.matches[0].scoreA, result.matches[0].scoreB], [1, 0]);
    assert.equal(result.matches[1].scoring.winnerId, 'D');
    assert.equal(result.issues.filter(({ rule }) => ['set', 'set-sequence'].includes(rule)).length, 2);
  }
});

test('badminton doubles divisions qualify four of five and two of three, with a provisional cutoff', () => {
  for (const [division, ids, cutoff] of [
    ['mixed-doubles', teamIds.slice(0, 5), 4],
    ['mens-doubles', teamIds.slice(0, 3), 2],
  ]) {
    const fixtures = ids.flatMap((a, index) => ids.slice(index + 1).map(b =>
      match(`${a}-${b}`, 'badminton', a, b, null, null)));
    const rows = fixtures.map(fixture => sheetMatch(fixture, 'GROUP', division));
    const options = {
      groups: group('badminton', division, ids),
      sets: fixtures.map(({ matchId }) => [matchId, 1, 30, 20]),
    };
    const [table] = process(fixtures, rows, options).standings;
    assert.equal(table.state, 'provisional');
    assert.deepEqual(table.rows.map(({ team, points, qualification }, index) => [team.id, points, qualification]),
      ids.map((id, index) => [id, 3 * (ids.length - index - 1), { position: index < cutoff ? 'advance' : null, confirmed: false }]));

    if (division === 'mixed-doubles') {
      fixtures.at(-1).status = 'UPCOMING';
      rows.at(-1)[10] = 'UPCOMING';
      options.sets.pop();
      const [pending] = process(fixtures, rows, options).standings;
      assert.equal(pending.incomplete, false);
      assert.deepEqual(pending.rows.map(({ rank, tied, qualification }) => [rank, tied, qualification.position]), [
        [1, false, 'advance'], [2, false, 'advance'], [3, false, 'advance'], [4, true, null], [4, true, null],
      ]);
    }
  }
});

test('other sports retain their qualification slots', () => {
  const games = teamIds.flatMap((teamA, index) => teamIds.slice(index + 1).map(teamB =>
    ({ teamA, teamB, a: 2, b: 0, pointDifference: 2 })));
  const groups = new Map(['volleyball', 'basketball', 'futsal', 'chess'].map(sport => [sport, {
    sport, competitionKey: 'open', groupId: 'A', teamIds, games, incomplete: false,
  }]));
  const { standings } = calculateStandings({ groups, resolutions: new Map() }, teams);
  for (const { sport, rows } of standings.groups) {
    assert.deepEqual(rows.map(({ qualification }) => qualification.position),
      sport === 'chess' ? ['C1', 'C1', 'C1', 'C1', 'C2', 'C2'] :
        sport === 'volleyball' ? ['advance', 'advance', 'advance', 'advance', null, null] : ['advance', 'advance', null, null, null, null], sport);
  }
});

test('mixed doubles accepts reported set scores and retains structural stage validation', () => {
  const games = ['semi', 'quarter', 'deuce'].map(id => match(id, 'badminton', 'A', 'B', null, null));
  const result = process(games, [
    sheetMatch(games[0], 'SEMIFINAL', 'mixed-doubles', ''),
    sheetMatch(games[1], 'QUARTERFINAL', 'mixed-doubles', ''),
    sheetMatch(games[2], 'FINAL', 'mixed-doubles', ''),
  ], {
    sets: [['semi', 1, 35, 32], ['semi', 2, 15, 12], ['semi', 3, 1_000_000, 1_000_000],
      ['deuce', 1, 8, 5]],
  });
  assert.deepEqual(result.matches.map(({ scoreA, scoreB, scoring }) => [scoreA, scoreB, scoring?.winnerId]), [
    [2, 0, 'A'], [null, null, undefined], [1, 0, 'A'],
  ]);
  assert.ok(result.issues.some(({ rule }) => rule === 'classification'));
  assert.ok(!result.issues.some(({ rule }) => rule === 'set-sequence'));
});

test('basketball point difference and futsal head-to-head, goal difference and goals scored', () => {
  const tie = match('tied', 'basketball', 'A', 'B', 1_000_000, 1_000_000);
  const tied = process([tie], [sheetMatch(tie)], { groups: group('basketball', 'open', ['A', 'B']) });
  assert.deepEqual(tied.issues, []);
  assert.equal(tied.matches[0].scoring.winnerId, undefined);
  assert.equal(tied.standings[0].tiebreakers, undefined);
  assert.deepEqual(tied.standings[0].rows.map(({ played, wins, losses, points }) => [played, wins, losses, points]), [[1, 0, 0, 0], [1, 0, 0, 0]]);
  const basket = [match('b1','basketball','A','C',10,1),match('b2','basketball','B','D',12,10)];
  const table = process(basket, basket.map((m) => sheetMatch(m)), { groups: group('basketball') }).standings[0];
  assert.deepEqual(table.rows.slice(0,2).map(({ team, points }) => [team.id, points]), [['A',1],['B',1]]);
  assert.ok(!('draws' in table.rows[0]) && !('difference' in table.rows[0]));
  assert.deepEqual(table.tiebreakers, ['Tie resolved by point difference.']);
  const futsal = [match('f1','futsal','A','B',1,0),match('f2','futsal','B','C',8,0)];
  const headToHead = process(futsal, futsal.map(m => sheetMatch(m)), { groups: group('futsal') }).standings[0];
  assert.deepEqual(headToHead.rows.slice(0, 2).map(({ team }) => team.id), ['A', 'B']);
  assert.deepEqual(headToHead.tiebreakers, ['Tie resolved by head-to-head result.']);
  const cycle = [match('r1','futsal','A','B',3,1), match('r2','futsal','B','C',4,1), match('r3','futsal','C','A',2,1)];
  const split = process(cycle, cycle.map(m => sheetMatch(m)), { groups: group('futsal', 'open', ['A', 'B', 'C']) }).standings[0];
  assert.ok(split.rows.every(({ rank }) => rank === 1));
  assert.equal(split.tiebreakers, undefined);
  const drawn = [match('f3','futsal','A','B',0,0),match('f4','futsal','A','C',3,2),match('f5','futsal','B','D',2,1)];
  const goals = process(drawn, drawn.map(m => sheetMatch(m)), { groups: group('futsal') }).standings[0];
  assert.deepEqual(goals.rows.slice(0, 2).map(({ team }) => team.id), ['A', 'B']);
  assert.deepEqual(goals.tiebreakers, ['Tie resolved by total goals scored.']);
  drawn[2].scoreB = 0;
  assert.deepEqual(process(drawn, drawn.map(m => sheetMatch(m)), { groups: group('futsal') }).standings[0].tiebreakers, ['Tie resolved by goal difference.']);
  drawn[1].scoreB = 3;
  assert.equal(process(drawn, drawn.map((m)=>sheetMatch(m)), {groups:group('futsal')}).standings[0].rows[0].team.id,'B');
});

test('chess board totals, official tied knockout winner, and invalid winner isolation', () => {
  const games = [
    match('c1','chess','A','B',2.5,1.5), match('c2','chess','C','D',6,0),
    match('c3','chess','E','F',null,2.5), match('c4','chess','A','C',2,2),
    match('c5','chess','A','C',2,2), match('c6','chess','A','C',3,1),
    match('f','futsal','A','C',2,2),
  ];
  const result = process(games, [
    ...games.slice(0,3).map((m)=>sheetMatch(m)), sheetMatch(games[3],'C1_FINAL','open','','C'),
    sheetMatch(games[4],'SEMIFINAL','open','','X'), sheetMatch(games[5],'FINAL','open','','C'),
    sheetMatch(games[6],'FINAL','open','','A'),
  ], {groups:group('chess')});
  assert.equal(result.standings[0].rows[0].team.id,'C');
  assert.equal(result.standings[0].rows[0].points,2);
  assert.equal(result.standings[0].incomplete,true);
  assert.ok(result.issues.some(({rule})=>rule==='completed-result'));
  assert.equal(result.issues.filter(({rule})=>rule==='official-winner').length,2);
  assert.deepEqual([result.matches[3].scoreA,result.matches[3].scoreB,result.matches[3].scoring.officialWinnerId],[2,2,'C']);
  assert.equal(result.matches[4].scoring.winnerUnresolved,true);
  assert.equal(result.matches[5].scoring.officialWinnerId,undefined);
  assert.equal(result.matches[6].scoring.officialWinnerId,'A');
  assert.deepEqual(result.matches.map(({ scoring }) => scoring.winnerId), ['A', 'C', undefined, 'C', undefined, 'A', 'A']);
});

test('winner metadata excludes unfinished, incomplete, unclassified and invalid results', () => {
  const unavailable = [
    ...['UPCOMING', 'LIVE', 'POSTPONED', 'CANCELLED'].map(status => match(status, 'futsal', 'A', 'B', 1, 0, status)),
    match('missing', 'futsal', 'A', 'B', 1, null),
    match('bad-fallback', 'volleyball', 'A', 'B', 15, 10),
    match('partial', 'volleyball', 'A', 'B', 2, 0),
    match('no-breakdown', 'volleyball', 'A', 'B', 3, 0),
    match('legacy', 'futsal', 'A', 'B', 3, 2),
  ];
  const rows = unavailable.map(m => sheetMatch(m, 'FINAL', 'open', ''));
  rows[5] = sheetMatch(unavailable[5]);
  rows[8] = sheetMatch(unavailable[8], 'Finals', '', '');
  const result = process(unavailable, rows, {
    groups: group('volleyball'),
    sets: [['partial', 1, 20, null]],
  });
  assert.deepEqual(result.matches.filter(m => m.scoring?.winnerId).map(m => m.matchId), ['bad-fallback', 'no-breakdown']);
  assert.equal(result.matches[6].scoreA, 2);
});

test('unresolved multi-team ties require exact organizer order; pending matches never count', () => {
  const games = [match('a','futsal','A','B',1,0),match('b','futsal','B','C',1,0),match('c','futsal','C','A',1,0),match('d','futsal','A','B',8,1,'LIVE')];
  const rows = games.map((m)=>sheetMatch(m));
  const options = {groups:group('futsal','open',['A','B','C','D'])};
  const unresolved = process(games,rows,options).standings[0].rows;
  assert.deepEqual(unresolved.map(({rank,played})=>[rank,played]),[[1,2],[1,2],[1,2],[4,0]]);
  assert.equal(unresolved[0].qualification.position,null);
  const ties = ['C','A','B'].map((id,i)=>['futsal','open','A','tie',id,i+1]);
  assert.equal(process(games,rows,{...options,ties:ties.slice(0,2)}).standings[0].rows[0].rank,1);
  const resolved = process(games,rows,{...options,ties}).standings[0].rows;
  assert.deepEqual(resolved.slice(0,3).map(({team,rank})=>[team.id,rank]),[['C',1],['A',2],['B',3]]);
  const reason = 'Tie resolved by fair play points.';
  for (const [notes, expected] of [
    [[], 'Tie resolved by official committee decision.'],
    [[reason], reason],
    [[reason, 'Conflicting reason'], 'Tie resolved by official committee decision.'],
    [['a'.repeat(161)], 'Tie resolved by official committee decision.'],
  ]) {
    const [table] = process(games, rows, { ...options, ties: ties.map((row, i) => [...row, notes[i]]) }).standings;
    assert.deepEqual(table.rows, resolved);
    assert.deepEqual(table.tiebreakers, [expected]);
  }
});

test('legacy and partial workbooks remain readable; optional errors cannot replace core scores', () => {
  const m = match('a','volleyball','A','B',2,0);
  const legacy = parsePhaseData({matches:[m],teamIds});
  assert.deepEqual(legacy.matches,[m]);
  const result=process([m],[sheetMatch(m)],{groups:group('volleyball'),sets:[['a',1,15,12],['a',1,15,8]]});
  assert.equal(result.matches[0].scoreA,2);
  assert.equal(result.standings[0].incomplete,true);
  assert.equal(result.standings[0].rows[0].played,0);
  const partial=process([m],[sheetMatch(m)],{sets:[['a',1,15,9],['a',2,10,15]]});
  assert.deepEqual([partial.matches[0].scoreA,partial.matches[0].scoreB],[1,1]);
  assert.ok(partial.issues.some(({rule})=>rule==='group-assignment'));
});

test('both endpoints share a validated cached payload and retain it on failure', async () => {
  let now=0;
  let loads=0;
  let fail=false;
  const m=match('a','basketball','A','B',10,5);
  const load=async()=>{loads++;if(fail)throw new Error('test');return {matches:[m],standings:{groups:[{sport:'basketball'}]}};};
  const snapshot=createTournamentCache({env:{GOOGLE_SHEET_ID:'fixture',GOOGLE_SERVICE_ACCOUNT_EMAIL:'fixture',GOOGLE_PRIVATE_KEY:'fixture'},authorize:async()=> 'token',loadMatches:load,cacheOptions:{now:()=>now}});
  const request=async(field)=>{
    const headers=new Map();
    const res={setHeader:(key,value)=>headers.set(key,value),end:(body)=>{res.body=JSON.parse(body);}};
    await createSnapshotHandler(snapshot,field)({method:'GET'},res);
    return {body:res.body,state:headers.get('X-Matches-Cache')};
  };
  const [schedule, standings] = await Promise.all([request('matches'),request('standings')]);
  assert.ok(Array.isArray(schedule.body));assert.equal(standings.body.groups.length,1);assert.equal(loads,1);
  now=30_000;fail=true;
  assert.equal((await request('standings')).state,'STALE');
  assert.equal((await request('matches')).state,'STALE');
  assert.equal(loads,2);
  now=60_000;fail=false;
  assert.equal((await request('matches')).state,'REFRESH');
  assert.equal(loads,3);
});

test('Sheets feature range discovery uses one optional batch and preserves the core snapshot on malformed optional responses', async(t)=>{
  const original=globalThis.fetch;
  t.after(()=>{globalThis.fetch=original;});
  const m=match('a','basketball','A','B',10,5);
  const raw=sheetMatch(m);
  const core=fixtureRanges([[['A','A'],['B','B']],[],[raw.slice(0,11)]]);
  const args={sheetId:'fixture',token:'token',includeScoring:true};
  let metadataSheets=[];
  let optionalCalls=0;
  let malformed=false;
  globalThis.fetch=async(url)=>{
    const params=new URL(url).searchParams;
    if(params.has('fields'))return Response.json({properties:{timeZone:'Europe/Berlin'},sheets:metadataSheets});
    const ranges=params.getAll('ranges');
    if(ranges.includes('Teams!A1:C'))return Response.json({valueRanges:core});
    optionalCalls++;
    assert.deepEqual(ranges,['Groups!A1:D','MatchSets!A1:D','StandingTieBreaks!A1:G','Matches!A1:N']);
    return Response.json({valueRanges:malformed?[]:[
      {range:'Groups!A1:D1000',values:[PHASE_TABS.Groups,...group('basketball','open',['A','B'])]},
      {range:'MatchSets!A1:D1000',values:[['match_id','set_number','score_A','score_B']]},
      {range:'StandingTieBreaks!A1:G1000',values:[[...PHASE_TABS.StandingTieBreaks,'reason']]},
      {range:'Matches!A1:N1000',values:[[...columns,...MATCH_EXTENSIONS],raw]},
    ]});
  };
  const legacy=await inspectSheetMatches(args);
  assert.equal(legacy.matches[0].scoring,undefined);
  assert.deepEqual(legacy.standings.groups,[]);
  assert.equal(optionalCalls,0);
  metadataSheets=[{properties:{title:'Matches',gridProperties:{columnCount:14}}},{properties:{title:'Groups'}},{properties:{title:'MatchSets'}},
    {properties:{title:'StandingTieBreaks',gridProperties:{columnCount:7}}}];
  const ready=await inspectSheetMatches(args);
  assert.equal(ready.standings.groups[0].rows[0].points,1);
  assert.equal(optionalCalls,1);
  malformed=true;
  const fallback=await inspectSheetMatches(args);
  assert.equal(fallback.matches[0].scoreA,10);
  assert.ok(fallback.issues.some(({severity})=>severity==='feature-error'));
  assert.ok(fallback.issues.every(({severity})=>severity!=='error'));
});

test('badminton resolves up to two distinct referee teams across both doubles categories', () => {
  const cases = [
    ['badminton', 'mens-doubles', ' C ', 'C'],
    ['badminton', 'mens-doubles', ' C , D ', undefined, ['C', 'D']],
    ['badminton', 'mixed-doubles', 'D,C,D, C', undefined, ['D', 'C']],
    ['badminton', 'mens-doubles', 'unknown,C,D', undefined, ['C', 'D'], ['referee-limit', 'referee-team']],
    ['badminton', 'mixed-doubles', 'unknown,D', 'D', undefined, ['referee-team']],
    ['badminton', 'mens-doubles', 'C,D,E', undefined, ['C', 'D'], ['referee-limit', 'referee-competition']],
    ['badminton', 'mens-doubles', 'C,E', undefined, ['C', 'E'], ['referee-competition']],
    ['basketball', 'open', 'E,F', 'E', undefined, ['referee-limit']],
    ['futsal', 'open', 'E,F', 'E', undefined, ['referee-limit']],
    ['volleyball', 'open', 'E,F', 'E', undefined, ['referee-limit']],
    ['chess', 'open', '', 'Committee'],
    ['badminton', 'mens-doubles', 'Committee,C', 'Committee', undefined, ['referee-committee']],
  ];
  const groups = new Map([
    ['men', { sport: 'badminton', competitionKey: 'mens-doubles', teamIds: ['C'] }],
    ['mixed', { sport: 'badminton', competitionKey: 'mixed-doubles', teamIds: ['D'] }],
    ...['basketball', 'volleyball', 'futsal'].map(sport => [sport, { sport, teamIds: ['E', 'F'] }]),
  ]);
  for (const [sport, division, cell, referee, referees, warnings = []] of cases) {
    const fixture = match('assigned', sport, 'A', 'B', 1, 0);
    const rows = [[...columns, ...MATCH_EXTENSIONS, 'referee'], [...sheetMatch(fixture, 'FINAL', division, ''), cell]];
    const result = resolveMatchReferees([fixture], rows, teams, groups);
    assert.deepEqual(result.matches[0], { ...fixture, ...(referee && { referee }), ...(referees && { referees }) }, cell);
    assert.deepEqual(result.issues.map(({ severity, rule }) => [severity, rule]), warnings.map(rule => ['warning', rule]), cell);
  }
});

test('optional referee column resolves teams and isolates referee warnings from refreshed results', async (t) => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const fixtures = [
    match('valid', 'futsal', 'A', 'B', 1, 0), match('committee', 'futsal', 'A', 'B', 1, 0),
    match('blank', 'futsal', 'A', 'B', 1, 0), match('unknown', 'futsal', 'A', 'B', 1, 0),
    match('self', 'futsal', 'A', 'B', 1, 0), match('different', 'futsal', 'A', 'B', 1, 0),
    match('malformed', 'futsal', 'A', 'B', 1, 0), match('chess', 'chess', 'A', 'B', 2, 2),
    match('undetermined', 'futsal', 'A', 'B', 1, 0), match('doubles', 'badminton', 'A', 'B', null, null),
  ];
  const assignments = [' C ', 'Committee', '', 'missing', 'A', 'D', true, '', ' Undetermined ', 'C, D'];
  let width = 15;
  let header = 'referee';
  globalThis.fetch = async url => {
    const params = new URL(url).searchParams;
    if (params.has('fields')) return Response.json({
      properties: { timeZone: 'Europe/Berlin' },
      sheets: [{ properties: { title: 'Matches', gridProperties: { columnCount: width } } }, { properties: { title: 'Groups' } }],
    });
    const rows = fixtures.map((fixture, index) => {
      const division = fixture.sport === 'badminton' ? 'mens-doubles' : 'open';
      const row = sheetMatch(fixture, 'FINAL', division, '');
      if (assignments[index] !== '') row.push(assignments[index]);
      return row.slice(0, width);
    });
    const ranges = params.getAll('ranges');
    if (ranges.includes('Teams!A1:C')) return Response.json({ valueRanges: fixtureRanges([
      teamIds.map(teamId => [teamId, `Team ${teamId}`]), [], rows.map(row => row.slice(0, 11)),
    ]) });
    const matchRange = width === 15 ? 'Matches!A1:O' : 'Matches!A1:N';
    assert.deepEqual(ranges, ['Groups!A1:D', matchRange]);
    return Response.json({ valueRanges: [
      { range: 'Groups!A1:D1000', values: [PHASE_TABS.Groups, ...group('futsal', 'open', ['A', 'B', 'C']), ...group('basketball', 'open', ['D'])] },
      { range: matchRange + '1000', values: [[...columns, ...MATCH_EXTENSIONS, header].slice(0, width), ...rows] },
    ] });
  };
  const read = () => inspectSheetMatches({ sheetId: 'fixture', token: 'fixture-token', includeScoring: true });
  const initial = await read();
  assert.deepEqual(initial.matches.map(({ referee }) => referee), ['Team C', 'Committee', undefined, undefined, 'Team A', 'Team D', undefined, 'Committee', 'Undetermined', undefined]);
  assert.deepEqual(initial.matches.at(-1).referees, ['Team C', 'Team D']);
  assert.deepEqual(initial.issues.filter(({ rule }) => rule.startsWith('referee-')).map(({ severity, cell, rule }) => [severity, cell, rule]), [
    ['warning', 'O5', 'referee-team'], ['warning', 'O6', 'referee-participant'],
    ['warning', 'O7', 'referee-competition'], ['warning', 'O8', 'referee-team'],
  ]);
  fixtures[3].scoreB = 2;
  assignments[0] = 'Committee';
  const refreshed = await read();
  assert.equal(refreshed.matches[0].referee, 'Committee');
  assert.equal(refreshed.matches[3].scoreB, 2);
  assert.equal(refreshed.matches[3].scoring.winnerId, 'B');
  assert.equal(refreshed.matches[3].referee, undefined);
  assert.deepEqual(refreshed.standings, initial.standings);
  header = 'referree';
  const malformedHeader = await read();
  assert.ok(malformedHeader.issues.some(({ rule, cell, severity }) => rule === 'referee-header' && cell === 'O1' && severity === 'warning'));
  assert.equal(malformedHeader.matches[0].referee, undefined);
  assert.equal(malformedHeader.matches[3].scoreB, 2);
  width = 14;
  const legacy = await read();
  assert.ok(legacy.issues.every(({ rule }) => !rule.startsWith('referee-')));
  assert.equal(legacy.matches[0].referee, undefined);
  assert.equal(legacy.matches.find(({ sport }) => sport === 'chess').referee, 'Committee');
});

test('workbook validation names the exact cell for missing and invalid badminton keys', async (t) => {
  const missing = sheetMatch(match('BM-MISSING', 'badminton', 'A', 'B', 21, 14), 'FINAL', '', '');
  const invalid = sheetMatch(match('BM-INVALID', 'badminton', 'A', 'B', 21, 14), 'FINAL', 'open', '');
  const valid = sheetMatch(match('BM-VALID', 'badminton', 'A', 'B', 2, 0), 'FINAL', 'mixed-doubles', '');
  const legacyStage = sheetMatch(match('BM-LEGACY-STAGE', 'badminton', 'A', 'B', 0, 0, 'UPCOMING'), 'Finals', 'mens-doubles', '');
  const rows = [missing, [], invalid, valid, legacyStage];
  const core = fixtureRanges([[['A', 'A'], ['B', 'B']], [], rows.map(row => row.slice(0, 11))]);
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  let columnCount = 14;
  globalThis.fetch = async (url) => {
    const params = new URL(url).searchParams;
    if (params.has('fields')) return Response.json({
      properties: { timeZone: 'Europe/Berlin' },
      sheets: [{ properties: { title: 'Matches', gridProperties: { columnCount } } }],
    });
    if (params.getAll('ranges').includes('Teams!A1:C')) return Response.json({ valueRanges: core });
    return Response.json({ valueRanges: [{ range: 'Matches!A1:N1000', values: [[...columns, ...MATCH_EXTENSIONS], ...rows] }] });
  };
  const lines = [];
  const run = () => runValidation({
    env: { GOOGLE_SHEET_ID: 'fixture', GOOGLE_SERVICE_ACCOUNT_EMAIL: 'reader@example.com', GOOGLE_PRIVATE_KEY: 'fixture-key' },
    authorize: () => 'fixture-token',
    write: line => lines.push(line),
  });
  assert.equal(await run(), 0);
  assert.deepEqual(lines.filter(line => line.includes('[badminton-competition-key]')).map(line => line.split(' [')[0]), [
    'WARNING Matches!L2 (competition_key)', 'FEATURE-ERROR Matches!L4 (competition_key)',
  ]);
  const snapshot = await inspectSheetMatches({ sheetId: 'fixture', token: 'fixture-token', includeScoring: true });
  assert.deepEqual(snapshot.matches.map(item => item.scoring?.competitionKey), [undefined, undefined, 'mixed-doubles', undefined]);
  assert.equal(snapshot.matches[3].competitionKey, 'mens-doubles');
  assert.equal(snapshot.matches[3].stage, 'Finals');
  columnCount = 11;
  lines.length = 0;
  assert.equal(await run(), 0);
  assert.match(lines.join('\n'), /WARNING Matches!L2 \(competition_key\)/);
});

test('canonical stages produce labels and ambiguous legacy stages are never inferred', () => {
  const fixtures = [
    ['GROUP', 'Group A'],
    ['QUARTERFINAL', 'Quarterfinal'],
    ['SEMIFINAL', 'Semifinal'],
    ['FINAL', 'Final'],
    ['THIRD_PLACE', 'Third-Place Match'],
    ['C1_QUARTERFINAL', 'C1 Championship Quarterfinal'],
    ['C1_SEMIFINAL', 'C1 Championship Semifinal'],
    ['C1_FINAL', 'C1 Championship Final'],
    ['C1_THIRD_PLACE', 'C1 Championship Third-Place Match'],
    ['C2_SEMIFINAL', 'C2 Community Semifinal'],
    ['C2_FINAL', 'C2 Community Final'],
  ];
  const matches = fixtures.map(([stage], i) => match('CH-' + i, 'chess', 'A', 'B', 2, 2));
  const rows = fixtures.map(([stage], i) => sheetMatch(matches[i], stage, 'open', stage === 'GROUP' ? 'A' : ''));
  const legacy = { ...matches[0], matchId: 'legacy', stage: 'Final' };
  const taggedLegacy = { ...legacy, matchId: 'tagged' };
  rows.push(sheetMatch(legacy, 'Final', '', ''), sheetMatch(taggedLegacy, 'Final', 'open', ''));
  const result = process([...matches, legacy, taggedLegacy], rows, { groups: group('chess') });
  assert.deepEqual(result.matches.slice(0, fixtures.length).map(({ stage, scoring }) => [scoring.stageKey, stage]), fixtures);
  assert.deepEqual(result.matches.slice(fixtures.length), [legacy, taggedLegacy]);
  assert.ok(result.issues.some(({ rule }) => rule === 'classification'));
});

test('set rows affect completed matches only, and incomplete entry preserves legacy scores', () => {
  const live = match('vb', 'volleyball', 'A', 'B', undefined, undefined, 'LIVE');
  const scheduled = match('vb-next', 'volleyball', 'A', 'B', undefined, undefined, 'UPCOMING');
  const options = { groups: group('volleyball'), sets: [['vb', 1, 15, 11], ['vb-next', 1, 15, 9]] };
  const unfinished = process([live, scheduled], [sheetMatch(live), sheetMatch(scheduled)], options);
  assert.ok(unfinished.matches.every(({ scoreA, scoring }) => scoreA === undefined && scoring.sets === undefined));
  assert.ok(unfinished.standings[0].rows.every(({ played }) => played === 0));
  const completed = { ...live, scoreA: 1, scoreB: 1, status: 'FINISHED' };
  const partial = process([completed, scheduled], [sheetMatch(completed), sheetMatch(scheduled)], {
    ...options, sets: [['vb', 1, 15, null], ['vb-next', 1, 15, 9]],
  });
  assert.deepEqual([partial.matches[0].scoreA, partial.matches[0].scoreB], [1, 1]);
  assert.equal(partial.matches[0].scoring.sets, undefined);
  assert.equal(partial.standings[0].incomplete, true);
  assert.ok(partial.standings[0].rows.every(({ played }) => played === 0));
  const ready = process([completed], [sheetMatch(completed)], { ...options, sets: [['vb', 1, 15, 11], ['vb', 2, 15, 9]] });
  assert.deepEqual(ready.matches[0].scoring.sets, [{ number: 1, scoreA: 15, scoreB: 11 }, { number: 2, scoreA: 15, scoreB: 9 }]);
  assert.equal(ready.standings[0].rows[0].points, 3);
});
