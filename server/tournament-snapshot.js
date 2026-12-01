import { authorizeSheets, readSheetsConfig, sheetsAuthDiagnostic } from './google-sheets-auth.js';
import { fetchTournamentSnapshot, InvalidSheetData } from './matches-sheets.js';
import { createSnapshotCache } from './snapshot-cache.js';
import { validateMatches } from '../src/data/matches-contract.js';

export function createTournamentCache({
  env = process.env,
  authorize = authorizeSheets,
  loadMatches = fetchTournamentSnapshot,
  cacheOptions,
  logAuthFailure = console.warn,
  logValidationFailure = console.warn,
} = {}) {
  return createSnapshotCache(async () => {
    const config = readSheetsConfig(env);
    if (!config) throw { status: 503, message: 'Matches service is not configured' };

    let token;
    try {
      token = await authorize(config);
    } catch (error) {
      logAuthFailure('[matches] Google token exchange failed', sheetsAuthDiagnostic(error));
      throw { status: 502, message: 'Matches service could not authenticate with Google' };
    }

    let matches;
    try {
      matches = await loadMatches({ sheetId: config.sheetId, token });
    } catch (error) {
      if (error instanceof InvalidSheetData) {
        const issues = error.issues.filter(({ severity }) => severity === 'error');
        logValidationFailure('[matches] Workbook validation failed', JSON.stringify({
          total: issues.length,
          issues: issues.slice(0, 20),
        }));
      }
      const message = error instanceof InvalidSheetData
        ? 'Matches spreadsheet data is invalid'
        : 'Matches service could not retrieve Google Sheets data';
      throw { status: 502, message };
    }
    try {
      const snapshot = Array.isArray(matches) ? { matches, standings: { groups: [] } } : matches;
      validateMatches(snapshot.matches);
      const issues = snapshot.issues?.filter(({ severity }) => severity === 'feature-error') ?? [];
      if (issues.length) logValidationFailure('[matches] Feature validation failed', JSON.stringify({ total: issues.length, issues: issues.slice(0, 20) }));
      return { matches: snapshot.matches, standings: snapshot.standings };
    } catch {
      logValidationFailure('[matches] Normalized response validation failed', { reason: 'invalid_match_contract' });
      throw { status: 502, message: 'Matches spreadsheet data is invalid' };
    }
  }, cacheOptions);

}

export const getTournamentSnapshot = createTournamentCache();

export function createSnapshotHandler(getSnapshot, field) {
  return async function snapshotHandler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Vercel-CDN-Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    const send = (status, data) => {
      if (res.destroyed) return;
      res.statusCode = status;
      res.end(JSON.stringify(data));
    };

    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      return send(405, { error: 'Method not allowed' });
    }

    let snapshot;
    try {
      snapshot = await getSnapshot();
    } catch ({ status, message }) {
      return send(status, { error: message });
    }

    if (res.destroyed) return;
    const { data, state, updatedAt, cdnSeconds } = snapshot;
    res.setHeader('X-Matches-Data-Updated-At', new Date(updatedAt).toISOString());
    res.setHeader('X-Matches-Cache', state);
    res.setHeader('X-Matches-Stale', String(state === 'STALE'));
    if (state !== 'STALE') {
      res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
      if (cdnSeconds > 0) {
        res.setHeader('Vercel-CDN-Cache-Control', `public, s-maxage=${cdnSeconds}, must-revalidate`);
      }
    }
    return send(200, data[field]);
  };
}
