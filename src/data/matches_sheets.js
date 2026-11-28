const RANGES = ['Teams!A2:C', 'Players!A2:D', 'Matches!A2:K'];
const STATUSES = ['UPCOMING', 'LIVE', 'FINISHED', 'POSTPONED', 'CANCELLED'];
const SHEETS_EPOCH = Date.UTC(1899, 11, 30);
const DAY_MS = 86_400_000;

const text = (value) => String(value ?? '').trim();
const isCell = (value) => value == null || ['string', 'number', 'boolean'].includes(typeof value);

function sheetRows(result, range, width) {
  const actual = result?.range;
  if (typeof actual !== 'string' || actual.replaceAll("'", '').replace(/\d+$/, '') !== range) {
    throw new Error(`Missing or unexpected Sheets range: ${range}`);
  }
  const rows = result.values === undefined ? [] : result.values;
  if (!Array.isArray(rows) || rows.some((row) => !Array.isArray(row) || row.length > width || !row.every(isCell))) {
    throw new Error(`Invalid Sheets rows: ${range}`);
  }
  return rows
    .map((cells, index) => ({ cells, location: `${range.split('!')[0]} row ${index + 2}` }))
    .filter(({ cells }) => cells.some((cell) => text(cell)));
}

function timestamp(value) {
  if (typeof value === 'number') {
    // Date serials are wall-clock times in the spreadsheet timezone. This event
    // runs on December 5–6 in Berlin, when the offset is +01:00.
    const local = new Date(SHEETS_EPOCH + Math.round(value * DAY_MS));
    if (!Number.isFinite(local.getTime())) return undefined;
    const iso = local.toISOString();
    if (!/^2026-12-0[56]T/.test(iso)) return undefined;
    return iso.replace('Z', '+01:00');
  }

  const iso = text(value);
  const format = /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/;
  if (!format.test(iso) || !Number.isFinite(Date.parse(iso))) return undefined;
  const date = iso.slice(0, 10);
  return new Date(date).toISOString().startsWith(date) ? iso : undefined;
}

function score(value) {
  const cell = text(value);
  if (!cell) return undefined;
  const number = Number(cell);
  return Number.isFinite(number) && number >= 0 ? number : NaN;
}

function buildMatches([teamRows, playerRows, matchRows], sports) {
  const teams = new Map();
  for (const { cells, location } of teamRows) {
    const [id, name, logo] = cells.map(text);
    if (!id || !name || teams.has(id)) throw new Error(`Invalid team at ${location}`);
    teams.set(id, { id, name, ...(logo ? { logo } : {}) });
  }

  const playerIds = new Set();
  for (const { cells, location } of playerRows) {
    const [teamId, id, name, captain = ''] = cells.map(text);
    const team = teams.get(teamId);
    const flag = captain.toUpperCase();
    if (!team || !id || !name || playerIds.has(id) || !['', 'TRUE', 'FALSE'].includes(flag)) {
      throw new Error(`Invalid player at ${location}`);
    }
    playerIds.add(id);
    (team.players ??= []).push({ id, name, isCaptain: flag === 'TRUE' });
  }

  const matchIds = new Set();
  return matchRows.map(({ cells, location }) => {
    const [matchId, sport, teamAId, teamBId, dayCell, , stage, court, , , statusCell] = cells.map(text);
    const teamA = teams.get(teamAId);
    const teamB = teams.get(teamBId);
    const day = Number(dayCell);
    const scheduledAt = timestamp(cells[5]);
    const status = statusCell?.toUpperCase();
    const scoreA = score(cells[8]);
    const scoreB = score(cells[9]);
    if (!matchId || matchIds.has(matchId) || !sports.some(({ id }) => id === sport) ||
        !teamA || !teamB || teamA === teamB || ![1, 2].includes(day) || !scheduledAt ||
        !stage || !court || !STATUSES.includes(status) || Number.isNaN(scoreA) || Number.isNaN(scoreB)) {
      throw new Error(`Invalid match at ${location}`);
    }
    matchIds.add(matchId);
    return {
      matchId, sport, teamA, teamB, day, scheduledAt, stage, court, status,
      ...(scoreA === undefined ? {} : { scoreA }),
      ...(scoreB === undefined ? {} : { scoreB }),
    };
  });
}

export async function fetchSheetMatches({ signal, sports } = {}) {
  signal?.throwIfAborted();
  const sheetId = import.meta.env?.VITE_SHEET_ID?.trim();
  const apiKey = import.meta.env?.VITE_SHEETS_API_KEY?.trim();
  if (!sheetId || !apiKey || apiKey === 'your-api-key-here') {
    throw new Error('Missing local Google Sheets configuration');
  }

  const params = new URLSearchParams({ valueRenderOption: 'UNFORMATTED_VALUE' });
  RANGES.forEach((range) => params.append('ranges', range));
  const response = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}/values:batchGet?${params}`,
    { signal, headers: { 'X-Goog-Api-Key': apiKey } },
  );
  if (!response.ok) throw new Error(`Sheets request failed: ${response.status}`);
  const body = await response.json();
  signal?.throwIfAborted();
  const valueRanges = body?.valueRanges;
  if (!Array.isArray(valueRanges) || valueRanges.length !== RANGES.length) {
    throw new Error('Expected three Sheets ranges');
  }
  const rows = RANGES.map((range, index) => sheetRows(valueRanges[index], range, [3, 4, 11][index]));
  return buildMatches(rows, sports);
}
