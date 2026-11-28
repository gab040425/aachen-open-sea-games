import { MATCH_SHEET_SCHEMA, validateWorkbook } from './matches-validation.js';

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

export async function inspectSheetMatches({ sheetId, token, signal, timeoutMs = SHEETS_READ_TIMEOUT_MS }) {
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
      requestSheets({ ...common, resource: '', params: new URLSearchParams({ fields: 'properties(timeZone)' }) }),
    ]);
    return validateWorkbook({ timezone: metadata?.properties?.timeZone, valueRanges: body?.valueRanges });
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
