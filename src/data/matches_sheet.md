# Google Sheets and Matches API

The browser requests `GET /api/matches` from the same origin. The Vercel Node.js function uses a Google service account with `https://www.googleapis.com/auth/spreadsheets.readonly`. It returns normalized matches, teams, scores, and roster display fields. The [frontend handoff](../../docs/MATCHES_FRONTEND_HANDOFF.md) describes the response and error contract.

## Google Cloud setup

1. In Google Cloud, open the project with display name **AachenOpenMatchesAPI** and enable the Google Sheets API.
2. Use the **ACOP Matches Reader** service account with account ID `acop-matches-reader`. Obtain its full email address from Google Cloud or its credential JSON. The project display name does not determine the project ID.
3. The service account needs Viewer access on the private workbook. Keep the original credential JSON securely outside the repository. Use its `client_email` and `private_key` values in the environment. Keep the private key out of chat, command history, logs, and version control.

## Windows local development

From the repository root in the VS Code PowerShell terminal, use Node.js 24 and install packages with `npm.cmd ci`. Add these entries to the existing ignored `.env.local`, or copy `.env.example` if you need a new file.

```dotenv
GOOGLE_SHEET_ID=1LcEoxVFTdC05VsqyT2yUsCm_IasJSjE4UOgyF0GpoG0
GOOGLE_SERVICE_ACCOUNT_EMAIL=<actual client_email>
GOOGLE_PRIVATE_KEY="<actual private_key including BEGIN/END lines>"
VITE_USE_MOCK_MATCHES=false
```

The private key can contain literal escaped newlines or real newlines inside the quoted value. Start the app with `npm.cmd run dev:full`. It loads `.env.local` into the Node process and serves the same Vercel handler through local Vite middleware on loopback. Open the localhost URL printed by Vite and go to `/matches`. Restart after editing the environment. The workflow does not require a Vercel link.

For frontend-only fictional fixtures, set `VITE_USE_MOCK_MATCHES=true` and run `npm.cmd run dev`. The flag only applies in development. Build and test commands are in the frontend handoff.

## Vercel configuration

Open the existing Vercel project and go to **Settings → Environment Variables**. Add `GOOGLE_SHEET_ID`, `GOOGLE_SERVICE_ACCOUNT_EMAIL`, and `GOOGLE_PRIVATE_KEY` to the required deployment environment. Configure Preview first for verification. Paste the key directly into the dashboard secret field without surrounding dotenv quotes, and use the Sensitive setting where available. Apply the same server-only names to Production after approving the public roster fields. These settings take effect on a subsequent deployment. No client environment variable is required. Use a read-only service account and keep its credential JSON outside the build.

## Workbook layout

Every upstream refresh reads row 1 and the data below it in the same values request, and checks the workbook timezone with a metadata request. Exact required headers must remain in order; unrelated columns to the right are ignored.

| Range | Column meaning in order |
| --- | --- |
| `Teams!A1:C` | id, name, logo |
| `Players!A1:D` | teamId, id, name, isCaptain |
| `Matches!A1:K` | matchId, sport, teamAId, teamBId, day, scheduledAt, stage, court, scoreA, scoreB, status |

- Use stable, unique IDs and existing team references. Store identifiers as plain text to keep leading zeros.
- Use Berlin-local native date cells in a workbook set to `Europe/Berlin`, or use ISO timestamps with an explicit offset or `Z`. Day 1 is December 5, 2026 and Day 2 is December 6, 2026. The explicit day must agree with the derived Berlin day.
- Leave unknown scores blank and use zero for a recorded zero. Scores may be finite nonnegative numbers, including fractions.
- Use true or false checkbox values or equivalent text flags for captaincy. Blank flags are false. An otherwise empty row with an unchecked checkbox is ignored.
- Leave missing logos blank and use a browser-loadable image location for a supplied logo. An unused lineup has no player rows. Only publish player display names intended for public access.

The authenticated check found the expected three tabs and a Berlin workbook timezone. The actual headers are:

- Teams: `team_id, name, logo`
- Players: `team_id, id, name, captain`
- Matches: `match_id, sport, teamA_id, teamB_id, day, scheduled_at, stage, court, score_A, score_B, status`

At verification, Teams and Matches contained headers only, and Players contained prefilled unchecked checkboxes. Populated live matches and lineups are still pending. Visible Matches and Battle Pages now refresh automatically.

## Cache verification

The function keeps a validated snapshot fresh for 60 seconds in each warm instance and coalesces concurrent loads. Empty schedules are cacheable. After a failure it retries on demand after 10 seconds and can serve the previous snapshot only while its age is under 15 minutes. The Vercel CDN can share only the remaining fresh lifetime; stale and error responses receive `no-store`. Use `X-Matches-Cache`, `X-Matches-Data-Updated-At`, and `X-Matches-Stale` to inspect origin behavior. A manual reload or a new page visit requests the current API snapshot.

Run `node --test scripts/test-matches-cache.mjs scripts/test-matches-sheets.mjs` for simulated cache and adapter checks. With `npm.cmd run dev:full`, repeated requests to `/api/matches` exercise instance memory. The retrieval timestamp should stay fixed during hits and advance on the first successful request after the TTL. Check CDN reuse, expiry and no-store responses separately on an authorized Vercel Preview. See the [frontend handoff](../../docs/MATCHES_FRONTEND_HANDOFF.md) for response headers and CDN limitations.

## Frontend refresh verification

The two routes share a single browser snapshot and poll every 60 seconds while visible. Returning to an overdue tab or reconnecting can trigger a request. Navigation reuses the current snapshot, and retries after errors respect a short backoff. The indicator shows the last successful retrieval in Berlin time. Temporary failures leave existing content visible with a warning, and a snapshot at 15 minutes expires. A healthy update can take approximately two minutes through the backend and browser intervals.

Run `node --test scripts/test-matches-refresh.mjs` and the Chrome suites listed in the handoff. With `npm.cmd run dev:full`, leave a matches page open for a full polling cycle and check the same-origin response metadata. Use simulated populated responses to exercise score changes. An authorized Vercel Preview is still required to verify CDN behavior and an approved populated fixture is required for full end-to-end verification.

## Publication validation

Run `npm.cmd run validate:matches` from the repository root. It uses the same read-only import and validation as the public API. Errors block publication and exit nonzero. Warnings identify optional or unusual fields, such as an invalid logo or missing final score. Output includes locations, aggregate counts, and the populated or empty result. See the [operations guide](../../docs/MATCHES_OPERATIONS.md).
