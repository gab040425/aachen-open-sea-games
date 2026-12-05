import { isMatchScore, isMatchTimestamp, MATCH_SPORTS, MATCH_STATUSES, tournamentDay } from '../src/data/matches-contract.js';

export const SHEETS_TIMEZONE = 'Europe/Berlin';
// IANA tzdb links Arctic/Longyearbyen to Europe/Berlin, including DST rules.
const SHEETS_TIMEZONE_ALIAS = 'Arctic/Longyearbyen';
export const MATCH_SHEET_SCHEMA = {
  Teams: ['team_id', 'name', 'logo'],
  Players: ['team_id', 'id', 'name', 'captain'],
  Matches: ['match_id', 'sport', 'teamA_id', 'teamB_id', 'day', 'scheduled_at', 'stage', 'court', 'score_A', 'score_B', 'status'],
};

const text = (value) => typeof value === 'string' ? value.trim() : '';
const label = (value) => Number.isFinite(value) ? String(value) : text(value);
const id = (value) => Number.isSafeInteger(value) ? String(value) : text(value);
const blank = (value) => value == null || (typeof value === 'string' && !value.trim());
const scalar = (value) => value == null || ['string', 'number', 'boolean'].includes(typeof value);
const sports = MATCH_SPORTS.map(({ id }) => id);
const expectedCells = {
  timezone: ['Europe/Berlin or its Arctic/Longyearbyen alias', 'string'],
  ranges: ['Three ranges in Teams, Players, Matches order', 'array'],
  rows: ['A list of spreadsheet rows', 'array'],
  'row-shape': ['Ordinary cell values', 'string, number, boolean or blank'],
  'required-id': ['Nonempty identifier', 'string or safe integer'],
  'duplicate-id': ['Unique identifier in this tab', 'string or safe integer'],
  'required-name': ['Nonempty display name', 'string'],
  'team-reference': ['Existing Teams.team_id', 'string or safe integer'],
  'distinct-teams': ['A different team ID from teamA_id', 'string or safe integer'],
  captain: ['TRUE, FALSE or blank', 'boolean, string or blank'],
  sport: [sports.join(' | '), 'string'],
  day: ['1 or 2 matching the Berlin date', 'number or string'],
  timestamp: ['December 5–6, 2026 Berlin date/time', 'number (Sheets serial) or explicit-offset ISO string'],
  stage: ['Nonempty stage label', 'string or finite number'],
  court: ['Nonempty court label', 'string or finite number'],
  score: ['0 to 1,000,000 in whole points (half-points also allowed for chess), or blank', 'number, numeric string or blank'],
  status: [MATCH_STATUSES.join(' | '), 'string'],
};
const knownDropdownValues = new Set([
  ...MATCH_STATUSES, ...sports.map((sport) => sport.toUpperCase()),
  'COMPLETED', 'COMPLETE', 'CANCELED', 'IN PROGRESS', 'SCHEDULED', 'TRUE', 'FALSE',
]);

function diagnosticValue(value, column) {
  const type = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
  if (value == null) return { value: null, type };
  if (value === '' || (typeof value === 'boolean' && column === 'captain') ||
      (Number.isFinite(value) && /^(?:match_id|day|score_[AB]|scheduled_at)$/.test(column))) return { value, type };
  if (typeof value === 'string' && (
    (/^(?:status|sport|captain)$/.test(column) && value.length <= 32 && knownDropdownValues.has(value.trim().toUpperCase())) ||
    (/^(?:day|score_[AB]|scheduled_at)$/.test(column) && /^[\d+.,:TZ -]{1,40}$/.test(value)) ||
    (column === 'match_id' && /^[A-Za-z]{1,12}[-_]?\d{1,8}$/.test(value))
  )) return { value, type };
  return { value: '[redacted]', type };
}

function timestamp(value) {
  if (typeof value === 'number') {
    // Native date serials are Berlin wall time. Both event dates have offset +01:00.
    const local = new Date(Date.UTC(1899, 11, 30) + Math.round(value * 86_400_000));
    if (!Number.isFinite(local.getTime())) return;
    const iso = local.toISOString();
    if (/^2026-12-0[56]T/.test(iso)) return iso.replace('Z', '+01:00');
    return;
  }
  const iso = text(value);
  if (isMatchTimestamp(iso)) return iso;
}

export function parseSheetScore(value, sport) {
  if (blank(value)) return undefined;
  if (typeof value !== 'number' && !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text(value))) return NaN;
  const number = Number(value);
  return isMatchScore(number, sport) ? number : NaN;
}

function safeLogo(value) {
  const logo = text(value);
  if (!logo || /[\\\x00-\x20\x7f]/.test(logo)) return false;
  if (/^\/(?!\/)/.test(logo)) return true;
  if (!/^https?:\/\//i.test(logo)) return false;
  try {
    const url = new URL(logo);
    return Boolean(url.hostname && !url.username && !url.password);
  } catch {
    return false;
  }
}

export function validateWorkbook({ timezone, valueRanges }) {
  const canonicalTimezone = [SHEETS_TIMEZONE, SHEETS_TIMEZONE_ALIAS].includes(timezone) ? SHEETS_TIMEZONE : null;
  const issues = [];
  const matches = [];
  const counts = { teams: 0, players: 0, matches: 0 };
  function issue(severity, tab, row, index, rule, message, received, matchId, expected = expectedCells[rule]) {
    const column = MATCH_SHEET_SCHEMA[tab]?.[index];
    const cell = column ? String.fromCharCode(65 + index) + row : undefined;
    issues.push({
      severity, tab, row, column, cell, rule, message,
      ...((severity === 'error' || severity === 'feature-error') && {
        received: diagnosticValue(received, column),
        ...(matchId != null && { matchId: diagnosticValue(matchId, 'match_id').value }),
        ...(expected && { expected: { value: expected[0], type: expected[1] } }),
      }),
    });
  }
  if (!canonicalTimezone) {
    issue('error', 'Workbook', null, null, 'timezone', 'Set the workbook timezone to Europe/Berlin before publishing.', timezone);
  }
  const schema = Object.entries(MATCH_SHEET_SCHEMA);
  const tabRows = new Map();
  if (!Array.isArray(valueRanges) || valueRanges.length !== schema.length) {
    issue('error', 'Workbook', null, null, 'ranges', 'Expected three Sheets ranges. Check the required tabs and Viewer access.', valueRanges);
  } else {
    schema.forEach(([tab, headers], index) => {
      const result = valueRanges[index];
      const range = `${tab}!A1:${String.fromCharCode(64 + headers.length)}`;
      if (typeof result?.range !== 'string' || result.range.replaceAll("'", '').replace(/\d+$/, '') !== range) {
        issue('error', tab, 1, null, 'range', 'Missing or unexpected Sheets range. Check the tab name and required columns.', result?.range, null, [range, 'string']);
        return;
      }
      const values = result.values === undefined ? [] : result.values;
      if (!Array.isArray(values)) {
        issue('error', tab, null, null, 'rows', 'Invalid Sheets rows. Check the tab contents and retry.', values);
        return;
      }
      let validHeaders = true;
      headers.forEach((expected, i) => {
        if (values[0]?.[i] === expected) return;
        validHeaders = false;
        issue('error', tab, 1, i, 'header', `Restore the exact header "${expected}" in this position.`, values[0]?.[i], null, [expected, 'string']);
      });
      const rows = [];
      for (let i = 1; i < values.length; i++) {
        const cells = values[i];
        const row = i + 1;
        if (Array.isArray(cells) && cells.slice(0, headers.length).every(blank)) continue;
        if (tab === 'Players' && Array.isArray(cells) && cells[3] === false && cells.slice(0, 3).every(blank)) continue;
        counts[tab.toLowerCase()]++;
        const invalidIndex = Array.isArray(cells) ? cells.slice(0, headers.length).findIndex((value, index) =>
          !(tab === 'Matches' && (index === 8 || index === 9)) && !scalar(value)) : null;
        if (invalidIndex !== -1) {
          issue('error', tab, row, invalidIndex, 'row-shape', 'Invalid Sheets rows. Enter ordinary cell values in the required columns.',
            invalidIndex === null ? cells : cells[invalidIndex], tab === 'Matches' && Array.isArray(cells) ? cells[0] : null);
          continue;
        }
        rows.push({ cells, row });
      }
      if (validHeaders) tabRows.set(tab, rows);
    });
  }

  function checkRow(tab, row, cells) {
    let valid = true;
    return {
      error(index, rule, message) {
        valid = false;
        issue('error', tab, row, index, rule, message, cells[index], tab === 'Matches' ? cells[0] : null);
      },
      warn(index, rule, message) { issue('warning', tab, row, index, rule, message); },
      get valid() { return valid; },
    };
  }

  function checkId(value, seen, index, check, type) {
    const normalized = id(value);
    if (!normalized) check.error(index, 'required-id', `Invalid ${type}: enter a stable ID as plain text.`);
    else if (seen.has(normalized)) check.error(index, 'duplicate-id', `Invalid ${type}: duplicate ID. Use a unique ID.`);
    else seen.add(normalized);
    return normalized;
  }

  const teams = new Map();
  const teamIds = new Set();
  for (const { cells, row } of tabRows.get('Teams') ?? []) {
    const [rawId, rawName, logo] = cells;
    const check = checkRow('Teams', row, cells);
    const teamId = checkId(rawId, teamIds, 0, check, 'team');
    const name = text(rawName);
    if (!name) check.error(1, 'required-name', 'Invalid team: enter a nonempty team name.');
    const hasLogo = safeLogo(logo);
    if (!hasLogo) {
      check.warn(2, blank(logo) ? 'missing-logo' : 'invalid-logo',
        blank(logo) ? 'Optional logo is blank. The website uses a placeholder.' : 'Use an HTTP(S) URL or a site-relative image path. The website uses a placeholder.');
    }
    if (check.valid) teams.set(teamId, { id: teamId, name, ...(hasLogo ? { logo: text(logo) } : {}) });
  }

  function checkTeam(value, index, check, type) {
    const teamId = id(value);
    if (!teamId || (tabRows.has('Teams') && !teamIds.has(teamId))) {
      check.error(index, 'team-reference', `Invalid ${type}: enter an existing Teams team_id with matching case and leading zeros.`);
    }
    return teamId;
  }

  const playerIds = new Set();
  for (const { cells, row } of tabRows.get('Players') ?? []) {
    const [teamRef, rawId, rawName, captain] = cells;
    const check = checkRow('Players', row, cells);
    const team = teams.get(checkTeam(teamRef, 0, check, 'player'));
    const playerId = checkId(rawId, playerIds, 1, check, 'player');
    const name = text(rawName);
    const flag = typeof captain === 'boolean' ? String(captain).toUpperCase() : text(captain).toUpperCase();
    if (!name) check.error(2, 'required-name', 'Invalid player: enter a nonempty display name.');
    if ((!blank(captain) && !flag) || !['', 'TRUE', 'FALSE'].includes(flag)) {
      check.error(3, 'captain', 'Invalid player: use a TRUE/FALSE checkbox or leave the captain cell blank.');
    }
    if (check.valid && team) (team.players ??= []).push({ id: playerId, name, isCaptain: flag === 'TRUE' });
  }
  if (tabRows.has('Players')) {
    for (const { cells, row } of tabRows.get('Teams') ?? []) {
      const team = teams.get(id(cells[0]));
      if (team && !team.players?.length) checkRow('Teams', row).warn(0, 'missing-lineup', 'Optional lineup is missing. Add Players rows for this team if available.');
    }
  }

  const matchIds = new Set();
  for (const { cells, row } of tabRows.get('Matches') ?? []) {
    const [rawId, rawSport, rawTeamA, rawTeamB, rawDay, rawTime, rawStage, rawCourt, rawScoreA, rawScoreB, rawStatus] = cells;
    const check = checkRow('Matches', row, cells);
    const matchId = checkId(rawId, matchIds, 0, check, 'match');
    const sport = text(rawSport);
    const teamAId = checkTeam(rawTeamA, 2, check, 'match');
    const teamBId = checkTeam(rawTeamB, 3, check, 'match');
    const scheduledAt = timestamp(rawTime);
    const day = scheduledAt && tournamentDay(scheduledAt);
    const stage = label(rawStage);
    const court = label(rawCourt);
    const status = text(rawStatus).toUpperCase();
    const scoreA = parseSheetScore(rawScoreA, sport);
    const scoreB = parseSheetScore(rawScoreB, sport);
    if (!MATCH_SPORTS.some(({ id }) => id === sport)) check.error(1, 'sport', 'Invalid match: use volleyball, basketball, futsal, badminton, or chess.');
    if (teamAId && teamAId === teamBId) check.error(3, 'distinct-teams', 'Invalid match: choose a different team for each side.');
    if (!['1', '2'].includes(label(rawDay)) || (day && day !== Number(label(rawDay)))) check.error(4, 'day', 'Invalid match: enter day 1 or 2 and match the Berlin date.');
    if (!day) check.error(5, 'timestamp', 'Invalid match: use December 5 or 6, 2026 Berlin date/time, or ISO date/time with an explicit offset.');
    if (!stage) check.error(6, 'stage', 'Invalid match: enter the stage label.');
    if (!court) check.error(7, 'court', 'Invalid match: enter the court label.');
    for (const [index, value] of [[8, scoreA], [9, scoreB]]) {
      if (Number.isNaN(value)) issue('feature-error', 'Matches', row, index, 'score',
        'Enter a score from 0 to 1,000,000 in whole points (half-points are allowed for chess), or leave it blank.', cells[index], matchId);
    }
    if (!MATCH_STATUSES.includes(status)) check.error(10, 'status', 'Invalid match: use UPCOMING, LIVE, FINISHED, POSTPONED, or CANCELLED.');
    if (status === 'FINISHED' && (scoreA === undefined || scoreB === undefined)) {
      check.warn(scoreA === undefined ? 8 : 9, 'missing-final-score', 'Check whether both final scores should be recorded.');
    }

    const teamA = teams.get(teamAId);
    const teamB = teams.get(teamBId);
    if (check.valid && teamA && teamB) matches.push({
      matchId, sport, teamA, teamB, day, scheduledAt, stage, court, status,
      ...(isMatchScore(scoreA, sport) ? { scoreA } : {}),
      ...(isMatchScore(scoreB, sport) ? { scoreB } : {}),
    });
  }

  const publicTeams = new Map([...teams].map(([id, { name, logo }]) => [id, { id, name, ...(logo && { logo }) }]));
  return { issues, matches, teams: publicTeams, counts, timezoneValid: canonicalTimezone !== null, timezone: canonicalTimezone };
}
