import { MATCH_SPORTS } from '../src/data/matches-contract.js';

export const PHASE_TABS = {
  Groups: ['sport', 'competition_key', 'group_id', 'team_id'],
  MatchSets: ['match_id', 'set_number', 'score_A', 'score_B'],
  StandingTieBreaks: ['sport', 'competition_key', 'group_id', 'resolution_id', 'team_id', 'tie_order'],
};
export const MATCH_EXTENSIONS = ['competition_key', 'group_id', 'official_winner_id'];
const stageLabels = new Map([
  ['GROUP', 'Group'],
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
]);
const sports = new Set(MATCH_SPORTS.map(({ id }) => id));
const setSports = ['volleyball', 'badminton'];
const text = (value) => typeof value === 'string' ? value.trim() : '';
const id = (value) => Number.isSafeInteger(value) ? String(value) : text(value);
const blank = (value) => value == null || (typeof value === 'string' && !value.trim());
const integer = (value) => typeof value === 'number' || /^\d+$/.test(text(value)) ? Number(value) : NaN;
const nonnegativeInteger = (value) => Number.isSafeInteger(value) && value >= 0;
export const groupKey = (...parts) => JSON.stringify(parts);

function competition(sport, value) {
  return sport === 'badminton' ? ['mens-doubles', 'mixed-doubles'].includes(value) : value === 'open';
}

function stageAllowed(sport, division, stage) {
  if (!stageLabels.has(stage)) return false;
  if (/^C[12]_/.test(stage)) return sport === 'chess';
  if (sport === 'volleyball') return ['GROUP', 'SEMIFINAL', 'FINAL'].includes(stage);
  if (sport === 'badminton') return ['GROUP', 'SEMIFINAL', 'FINAL'].includes(stage) ||
    (division === 'mens-doubles' && stage === 'QUARTERFINAL');
  return true;
}

function setResult(match, stage, records) {
  if (match.status !== 'FINISHED' || !records?.length) return {};
  const volley = match.sport === 'volleyball';
  const group = stage === 'GROUP';
  const bestOf = group ? (volley ? 2 : 1) : volley && stage === 'FINAL' ? 5 : 3;
  const sets = [...records].sort((a, b) => a.number - b.number);
  const targetWins = Math.floor(bestOf / 2) + 1;
  let a = 0;
  let b = 0;
  for (const [index, set] of sets.entries()) {
    if (set.number !== index + 1 || set.number > bestOf || (!group && Math.max(a, b) >= targetWins)) return { invalid: set };
    if (!volley && (Math.max(set.scoreA, set.scoreB) > 30 ||
        (!group && !badmintonKnockout(set)))) return { invalid: set };
    if (!group && set.scoreA === set.scoreB) return { invalid: set };
    if (volley && !group && Math.max(set.scoreA, set.scoreB) < (set.number === 5 ? 15 : 20)) return { invalid: set };
    a += Number(set.scoreA > set.scoreB);
    b += Number(set.scoreB > set.scoreA);
  }
  if (!(group ? sets.length === bestOf : Math.max(a, b) === targetWins)) return { incomplete: true };
  const display = !volley && group ? [sets[0].scoreA, sets[0].scoreB] : [a, b];
  return { sets, display, pointDifference: sets.reduce((sum, set) => sum + set.scoreA - set.scoreB, 0) };
}

function badmintonKnockout({ scoreA, scoreB }) {
  const high = Math.max(scoreA, scoreB);
  const low = Math.min(scoreA, scoreB);
  return high === 21 ? low <= 19 : high === 30 ? low >= 28 && low < 30 : high > 21 && high - low === 2;
}

export function parsePhaseData({ matches, teamIds, matchRows, tabs = {}, readIssue }) {
  const issues = [];
  const metadata = new Map();
  const badmintonCategories = new Map();
  const matchesById = new Map(matches.map((match) => [match.matchId, match]));
  const knownTeams = new Set(teamIds);
  const groups = new Map();
  const memberships = new Map();
  const setsByMatch = new Map();
  const invalidSets = new Set();
  const resolutions = new Map();
  const uncertainSports = new Set();
  let globalIssue = false;
  const issue = (tab, row, rule, message, severity = 'feature-error') => issues.push({ tab, row, rule, message, severity });

  function rows(tab) {
    if (!Object.hasOwn(tabs, tab)) return [];
    const source = tabs[tab];
    if (!Array.isArray(source) || !Array.isArray(source[0]) ||
        PHASE_TABS[tab].some((header, i) => source[0][i] !== header)) {
      issue(tab, 1, 'headers', 'Restore the documented headers in order.');
      if (tab === 'Groups') globalIssue = true;
      if (tab === 'MatchSets') for (const sport of setSports) uncertainSports.add(sport);
      return [];
    }
    return source.slice(1).map((cells, i) => ({ cells, row: i + 2 }))
      .filter(({ cells }) => !Array.isArray(cells) || cells.some((value) => !blank(value)));
  }

  if (readIssue) {
    globalIssue = true;
    issue('Workbook', null, 'optional-read', 'Check the optional ranges and retry the read.');
  }
  for (const { cells, row } of rows('Groups')) {
    const [sport, division, groupId, teamId] = (Array.isArray(cells) ? cells : []).map(id);
    const key = groupKey(sport, division, groupId);
    const memberKey = groupKey(sport, division, teamId);
    if (!sports.has(sport) || !competition(sport, division) || !groupId || !knownTeams.has(teamId) || memberships.has(memberKey)) {
      issue('Groups', row, 'membership', 'Enter a known team once in the correct sport and competition.');
      if (sports.has(sport)) uncertainSports.add(sport);
      else globalIssue = true;
      continue;
    }
    memberships.set(memberKey, key);
    if (!groups.has(key)) groups.set(key, { sport, competitionKey: division, groupId, teamIds: [], games: [], incomplete: false });
    groups.get(key).teamIds.push(teamId);
  }
  for (const { cells, row } of rows('MatchSets')) {
    const [matchId, number, a, b] = Array.isArray(cells) ? cells : [];
    const match = matchesById.get(id(matchId));
    if (match && match.status !== 'FINISHED') continue;
    const set = { number: integer(number), scoreA: integer(a), scoreB: integer(b), row };
    const seen = setsByMatch.get(match?.matchId) ?? [];
    if (!match || !setSports.includes(match.sport) || !nonnegativeInteger(set.number) || !set.number ||
        !nonnegativeInteger(set.scoreA) || !nonnegativeInteger(set.scoreB) ||
        seen.some(({ number }) => number === set.number)) {
      issue('MatchSets', row, 'set', 'Enter a unique numbered set with valid scores for a finished match.');
      if (match && setSports.includes(match.sport)) invalidSets.add(match.matchId);
      if (!match) for (const sport of setSports) uncertainSports.add(sport);
      continue;
    }
    seen.push(set);
    setsByMatch.set(match.matchId, seen);
  }

  if (matchRows) {
    const header = matchRows[0] ?? [];
    const validHeaders = MATCH_EXTENSIONS.map((name, i) => header[11 + i] === name);
    MATCH_EXTENSIONS.forEach((name, i) => {
      if (!validHeaders[i] && !blank(header[11 + i])) {
        globalIssue = true;
        issue('Matches', 1, 'extension-header', 'Restore the documented optional match headers.');
      }
    });
    for (const [i, cells] of matchRows.slice(1).entries()) {
      if (!Array.isArray(cells)) continue;
      const match = matchesById.get(id(cells[0]));
      const legacy = cells.slice(11, 14).every(blank);
      const invalidBadmintonKey = match?.sport === 'badminton' && !competition(match.sport, text(cells[11]));
      if (invalidBadmintonKey) {
        issues.push({
          tab: 'Matches', row: i + 2, cell: `L${i + 2}`, column: 'competition_key',
          severity: legacy ? 'warning' : 'feature-error', rule: 'badminton-competition-key',
          message: 'Enter the confirmed badminton category: mens-doubles or mixed-doubles.',
        });
      }
      if (legacy) continue;
      if (!match || metadata.has(match.matchId) || cells.slice(11, 14).some((value, j) => !blank(value) && !validHeaders[j])) {
        globalIssue = true;
        issue('Matches', i + 2, 'extension-row', 'Check the match ID and optional column headers.');
        continue;
      }
      const [, , , , , , rawStage, , , , , rawDivision, rawGroup, rawWinner] = cells;
      const division = text(rawDivision);
      const groupId = id(rawGroup);
      const stage = text(rawStage);
      const winner = id(rawWinner);
      const key = groupKey(match.sport, division, groupId);
      const group = groups.get(key);
      if (!competition(match.sport, division) || !stageAllowed(match.sport, division, stage)) {
        uncertainSports.add(match.sport);
        if (!invalidBadmintonKey) {
          issue('Matches', i + 2, 'classification', 'Enter a valid competition in L and exact stage identifier in G.');
          // A valid category can filter the schedule even when stage-based scoring is unavailable.
          if (match.sport === 'badminton') badmintonCategories.set(match.matchId, division);
        }
        continue;
      }
      const validGroup = stage === 'GROUP' ? group && [match.teamA.id, match.teamB.id].every((team) => group.teamIds.includes(team)) : !groupId;
      if (!validGroup) {
        uncertainSports.add(match.sport);
        issue('Matches', i + 2, 'group-assignment', 'Register both teams in the group, or clear the group on knockout rows.');
      }
      metadata.set(match.matchId, { division, group: validGroup ? group : undefined, validGroup, stage, winner, invalidWinner: !blank(rawWinner) && !winner, row: i + 2 });
    }
  }

  for (const { cells, row } of rows('StandingTieBreaks')) {
    const [sport, division, groupId, resolutionId, teamId, order] = Array.isArray(cells) ? cells : [];
    const key = groupKey(text(sport), text(division), id(groupId));
    const group = groups.get(key);
    const rank = integer(order);
    const resolutionKey = groupKey(key, id(resolutionId));
    const record = resolutions.get(resolutionKey) ?? { key, entries: [], invalid: false };
    resolutions.set(resolutionKey, record);
    if (!group || !id(resolutionId) || !group.teamIds.includes(id(teamId)) || !nonnegativeInteger(rank) || !rank ||
        record.entries.some((entry) => entry.teamId === id(teamId) || entry.order === rank)) {
      record.invalid = true;
      issue('StandingTieBreaks', row, 'tie-order', 'List each tied team and a distinct positive order under one resolution ID.');
      continue;
    }
    record.entries.push({ teamId: id(teamId), order: rank, row });
  }

  const enriched = matches.map((match) => {
    const meta = metadata.get(match.matchId);
    if (!meta) {
      if (setsByMatch.has(match.matchId)) issue('MatchSets', setsByMatch.get(match.matchId)[0].row, 'unclassified-set', 'Classify the match before applying its sets.');
      if (match.status === 'FINISHED') for (const group of groups.values()) {
        if (group.sport === match.sport && [match.teamA.id, match.teamB.id].some((team) => group.teamIds.includes(team))) group.incomplete = true;
      }
      const competitionKey = badmintonCategories.get(match.matchId);
      return competitionKey ? { ...match, competitionKey } : match;
    }
    const { division, group, validGroup, stage, winner, invalidWinner, row } = meta;
    const details = { competitionKey: division, stageKey: stage, ...(group && { groupId: group.groupId }) };
    const scoredBySet = setSports.includes(match.sport);
    const result = setResult(match, stage, setsByMatch.get(match.matchId));
    let invalid = invalidSets.has(match.matchId);
    if (result.invalid || result.incomplete) {
      invalid = true;
      issue('MatchSets', result.invalid?.row ?? setsByMatch.get(match.matchId)?.[0].row, 'set-sequence', 'Check set numbers, scores and completion for this stage.');
    }
    if (result.sets && !invalid) {
      details.sets = result.sets.map(({ row: sourceRow, ...set }) => set);
      if (result.display.some((score, i) => [match.scoreA, match.scoreB][i] != null && [match.scoreA, match.scoreB][i] !== score)) {
        issue('Matches', row, 'legacy-score-conflict', 'Use the derived set result; clear or reconcile the legacy score cells.', 'warning');
      }
    }
    const [a, b] = !invalid && result.display ? result.display : [match.scoreA, match.scoreB];
    const complete = match.status === 'FINISHED';
    const invalidGroupFallback = group && scoredBySet && !result.sets &&
      (![a, b].every(nonnegativeInteger) || (match.sport === 'volleyball' ? a + b > 2 : Math.max(a, b) > 30));
    if (complete && (a == null || b == null || (stage === 'GROUP' && match.sport === 'basketball' && a === b) ||
        invalidGroupFallback || (match.sport === 'chess' &&
          (a < 0 || b < 0 || !Number.isInteger(a * 2) || !Number.isInteger(b * 2) || a + b !== 4)))) {
      invalid = true;
      issue('Matches', row, 'completed-result', 'Check the completed score against the rules for this sport and stage.');
    }
    if (complete && group) {
      if (invalid) group.incomplete = true;
      else {
        const pointDifference = scoredBySet ? result.pointDifference : a - b;
        group.games.push({ teamA: match.teamA.id, teamB: match.teamB.id, a, b, pointDifference });
        if (scoredBySet && !result.sets) group.incomplete = true;
      }
    }
    if (winner || invalidWinner) {
      if (invalid || invalidWinner || !complete || stage === 'GROUP' || a == null || a !== b ||
          ![match.teamA.id, match.teamB.id].includes(winner)) {
        issue('Matches', row, 'official-winner', 'Use a participating team ID only for a valid completed tied knockout.');
      } else details.officialWinnerId = winner;
    }
    if (!invalid && complete && stage !== 'GROUP' && a != null && a === b && !details.officialWinnerId) details.winnerUnresolved = true;
    // A legacy aggregate can remain visible even when the outcome cannot be verified.
    if (complete && !invalid && validGroup && (!scoredBySet || stage === 'GROUP' || details.sets)) {
      if (details.officialWinnerId) details.winnerId = details.officialWinnerId;
      else if (a !== b) details.winnerId = a > b ? match.teamA.id : match.teamB.id;
    }
    return {
      ...match,
      stage: stage === 'GROUP' && group ? `Group ${group.groupId}` : stageLabels.get(stage),
      ...(!invalid && result.display && { scoreA: a, scoreB: b }),
      scoring: details,
    };
  });

  for (const group of groups.values()) if (globalIssue || uncertainSports.has(group.sport)) group.incomplete = true;
  return { matches: enriched, groups, resolutions, issues, unavailable: Boolean(readIssue) };
}
