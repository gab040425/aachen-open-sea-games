import { MATCH_SHEET_SCHEMA, validateWorkbook } from './matches-validation.js';

import { MATCH_EXTENSIONS, parsePhaseData, PHASE_TABS } from './phase-scoring.js';
import { calculateStandings } from './standings.js';
import { resolveMatchReferees } from './match-referees.js';

const SHEETS_READ_TIMEOUT_MS = 8_000;

export class InvalidSheetData extends Error {
  constructor(issues) {
    super(issues.find(({ severity }) => severity === 'error')?.message ?? 'Invalid Sheets data');
    this.issues = issues;
  }
}

export async function requestSheets({ sheetId, token, resource, params, signal }) {
  signal?.throwIfAborted();
  const response = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}${resource}?${params}`,
    { signal, headers: { Authorization: `Bearer ${token}` } },
  );
  if (!response.ok) throw new Error(`Sheets request failed: ${response.status}`);
  const body = await response.json();
  signal?.throwIfAborted();
  return body;
}

export async function inspectSheetMatches({ sheetId, token, signal, timeoutMs = SHEETS_READ_TIMEOUT_MS, includeScoring = false }) {
  const deadline = AbortSignal.timeout(timeoutMs);
  const controller = new AbortController();
  const readSignal = AbortSignal.any(signal ? [signal, deadline, controller.signal] : [deadline, controller.signal]);
  const params = new URLSearchParams({ valueRenderOption: 'UNFORMATTED_VALUE' });
  for (const [tab, headers] of Object.entries(MATCH_SHEET_SCHEMA)) {
    params.append('ranges', `${tab}!A1:${String.fromCharCode(64 + headers.length)}`);
  }
  const common = { sheetId, token, signal: readSignal };
  try {
    const [body, metadata] = await Promise.all([
      requestSheets({ ...common, resource: '/values:batchGet', params }),
      requestSheets({ ...common, resource: '', params: new URLSearchParams({ fields: includeScoring ? 'properties(timeZone),sheets(properties(title,gridProperties(columnCount)))' : 'properties(timeZone)' }) }),
    ]);
    const report = validateWorkbook({ timezone: metadata?.properties?.timeZone, valueRanges: body?.valueRanges });
    if (!includeScoring || report.issues.some(({ severity }) => severity === 'error')) return report;
    const sheetList = Array.isArray(metadata?.sheets) ? metadata.sheets : [];
    const ranges = Object.entries(PHASE_TABS).filter(([title]) => sheetList.some((sheet) => sheet?.properties?.title === title))
      .map(([title, headers]) => {
        const width = sheetList.find(sheet => sheet?.properties?.title === title)?.properties?.gridProperties?.columnCount;
        const count = title === 'StandingTieBreaks' && width > headers.length ? headers.length + 1 : headers.length;
        return [title, `${title}!A1:${String.fromCharCode(64 + count)}`];
      });
    const width = sheetList.find((sheet) => sheet?.properties?.title === 'Matches')?.properties.gridProperties?.columnCount;
    const coreWidth = MATCH_SHEET_SCHEMA.Matches.length;
    if (width > coreWidth) ranges.push(['Matches', `Matches!A1:${String.fromCharCode(64 + Math.min(width, coreWidth + MATCH_EXTENSIONS.length + 1))}`]);
    let optional = { readIssue: metadata?.sheets !== undefined && !Array.isArray(metadata.sheets) };
    try {
      if (ranges.length) {
        const query = new URLSearchParams({ valueRenderOption: 'UNFORMATTED_VALUE' });
        for (const [, range] of ranges) query.append('ranges', range);
        const extra = await requestSheets({ ...common, resource: '/values:batchGet', params: query });
        if (extra?.valueRanges?.length !== ranges.length) throw new Error('Unexpected optional ranges');
        const tabs = {};
        for (const [i, [title, range]] of ranges.entries()) {
          const entry = extra.valueRanges[i];
          if (entry?.range?.replaceAll("'", '').replace(/\d+$/, '') !== range) throw new Error('Unexpected optional range');
          tabs[title] = entry.values === undefined ? [] : entry.values;
        }
        const { Matches: matchRows, ...featureTabs } = tabs;
        // Reject optional data if Matches changed between the two reads.
        const coreRows = (rows) => JSON.stringify(rows.map((row) => Array.from({ length: 11 }, (_, i) => row[i] ?? ''))
          .filter((row) => row.some((value) => value !== '')));
        if (matchRows && coreRows(matchRows) !== coreRows(body.valueRanges[2].values ?? [])) throw new Error('Matches changed during read');
        optional = { matchRows, tabs: featureTabs };
      }
    } catch {
      optional = { readIssue: true };
    }
    const feature = parsePhaseData({
      matches: report.matches, teamIds: report.teams.keys(), ...optional,
      matchRows: optional.matchRows ?? (optional.readIssue ? undefined : body.valueRanges[2].values),
    });
    const { standings, issues } = calculateStandings(feature, report.teams);
    const referees = resolveMatchReferees(feature.matches, optional.matchRows, report.teams, feature.groups);
    return { ...report, matches: referees.matches, standings, issues: [...report.issues, ...feature.issues, ...issues, ...referees.issues] };
  } finally {
    // Stop the other read when one request fails early.
    controller.abort();
  }
}

export async function fetchSheetMatches(options) {
  const report = await inspectSheetMatches(options);
  if (report.issues.some(({ severity }) => severity === 'error')) throw new InvalidSheetData(report.issues);
  return report.matches;
}

export async function fetchTournamentSnapshot(options) {
  const report = await inspectSheetMatches({ ...options, includeScoring: true });
  if (report.issues.some(({ severity }) => severity === 'error')) throw new InvalidSheetData(report.issues);
  return { matches: report.matches, standings: report.standings, issues: report.issues };
}
