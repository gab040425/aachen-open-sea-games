import { pathToFileURL } from 'node:url';
import { authorizeSheets, readSheetsConfig } from '../server/google-sheets-auth.js';
import { inspectSheetMatches } from '../server/matches-sheets.js';
import { MATCH_SPORTS } from '../src/data/matches-contract.js';

export async function runValidation({
  env = process.env,
  authorize = authorizeSheets,
  inspect = inspectSheetMatches,
  write = console.log,
} = {}) {
  const config = readSheetsConfig(env);
  if (!config) {
    write('ERROR Configuration: set GOOGLE_SHEET_ID, GOOGLE_SERVICE_ACCOUNT_EMAIL and GOOGLE_PRIVATE_KEY.');
    return 1;
  }
  let token;
  try {
    token = await authorize(config);
  } catch {
    write('ERROR Authentication failed. Check the service-account configuration and network.');
    return 1;
  }
  write('Read-only service-account authentication succeeded.');
  let report;
  try {
    report = await inspect({ sheetId: config.sheetId, token, includeScoring: true });
  } catch {
    write('ERROR Workbook read failed. Check Viewer access, the tab names, and network connectivity.');
    return 1;
  }
  const { issues, counts, matches, timezoneValid } = report;
  const errors = issues.filter(({ severity }) => severity === 'error').length;
  const featureErrors = issues.filter(({ severity }) => severity === 'feature-error').length;
  write(timezoneValid ? 'Workbook timezone: Europe/Berlin' : 'Workbook timezone: incompatible or missing');
  write(issues.some(({ rule }) => ['ranges', 'range', 'header'].includes(rule))
    ? 'Required tab and header layout: incompatible' : 'Required tab and header layout: compatible');
  for (const { severity, tab, row, cell, column, rule, message } of issues) {
    const location = cell ? `${tab}!${cell} (${column})` : row ? `${tab} row ${row}` : tab;
    write(`${severity.toUpperCase()} ${location} [${rule}]: ${message}`);
  }
  write(`Populated rows: ${counts.teams} teams, ${counts.players} players, ${counts.matches} matches.`);
  for (const { id } of MATCH_SPORTS) {
    const sportMatches = matches.filter(({ sport }) => sport === id);
    const dayOne = sportMatches.filter(({ day }) => day === 1).length;
    write(`Valid ${id} matches: day 1 = ${dayOne}, day 2 = ${sportMatches.length - dayOne}`);
  }
  write(`Diagnostics: ${errors} errors, ${issues.length - errors - featureErrors} warnings.`);
  write(`Feature errors: ${featureErrors}. Core schedule validation is reported separately.`);
  if (errors) {
    write('Result: workbook validation failed. Correct blocking errors before publication.');
    return 1;
  }
  if (matches.length === 0) {
    write(Object.values(counts).every((count) => count === 0)
      ? 'Result: technically valid empty workbook. No populated schedule to publish.'
      : 'Result: technically valid workbook with no matches. No populated schedule to publish.');
  } else {
    write('Result: populated schedule passed technical validation. Review warnings and confirm public lineup approval before publishing.');
  }
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await runValidation();
}
