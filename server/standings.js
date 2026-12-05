import { groupKey } from './phase-scoring.js';

import { STANDINGS_POINTS } from '../src/data/standings-points.js';

const rules = {
  volleyball: [['headToHead', 'difference'], 4],
  badminton: [['headToHead'], 2],
  basketball: [['difference'], 2],
  futsal: [['headToHead', 'difference', 'scored'], 2],
  chess: [['scored', 'wins'], 4],
};

const explanations = {
  headToHead: 'head-to-head result',
  difference: 'point difference',
  scored: 'total board points',
  wins: 'team-match wins',
};

function headToHead(group, tied) {
  if (tied.length !== 2) return null;
  const [a, b] = tied;
  const meetings = group.games.filter((game) =>
    [game.teamA, game.teamB].includes(a.teamId) && [game.teamA, game.teamB].includes(b.teamId));
  if (meetings.length !== 1) return null;
  const game = meetings[0];
  return (team) => (team.teamId === game.teamA ? 1 : -1) * Math.sign(game.a - game.b);
}

function partition(rows, value) {
  const buckets = new Map();
  for (const row of rows) {
    const score = value(row);
    if (!buckets.has(score)) buckets.set(score, []);
    buckets.get(score).push(row);
  }
  return [...buckets].sort(([a], [b]) => b - a).map(([, tied]) => tied);
}

export function calculateStandings({ groups, resolutions, unavailable }, teams) {
  const tables = [];
  const applied = new Set();
  for (const [key, group] of groups) {
    const tiebreakers = new Set();
    const [ranking, defaultCutoff] = rules[group.sport];
    const cutoff = group.sport === 'badminton' && group.competitionKey === 'mixed-doubles' ? 4 : defaultCutoff;
    const { win: winPoints, loss: lossPoints, draw: drawPoints } = STANDINGS_POINTS[group.sport];
    const records = new Map(group.teamIds.map((teamId) => [teamId, {
      teamId, played: 0, wins: 0, draws: 0, losses: 0, points: 0, difference: 0, scored: 0,
    }]));
    for (const { teamA, teamB, a, b, pointDifference } of group.games) {
      for (const [teamId, score, other, sign] of [[teamA, a, b, 1], [teamB, b, a, -1]]) {
        const row = records.get(teamId);
        row.played++;
        row.scored += score;
        // A legacy set result lacks a reliable point difference.
        row.difference = pointDifference === undefined || row.difference === null
          ? null : row.difference + pointDifference * sign;
        if (score > other) { row.wins++; row.points += winPoints; }
        else if (score < other) { row.losses++; row.points += lossPoints; }
        else { row.draws++; row.points += drawPoints; }
      }
    }

    function resolve(tied) {
      const candidates = [...resolutions.values()].filter((entry) => entry.key === key && !entry.invalid &&
        entry.entries.length === tied.length && entry.entries.every(({ teamId }) => tied.some((row) => row.teamId === teamId)) &&
        [...entry.entries].sort((a, b) => a.order - b.order).every(({ order }, i) => order === i + 1));
      if (group.incomplete || tied.some(({ played }) => played === 0) || candidates.length !== 1) return [tied];
      const selected = candidates[0];
      applied.add(selected);
      const reason = selected.reasons?.size === 1 ? [...selected.reasons][0] : null;
      tiebreakers.add(reason || 'Tie resolved by official committee decision.');
      return [...selected.entries].sort((a, b) => a.order - b.order).map(({ teamId }) => [records.get(teamId)]);
    }

    function rank(tied, index = 0) {
      if (tied.length < 2) return [tied];
      const criterion = ranking[index];
      if (!criterion) return resolve(tied);
      const value = criterion === 'headToHead' ? headToHead(group, tied) : (row) => row[criterion];
      if (!value || tied.some((row) => value(row) == null)) return resolve(tied);
      const buckets = partition(tied, value);
      if (buckets.length > 1) {
        const label = group.sport === 'futsal' && criterion === 'difference' ? 'goal difference'
          : group.sport === 'futsal' && criterion === 'scored' ? 'total goals scored' : explanations[criterion];
        tiebreakers.add(`Tie resolved by ${label}.`);
      }
      return buckets.flatMap((bucket) => rank(bucket, index + 1));
    }

    const order = partition([...records.values()], (row) => row.points).flatMap((bucket) => rank(bucket));
    let position = 1;
    const qualificationFor = (place) => group.sport === 'chess'
      ? place <= cutoff ? 'C1' : place <= cutoff + 2 ? 'C2' : null
      : place <= cutoff ? 'advance' : null;
    const rows = order.flatMap((tied) => {
      const rank = position;
      position += tied.length;
      const slot = qualificationFor(rank);
      const settledPosition = slot === qualificationFor(position - 1);
      return tied.sort((a, b) => a.teamId.localeCompare(b.teamId, 'en')).map(({ teamId, played, wins, draws, losses, points }) => ({
        rank, tied: tied.length > 1, team: teams.get(teamId), played, wins,
        ...(group.sport !== 'basketball' && { draws }), losses, points,
        qualification: { position: !group.incomplete && group.games.length > 0 && settledPosition ? slot : null, confirmed: false },
      }));
    });
    tables.push({ sport: group.sport, competitionKey: group.competitionKey, groupId: group.groupId, state: 'provisional', incomplete: group.incomplete, rows,
      ...(tiebreakers.size && { tiebreakers: [...tiebreakers] }) });
  }
  tables.sort((a, b) => groupKey(a.sport, a.competitionKey, a.groupId).localeCompare(groupKey(b.sport, b.competitionKey, b.groupId), 'en'));
  const issues = [...resolutions.values()].filter((entry) => !entry.invalid && !applied.has(entry)).map((entry) => ({
    tab: 'StandingTieBreaks', row: entry.entries[0]?.row, severity: 'warning', rule: 'resolution-not-applied',
    message: 'Keep one complete official order for exactly the teams currently tied.',
  }));
  return { standings: { state: unavailable ? 'unavailable' : tables.length ? 'provisional' : 'unconfigured', groups: tables }, issues };
}
